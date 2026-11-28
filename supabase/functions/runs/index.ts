// Quest-run API: every page reads decoded runs from the database (no raw tx fetching in the browser).
//   { since, until?, player?, status?, quest?, limit?, offset? } -> { runs, total?, more, cursor }
//   { changedSince, limit? }                                      -> { runs, more, cursor }   (delta sync)
//   { leaderboard:true, since, limit? }                           -> { rows, totals }
//   { totals:true, since }                                        -> { totals }
//   { ids:[run,...] }                                             -> { runs }
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "content-type": "application/json" } });
const QUEST_PROGRAM = "GtsS1APAxL2bEfQQeQ7pg1WCKu9Xjdd8cvV7sgJjw1rc";
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
// deno-lint-ignore no-explicit-any
type Any = any;
const toClient = (r: Any) => ({
  run: r.run, player: r.player, quest: r.quest, party: r.party, op: r.op, rules: r.rules,
  started: r.started, startSig: r.start_sig, draws: r.draws, resolved: r.resolved, resolveSig: r.resolve_sig,
  settled: r.settled, settleSig: r.settle_sig, returned: r.returned, grants: r.grants,
  survivors: r.survivors, loot: r.loot, status: r.status, upd: r.updated_ms,
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json();
    const url = Deno.env.get("SUPABASE_URL")!, key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const sb = createClient(url, key, { auth: { persistSession: false } });

    // keep data fresh without making the caller wait: if the index is stale, kick a quick sync in the background
    const { data: st } = await sb.from("sync_state").select("updated_at").eq("address", QUEST_PROGRAM).maybeSingle();
    if (!st || Date.now() - new Date(st.updated_at).getTime() > 25000) {
      // deno-lint-ignore no-explicit-any
      const kick = fetch(`${url}/functions/v1/txs`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` }, body: JSON.stringify({ all: true, quick: true }) }).catch(() => {});
      // deno-lint-ignore no-explicit-any
      (globalThis as Any).EdgeRuntime?.waitUntil?.(kick);
    }

    const since = Math.max(+body.since || 0, 0);
    if (body.leaderboard) {
      const [lb, tot] = await Promise.all([
        sb.rpc("lb_stats", { p_since: since, p_limit: Math.min(+body.limit || 1000, 5000) }),
        sb.rpc("run_totals", { p_since: since }),
      ]);
      if (lb.error) throw new Error(lb.error.message);
      return json({ rows: lb.data, totals: tot.data?.[0] ?? null });
    }
    if (body.totals) { const t = await sb.rpc("run_totals", { p_since: since }); return json({ totals: t.data?.[0] ?? null }); }
    if (Array.isArray(body.ids)) {
      const { data } = await sb.rpc("runs_by_ids", { p_ids: body.ids.slice(0, 200).map(String) });
      return json({ runs: (data ?? []).map(toClient) });
    }

    const limit = Math.min(Math.max(+body.limit || 1000, 1), 2000);
    if (body.changedSince !== undefined) {
      const cs = +body.changedSince || 0;
      const { data, error } = await sb.from("quest_runs").select("*").gt("updated_ms", cs).order("updated_ms", { ascending: true }).limit(limit);
      if (error) throw new Error(error.message);
      const rows = data ?? [];
      return json({ runs: rows.map(toClient), more: rows.length === limit, cursor: rows.length ? rows[rows.length - 1].updated_ms : cs });
    }

    // window / player query. `cursor` is captured BEFORE reading so later delta syncs can't miss updates.
    const { data: mx } = await sb.from("quest_runs").select("updated_ms").order("updated_ms", { ascending: false }).limit(1);
    const cursor = mx?.[0]?.updated_ms ?? 0;
    const offset = Math.max(+body.offset || 0, 0);
    let q = sb.from("quest_runs").select("*", offset === 0 ? { count: "exact" } : undefined).gte("last_time", since);
    if (body.until) q = q.lte("last_time", +body.until);
    if (body.player) { if (!B58.test(body.player)) return json({ error: "invalid address" }, 400); q = q.eq("player", body.player); }
    if (body.status) q = q.eq("status", String(body.status));
    if (body.quest !== undefined && body.quest !== null) q = q.eq("quest", +body.quest);
    const { data, error, count } = await q.order("last_time", { ascending: false }).range(offset, offset + limit - 1);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    return json({ runs: rows.map(toClient), total: count ?? undefined, more: rows.length === limit, nextOffset: offset + rows.length, cursor });
  } catch (e) {
    console.error(String((e as Error).message ?? e));
    return json({ error: "temporarily unavailable" }, 500);
  }
});
