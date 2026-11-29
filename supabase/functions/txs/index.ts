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

// ---------------- quest decoder (server-side; mirrors the old browser decoder) ----------------
const INV_PROGRAM = "EaWSGGSZcScR4H8UQaY6EThML5MZNZD4gjC7rWiskZzj";
const DISC: Record<string, string> = { f161b4f540169465: "start_quest", f4b276818122063a: "resolve_quest", "9ec05ea4f575ac1f": "settle_quest", d4b54f2cc8f20d69: "start_quest_alt" };
const INV_DISC: Record<string, string> = { b16931d70376711f: "lock_items", "0cd82c296aea68a0": "return_items", "07d855ee364ff591": "grant" };
const B58A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58dec(s: string): Uint8Array {
  let n = 0n;
  for (const c of s) { const i = B58A.indexOf(c); if (i < 0) throw 0; n = n * 58n + BigInt(i); }
  const out: number[] = [];
  while (n > 0n) { out.push(Number(n & 255n)); n >>= 8n; }
  for (const c of s) { if (c === "1") out.push(0); else break; }
  return new Uint8Array(out.reverse());
}
const hex = (b: Uint8Array, a = 0, e = b.length) => Array.from(b.slice(a, e)).map((x) => x.toString(16).padStart(2, "0")).join("");
const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const ascii = (b: Uint8Array, a: number, e: number) => String.fromCharCode(...b.slice(a, e));

function decodeQuestIx(data: string, accounts: string[]): Any {
  let b: Uint8Array; try { b = b58dec(data); } catch { return null; }
  const name = DISC[hex(b, 0, 8)]; if (!name) return { name: "unknown" };
  if (name === "start_quest" || name === "start_quest_alt") { // two start variants: same data layout, different account order
    let o = 8; const op = ascii(b, o, o + 32); o += 32; const quest = u32(b, o); o += 4; const n = u32(b, o); o += 4;
    const party: { hero: number; equip: number }[] = [];
    for (let i = 0; i < n && o + 8 <= b.length; i++) { party.push({ hero: u32(b, o), equip: u32(b, o + 4) }); o += 8; }
    const alt = name === "start_quest_alt"; // alt: player=accounts[0], run=accounts[4]; standard: player=accounts[1], run=accounts[6]
    return { name: "start_quest", op, quest, party, rules: hex(b, o, o + 32), player: accounts[alt ? 0 : 1], run: accounts[alt ? 4 : 6] };
  }
  if (name === "resolve_quest") { const draws: number[] = []; for (let i = 0; i < 5; i++) draws.push(u16(b, 8 + i * 2)); return { name, draws, run: accounts[2] }; }
  if (name === "settle_quest") return { name, player: accounts[0], run: accounts[4] };
  return { name };
}
function decodeInvIx(data: string): Any {
  let b: Uint8Array; try { b = b58dec(data); } catch { return null; }
  const name = INV_DISC[hex(b, 0, 8)]; if (!name) return null;
  if (name === "return_items") { const n = u32(b, 40), items: { slot: number; amt: number }[] = []; let o = 44; for (let i = 0; i < n && o + 6 <= b.length; i++) { items.push({ slot: u32(b, o), amt: u16(b, o + 4) }); o += 6; } return { name, items }; }
  if (name === "grant") { const vals: number[] = []; for (let o = 40; o + 4 <= b.length; o += 4) vals.push(u32(b, o)); return { name, vals }; }
  return { name };
}
// Card ids are TYPES (copies allowed): the chain says how many copies of a slot came back, not WHICH copy lived.
// Among identical copies the LOWEST draws lived (a hero survives when draws[i+1] < its chance). No draws -> old
// behaviour (first copies). Exact when copies carry identical gear, best guess otherwise.
function pickSurvivors(party: Any[], left: Record<number, number>, draws: Any): boolean[] {
  const by = new Map<number, number[]>();
  party.forEach((p: Any, i: number) => { const s = p.hero - 1; (by.get(s) ?? by.set(s, []).get(s)!).push(i); });
  const out: boolean[] = new Array(party.length).fill(false);
  for (const [s, idx] of by) {
    const m = Math.min(left[s] || 0, idx.length);
    const ok = idx.length > 1 && Array.isArray(draws) && idx.every((i) => typeof draws[i + 1] === "number");
    const order = ok ? [...idx].sort((a, b) => (draws[a + 1] - draws[b + 1]) || (a - b)) : idx;
    for (let k = 0; k < m; k++) out[order[k]] = true;
    left[s] = (left[s] || 0) - m;
  }
  return out;
}
function derive(r: Any) {
  if (r.party && r.returned) {
    const left: Record<number, number> = {};
    r.returned.forEach((x: Any) => left[x.slot] = (left[x.slot] || 0) + x.amt);
    r.survivors = pickSurvivors(r.party, left, r.draws);
    r.party.forEach((p: Any) => { if (p.equip) { const s = p.equip - 1; if (left[s] > 0) left[s]--; } });
    const slots = new Set(r.party.flatMap((p: Any) => [p.hero - 1, p.equip - 1]));
    r.loot = Object.entries(left).filter(([s, a]) => (a as number) > 0 && !slots.has(+s)).map(([s, a]) => ({ slot: +s, amt: a }));
  }
  r.status = r.settled ? "settled" : r.resolved ? "resolved" : r.started ? "running" : "partial";
  r.heroes = r.party ? r.party.length : 0;
  r.lost = r.survivors ? r.survivors.filter((v: boolean) => !v).length : 0;
  r.win = r.survivors ? r.survivors.some(Boolean) : null;
  r.last_time = Math.max(r.started || 0, r.resolved || 0, r.settled || 0);
}

