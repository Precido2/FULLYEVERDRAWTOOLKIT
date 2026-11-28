// POST { address, limit?, since?, index? } -> { txs: [{sig, tx}], state }
// Indexer: pulls Helius Enhanced Transactions for an address ONCE, stores them in Postgres,
// and serves later requests from the DB (only fetching what is new / further back).
import { B58_ADDR, cors, db, heliusKey, json } from "../_shared/common.ts";

const PAGE = 100;             // Helius max per request
const MAX_PAGES_PER_CALL = 30; // keep each invocation inside the function time limit
const FRESH_SECS = 15;         // skip upstream check if synced this recently

// Same shape the frontend's buildRuns() expects (mirrors fromHelius() in the old index.html)
// deno-lint-ignore no-explicit-any
function shape(t: any) {
  // deno-lint-ignore no-explicit-any
  const m = (i: any) => ({ programId: i.programId, accounts: i.accounts || [], data: i.data || "" });
  const ixs = (t.instructions || []).map(m);
  // deno-lint-ignore no-explicit-any
  const inner = (t.instructions || []).flatMap((i: any) => (i.innerInstructions || []).map(m));
  return {
    blockTime: t.timestamp,
    transaction: { message: { instructions: ixs } },
    meta: { innerInstructions: [{ index: 0, instructions: inner }] },
  };
}

async function page(address: string, before?: string) {
  const url = `https://api.helius.xyz/v0/addresses/${address}/transactions?api-key=${
    encodeURIComponent(heliusKey())
  }&limit=${PAGE}${before ? "&before=" + before : ""}`;
  const r = await fetch(url);
  if (r.status === 429) throw new Error("Rate limited by upstream (429)");
  if (!r.ok) throw new Error("Helius API HTTP " + r.status);
  const arr = await r.json();
  return Array.isArray(arr) ? arr : [];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json();
    const address: string = body.address;
    const limit = Math.min(Math.max(+body.limit || 100, 1), 30000);
    const since = Math.max(+body.since || 0, 0);
    if (!B58_ADDR.test(address ?? "")) return json({ error: "invalid address" }, 400);

    const sb = db();
    const { data: st } = await sb.from("sync_state").select("*").eq("address", address).maybeSingle();
    let state = st ?? { address, newest_time: null, newest_sig: null, oldest_time: null, oldest_sig: null, updated_at: null };

    const fresh = state.updated_at && Date.now() - new Date(state.updated_at).getTime() < FRESH_SECS * 1000;
    const needBack = state.oldest_time !== null && since > 0 ? state.oldest_time > since : state.oldest_time === null;
    let pages = 0, fetched = 0;
    // deno-lint-ignore no-explicit-any
    const save = async (rows: any[]) => {
      if (!rows.length) return;
      for (let i = 0; i < rows.length; i += 200) {
        const { error } = await sb.from("txs").upsert(rows.slice(i, i + 200), { onConflict: "address,signature" });
        if (error) throw new Error(error.message);
      }
    };

    if (!fresh || needBack) {
      // 1) forward: newest -> down to what we already have (or `since` on first sync)
      if (!fresh) {
        let before: string | undefined;
        const stop = state.newest_time ?? since;
        outer: while (pages < MAX_PAGES_PER_CALL && fetched < limit) {
          const arr = await page(address, before); pages++;
          if (!arr.length) break;
          // deno-lint-ignore no-explicit-any
          const rows: any[] = [];
          for (const t of arr) {
            if (t.timestamp < stop || (state.newest_sig && t.signature === state.newest_sig)) { await save(rows); break outer; }
            if (t.transactionError) continue;
            rows.push({ address, signature: t.signature, block_time: t.timestamp, tx: shape(t) });
          }
          await save(rows); fetched += rows.length;
          const last = arr[arr.length - 1];
          if (!before && (state.newest_time === null || arr[0].timestamp >= state.newest_time)) {
            state.newest_time = arr[0].timestamp; state.newest_sig = arr[0].signature;
          }
          if (state.oldest_time === null || last.timestamp < state.oldest_time) {
            state.oldest_time = last.timestamp; state.oldest_sig = last.signature;
          }
          before = last.signature;
          if (arr.length < PAGE) break;
        }
      }
      // 2) backward: extend history further back until `since`
      if (needBack && state.oldest_sig && state.oldest_time !== null && state.oldest_time > since) {
        let before: string | undefined = state.oldest_sig;
        while (pages < MAX_PAGES_PER_CALL && fetched < limit) {
          const arr = await page(address, before); pages++;
          if (!arr.length) { state.oldest_time = 0; break; }
          // deno-lint-ignore no-explicit-any
          const rows: any[] = [];
          for (const t of arr) {
            if (t.timestamp < since) continue;
            if (t.transactionError) continue;
            rows.push({ address, signature: t.signature, block_time: t.timestamp, tx: shape(t) });
          }
          await save(rows); fetched += rows.length;
          const last = arr[arr.length - 1];
          state.oldest_time = last.timestamp; state.oldest_sig = last.signature; before = last.signature;
          if (arr.length < PAGE || last.timestamp < since) break;
        }
      }
      state.updated_at = new Date().toISOString();
      await sb.from("sync_state").upsert(state);
    }

    // Serve from the DB (PostgREST caps a response at 1000 rows -> page through it)
    // deno-lint-ignore no-explicit-any
    const out: { sig: string; tx: any }[] = [];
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
      state: { newest_time: state.newest_time, oldest_time: state.oldest_time, pagesFetched: pages, newRows: fetched },
    });
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
