// Transaction indexer + saved-data API.
//   { address, limit?, since?, track? }  -> { txs:[{sig,tx}], complete, stale?, state }
//   { all:true }                         -> background sync: quest program + tracked wallets (called by pg_cron)
//   { stats:true }                       -> counts for the Saved tab
// Saved rows are ALWAYS served, even if the upstream provider fails (stale:true), so the UI never breaks.
// Coverage is ONE contiguous interval [oldest, newest] per address (no gaps): forward sync always runs to the
// previous newest tx; if it can't finish in one call coverage is reset to what was fetched; backward sync
// extends toward `since` and `complete` reports whether it got there.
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
const QUEST_PROGRAM = "GtsS1APAxL2bEfQQeQ7pg1WCKu9Xjdd8cvV7sgJjw1rc";
const PAGE = 100, BACK_PAGES = 30, FRESH_SECS = 10, MAX_TRACKED = 1000;

// deno-lint-ignore no-explicit-any
type Any = any;
function shape(t: Any) {
  const m = (i: Any) => ({ programId: i.programId, accounts: i.accounts || [], data: i.data || "" });
  const ixs = (t.instructions || []).map(m);
  const inner = (t.instructions || []).flatMap((i: Any) => (i.innerInstructions || []).map(m));
  return {
    blockTime: t.timestamp,
    transaction: { message: { instructions: ixs } },
    meta: { innerInstructions: [{ index: 0, instructions: inner }] },
  };
}
async function page(address: string, before?: string): Promise<Any[]> {
  const url = `https://api.helius.xyz/v0/addresses/${address}/transactions?api-key=${encodeURIComponent(heliusKey())}&limit=${PAGE}${before ? "&before=" + before : ""}`;
  for (let a = 0; a < 3; a++) {
    const r = await fetch(url);
    if (r.status === 429 || r.status >= 500) { await new Promise((s) => setTimeout(s, 600 * 2 ** a)); continue; }
    if (!r.ok) throw new Error("upstream " + r.status);
    const arr = await r.json();
    return Array.isArray(arr) ? arr : [];
  }
  throw new Error("upstream busy");
}

async function syncAddress(sb: Any, address: string, limit: number, since: number, fwdPages = 40) {
  const { data: st } = await sb.from("sync_state").select("*").eq("address", address).maybeSingle();
  const s: Any = st ?? { address, newest_time: null, newest_sig: null, oldest_time: null, oldest_sig: null, updated_at: null };
  const fresh = s.updated_at && Date.now() - new Date(s.updated_at).getTime() < FRESH_SECS * 1000;
  let pages = 0, added = 0, syncError = false;

  const toRows = (arr: Any[], min = 0) =>
    arr.filter((t) => !t.transactionError && t.timestamp >= min)
      .map((t) => ({ address, signature: t.signature, block_time: t.timestamp, tx: shape(t) }));
  const save = async (rows: Any[]) => {
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await sb.from("txs").upsert(rows.slice(i, i + 200), { onConflict: "address,signature" });
      if (error) throw new Error(error.message);
    }
    added += rows.length;
  };
  const first = s.newest_sig === null;

  try {
    if (!fresh) {
      let before: string | undefined, newestT: number | null = null, newestS: string | null = null;
      let lastT: number | null = null, lastS: string | null = null, reached = false, got = 0;
      while (pages < fwdPages) {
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
        if (newestT === null) { newestT = arr[0].timestamp; newestS = arr[0].signature; }
        if (use.length) { lastT = use[use.length - 1].timestamp; lastS = use[use.length - 1].signature; }
        if (reached || arr.length < PAGE) { reached = true; break; }
        if (first && got >= limit) break;
        before = arr[arr.length - 1].signature;
      }
      if (newestT !== null) {
        s.newest_time = newestT; s.newest_sig = newestS;
        if (first || !reached) { s.oldest_time = lastT; s.oldest_sig = lastS; }
      }
      if (first && reached && newestT === null) s.oldest_time = 0;
      s.updated_at = new Date().toISOString();
      await sb.from("sync_state").upsert(s);
    }
    const { count: have } = await sb.from("txs").select("signature", { count: "exact", head: true })
      .eq("address", address).gte("block_time", since);
    if (s.oldest_sig && s.oldest_time !== 0 && s.oldest_time > since && (have ?? 0) < limit) {
      let before: string = s.oldest_sig, backPages = 0, backAdded = 0;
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
  } catch (e) {
    console.error("sync failed", address, String((e as Error).message ?? e));
    syncError = true; // keep going: we still serve what is saved
  }
  return { s, pages, added, syncError };
}

async function serve(sb: Any, address: string, limit: number, since: number) {
  const out: { sig: string; tx: Any }[] = [];
  for (let from = 0; out.length < limit; from += 1000) {
    const { data, error } = await sb.from("txs").select("signature,tx")
      .eq("address", address).gte("block_time", since)
      .order("block_time", { ascending: false }).range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) out.push({ sig: r.signature, tx: r.tx });
    if (!data || data.length < 1000) break;
  }
  return out.slice(0, limit);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json();
    const sb = db();
    const now = Math.floor(Date.now() / 1000);

    if (body.stats) {
      const c = async (t: string) => (await sb.from(t).select("*", { count: "estimated", head: true })).count ?? 0;
      const { data: prog } = await sb.from("sync_state").select("newest_time,oldest_time,updated_at").eq("address", QUEST_PROGRAM).maybeSingle();
      return json({ txs: await c("txs"), tracked: await c("tracked_addresses"), cache: await c("rpc_cache"), program: prog ?? null });
    }

    if (body.all) { // background job: keep the quest program + tracked wallets warm
      const res: Any[] = [];
      const p = await syncAddress(sb, QUEST_PROGRAM, 1, now - 86400, 8);
      res.push({ address: QUEST_PROGRAM, added: p.added, err: p.syncError });
      const { data: tr } = await sb.from("tracked_addresses").select("address")
        .order("last_synced_at", { ascending: true, nullsFirst: true }).limit(3);
      for (const t of tr ?? []) {
        const r = await syncAddress(sb, t.address, 200, now - 14 * 86400, 6);
        await sb.from("tracked_addresses").update({ last_synced_at: new Date().toISOString() }).eq("address", t.address);
        res.push({ address: t.address, added: r.added, err: r.syncError });
      }
      return json({ synced: res });
    }

    const address: string = body.address;
    if (!B58.test(address ?? "")) return json({ error: "invalid address" }, 400);
    const limit = Math.min(Math.max(+body.limit || 100, 1), 30000);
    const since = Math.max(+body.since || 0, 0);

    if (body.track && address !== QUEST_PROGRAM) {
      const { count } = await sb.from("tracked_addresses").select("address", { count: "exact", head: true });
      const { data: ex } = await sb.from("tracked_addresses").select("address").eq("address", address).maybeSingle();
      if (ex) await sb.from("tracked_addresses").update({ last_requested_at: new Date().toISOString() }).eq("address", address);
      else if ((count ?? 0) < MAX_TRACKED) await sb.from("tracked_addresses").insert({ address });
    }

    const r = await syncAddress(sb, address, limit, since);
    const txs = await serve(sb, address, limit, since);
    const complete = r.syncError || (r.s.oldest_time !== null && r.s.oldest_time <= since) || txs.length >= limit;
    return json({
      txs, complete, stale: r.syncError || undefined,
      state: { newest_time: r.s.newest_time, oldest_time: r.s.oldest_time, pages: r.pages, added: r.added },
    });
  } catch (e) {
    console.error(String((e as Error).message ?? e));
    return json({ error: "temporarily unavailable" }, 500);
  }
});