// Turn stored program txs into quest_runs rows (idempotent; resumes from `decoded_at is null`).
async function decodePending(sb: Any, budgetMs = 25000) {
  const t0 = Date.now(); let n = 0;
  while (Date.now() - t0 < budgetMs) {
    const { data, error } = await sb.from("txs").select("signature,block_time,tx").eq("address", QUEST_PROGRAM)
      .is("decoded_at", null).order("block_time", { ascending: true }).limit(400);
    if (error || !data?.length) break;
    const patches = new Map<string, Any>();
    for (const row of data) {
      const tx = row.tx, t = row.block_time, sig = row.signature;
      const ixs = tx?.transaction?.message?.instructions || [];
      const inner = (tx?.meta?.innerInstructions || []).flatMap((g: Any) => g.instructions || []);
      const inv = inner.filter((x: Any) => x.programId === INV_PROGRAM).map((x: Any) => decodeInvIx(x.data)).filter(Boolean);
      for (const ix of ixs) {
        if (ix.programId !== QUEST_PROGRAM || !ix.data) continue;
        const d = decodeQuestIx(ix.data, ix.accounts || []); if (!d || !d.run) continue;
        const p = patches.get(d.run) || {}; patches.set(d.run, p);
        if (d.name === "start_quest") Object.assign(p, { player: d.player, quest: d.quest, party: d.party, op: d.op, rules: d.rules, started: t, start_sig: sig });
        else if (d.name === "resolve_quest") Object.assign(p, { draws: d.draws, resolved: t, resolve_sig: sig });
        else if (d.name === "settle_quest") {
          const ret = inv.find((x: Any) => x.name === "return_items"), gr = inv.filter((x: Any) => x.name === "grant");
          Object.assign(p, { settle_player: d.player, settled: t, settle_sig: sig, returned: ret ? ret.items : [], grants: gr.map((g: Any) => g.vals) });
        }
      }
    }
    const ids = [...patches.keys()], existing = new Map<string, Any>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data: ex } = await sb.rpc("runs_by_ids", { p_ids: ids.slice(i, i + 200) });
      (ex ?? []).forEach((r: Any) => existing.set(r.run, r));
    }
    const base = Date.now() * 1000; let seq = 0; const rows: Any[] = [];
    for (const [run, p] of patches) {
      const { settle_player, ...rest } = p;
      const r: Any = { ...(existing.get(run) ?? {}), ...rest, run };
      if (!r.player && settle_player) r.player = settle_player;
      derive(r); r.updated_ms = base + (seq++);
      rows.push(r);
    }
    for (let i = 0; i < rows.length; i += 200) {
      const { error: e2 } = await sb.from("quest_runs").upsert(rows.slice(i, i + 200), { onConflict: "run" });
      if (e2) throw new Error(e2.message);
    }
    const sigs = data.map((r: Any) => r.signature);
    for (let i = 0; i < sigs.length; i += 200) await sb.rpc("mark_decoded", { p_address: QUEST_PROGRAM, p_sigs: sigs.slice(i, i + 200) });
    n += data.length;
  }
  return n;
}

async function lock(sb: Any, name: string, secs: number) {
  const { data } = await sb.from("job_lock").select("until").eq("name", name).maybeSingle();
  if (data && new Date(data.until) > new Date()) return false;
  await sb.from("job_lock").upsert({ name, until: new Date(Date.now() + secs * 1000).toISOString() });
  return true;
}
const unlock = (sb: Any, name: string) => sb.from("job_lock").upsert({ name, until: new Date(0).toISOString() });

async function syncAddress(sb: Any, address: string, limit: number, since: number, fwdPages = 40, backMax = BACK_PAGES) {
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
      while (backPages < backMax && backAdded < limit) {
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
      const und = await sb.from("txs").select("signature", { count: "exact", head: true }).eq("address", QUEST_PROGRAM).is("decoded_at", null);
      return json({ txs: await c("txs"), tracked: await c("tracked_addresses"), cache: await c("rpc_cache"), runs: await c("quest_runs"), cards: await c("cards"), undecoded: und.count ?? 0, program: prog ?? null });
    }

    if (body.all) { // background job (pg_cron every minute, or `quick` from the runs API): sync + backfill + decode
      if (!(await lock(sb, "sync", body.quick ? 40 : 110))) return json({ skipped: true });
      const res: Any = {};
      try {
        const p = await syncAddress(sb, QUEST_PROGRAM, 1, now - 86400, 8);
        res.program = { added: p.added, err: p.syncError };
        if (!body.quick) { // walk history backwards until the very first tx is indexed
          const bf = await syncAddress(sb, QUEST_PROGRAM, 1000000, 0, 0, 20);
          res.backfill = { added: bf.added, oldest: bf.s.oldest_time, err: bf.syncError };
        }
        res.decoded = await decodePending(sb, body.quick ? 8000 : 30000);
        if (!body.quick) {
          const { data: tr } = await sb.from("tracked_addresses").select("address")
            .order("last_synced_at", { ascending: true, nullsFirst: true }).limit(3);
          res.tracked = [];
          for (const t of tr ?? []) {
            const r = await syncAddress(sb, t.address, 200, now - 14 * 86400, 6);
            await sb.from("tracked_addresses").update({ last_synced_at: new Date().toISOString() }).eq("address", t.address);
            res.tracked.push({ address: t.address, added: r.added, err: r.syncError });
          }
        }
      } finally { await unlock(sb, "sync"); }
      return json(res);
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
