// POST { address, limit?, since? } -> { txs:[{sig,tx}], complete, state }
// Indexer: syncs Helius Enhanced Transactions into Postgres, serves from the DB.
// Coverage is tracked as ONE contiguous interval [oldest, newest] per address, so there are no gaps:
//   - forward sync always runs down to the previously-known newest tx (never stopped by `limit`);
//   - if that can't finish within the page cap, coverage is reset to the freshly fetched range
//     (older rows stay stored and are re-linked later by the idempotent backfill);
//   - backward sync extends the interval toward `since`; `complete` says whether it got there.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "content-type": "application/json" } });
const db = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const heliusKey = () => {
  const u = Deno.env.get("HELIUS_RPC_URL");
  if (!u) throw new Error("HELIUS_RPC_URL secret is not set");
  const k = new URL(u).searchParams.get("api-key");
  if (!k) throw new Error("HELIUS_RPC_URL has no api-key");
  return k;
};
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const PAGE = 100, FWD_PAGES = 40, BACK_PAGES = 30, FRESH_SECS = 10;

// deno-lint-ignore no-explicit-any
type Tx = any;
function shape(t: Tx) {
  const m = (i: Tx) => ({ programId: i.programId, accounts: i.accounts || [], data: i.data || "" });
  const ixs = (t.instructions || []).map(m);
  const inner = (t.instructions || []).flatMap((i: Tx) => (i.innerInstructions || []).map(m));
  return {
    blockTime: t.timestamp,
    transaction: { message: { instructions: ixs } },
    meta: { innerInstructions: [{ index: 0, instructions: inner }] },
  };
}
async function page(address: string, before?: string): Promise<Tx[]> {
  const url = `https://api.helius.xyz/v0/addresses/${address}/transactions?api-key=${encodeURIComponent(heliusKey())}&limit=${PAGE}${before ? "&before=" + before : ""}`;
  for (let a = 0; a < 3; a++) {
    const r = await fetch(url);
    if (r.status === 429 || r.status >= 500) { await new Promise((s) => setTimeout(s, 600 * 2 ** a)); continue; }
    if (!r.ok) throw new Error("Helius API HTTP " + r.status);
    const arr = await r.json();
    return Array.isArray(arr) ? arr : [];
  }
  throw new Error("Helius API busy (429/5xx) - try again shortly");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json();
    const address: string = body.address;
    if (!B58.test(address ?? "")) return json({ error: "invalid address" }, 400);
    const limit = Math.min(Math.max(+body.limit || 100, 1), 30000);
    const since = Math.max(+body.since || 0, 0);

    const sb = db();
    const { data: st } = await sb.from("sync_state").select("*").eq("address", address).maybeSingle();
    const s: Tx = st ?? { address, newest_time: null, newest_sig: null, oldest_time: null, oldest_sig: null, updated_at: null };
    const fresh = s.updated_at && Date.now() - new Date(s.updated_at).getTime() < FRESH_SECS * 1000;
    let pages = 0, added = 0;

    const toRows = (arr: Tx[], min = 0) =>
      arr.filter((t) => !t.transactionError && t.timestamp >= min)
        .map((t) => ({ address, signature: t.signature, block_time: t.timestamp, tx: shape(t) }));
    const save = async (rows: Tx[]) => {
      for (let i = 0; i < rows.length; i += 200) {
        const { error } = await sb.from("txs").upsert(rows.slice(i, i + 200), { onConflict: "address,signature" });
        if (error) throw new Error(error.message);
      }
      added += rows.length;
    };

    const first = s.newest_sig === null;

    if (!fresh) {
      // ---- forward: newest -> previous newest (or limit/since on the very first sync) ----
      let before: string | undefined, newestT: number | null = null, newestS: string | null = null;
      let lastT: number | null = null, lastS: string | null = null, reached = false, got = 0;
      while (pages < FWD_PAGES) {
        const arr = await page(address, before); pages++;
        if (!arr.length) { reached = true; break; }
        let cut = arr.length;
        if (!first) {
          const i = arr.findIndex((t) => t.signature === s.newest_sig || t.timestamp < s.newest_time);
          if (i >= 0) { cut = i; reached = true; }
        } else if (arr.some((t) => t.timestamp < since)) { reached = true; }
        const use = arr.slice(0, cut);
        const rows = toRows(use, first ? since : 0);
        await save(rows); got += rows.length;
        if (newestT === null && arr.length) { newestT = arr[0].timestamp; newestS = arr[0].signature; }
        if (use.length) { lastT = use[use.length - 1].timestamp; lastS = use[use.length - 1].signature; }
        if (reached || arr.length < PAGE) { reached = true; break; }
        if (first && got >= limit) break;
        before = arr[arr.length - 1].signature;
      }
      if (newestT !== null) {
        if (first || !reached) { // new/reset coverage = exactly what we fetched this run
          s.newest_time = newestT; s.newest_sig = newestS; s.oldest_time = lastT; s.oldest_sig = lastS;
        } else { s.newest_time = newestT; s.newest_sig = newestS; } // contiguous extension
      }
      if (reached && first && pages > 0 && lastT === null) { s.oldest_time = 0; }
      s.updated_at = new Date().toISOString();
      await sb.from("sync_state").upsert(s);
    }

    // ---- backward: extend history toward `since` ----
    let backPages = 0, backAdded = 0;
    const { count: have } = await sb.from("txs").select("signature", { count: "exact", head: true })
      .eq("address", address).gte("block_time", since);
    if (s.oldest_sig && s.oldest_time !== 0 && s.oldest_time > since && (have ?? 0) < limit) {
      let before: string = s.oldest_sig;
      while (backPages < BACK_PAGES && backAdded < limit) {
        const arr = await page(address, before); backPages++; pages++;
        if (!arr.length) { s.oldest_time = 0; break; }
        const rows = toRows(arr, since);
        await save(rows); backAdded += rows.length;
        const last = arr[arr.length - 1];
        s.oldest_time = last.timestamp; s.oldest_sig = last.signature; before = last.signature;
        if (arr.length < PAGE || last.timestamp < since) break;
      }
      s.updated_at = new Date().toISOString();
      await sb.from("sync_state").upsert(s);
    }
    const complete = s.oldest_time !== null && s.oldest_time <= since;

    // ---- serve from DB (PostgREST caps responses at 1000 rows) ----
    const out: { sig: string; tx: Tx }[] = [];
    for (let from = 0; out.length < limit; from += 1000) {
      const { data, error } = await sb.from("txs").select("signature,tx")
        .eq("address", address).gte("block_time", since)
        .order("block_time", { ascending: false }).range(from, from + 999);
      if (error) throw new Error(error.message);
      for (const r of data ?? []) out.push({ sig: r.signature, tx: r.tx });
      if (!data || data.length < 1000) break;
    }
    return json({
      txs: out.slice(0, limit),
      complete: complete || out.length >= limit,
      state: { newest_time: s.newest_time, oldest_time: s.oldest_time, pages, added },
    });
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
