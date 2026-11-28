// Card catalog from the database in ONE request. If it is empty/stale the server scrapes assets.everdraw.io itself
// (instead of every visitor's browser firing ~600 requests).   POST {refresh?} -> { cards: { [id]: Card } }
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "content-type": "application/json", "cache-control": "public, max-age=300" } });
// deno-lint-ignore no-explicit-any
type Any = any;
const CARD_IMG = (id: number) => `https://assets.everdraw.io/v1/cards/${id}.png`;
const CARD_JSON = (id: number) => `https://assets.everdraw.io/packs/v1/cards/${id}.json`;

function parseCard(j: Any, id: number) {
  const a: Record<string, string> = {};
  (j.attributes || []).forEach((x: Any) => a[x.trait_type] = x.value);
  return { id, name: j.name || ("#" + id), img: j.image || CARD_IMG(id), rarity: a.rarity || "", kind: a.kind || "", skill: a.skill || "", trait: a.trait || "", desc: j.description || "" };
}
async function scrape(sb: Any) {
  const found: Any[] = []; let id = 1, miss = 0, maxSeen = 0, fails = 0; const CONC = 24;
  while (true) {
    const ids = Array.from({ length: CONC }, (_, k) => id + k); id += CONC;
    const res = await Promise.all(ids.map(async (i) => {
      try {
        const r = await fetch(CARD_JSON(i), { signal: AbortSignal.timeout(8000) });
        if (!r.ok) return null;
        return parseCard(await r.json(), i);
      } catch { fails++; return null; }
    }));
    res.forEach((c, k) => { if (c) { found.push(c); maxSeen = ids[k]; miss = 0; } else miss++; });
    if (fails >= CONC && !found.length) break;
    if ((maxSeen > 500 && miss >= 64) || id > 2000) break;
  }
  for (let i = 0; i < found.length; i += 200) {
    await sb.from("cards").upsert(found.slice(i, i + 200).map((c) => ({ id: c.id, data: c, updated_at: new Date().toISOString() })), { onConflict: "id" });
  }
  return found;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { data } = await sb.from("cards").select("id,data,updated_at").limit(5000);
    let rows: Any[] = (data ?? []).map((r: Any) => r.data);
    const newest = Math.max(0, ...(data ?? []).map((r: Any) => new Date(r.updated_at).getTime()));
    if (rows.length < 100 || body.refresh) rows = await scrape(sb);
    else if (Date.now() - newest > 7 * 864e5) (globalThis as Any).EdgeRuntime?.waitUntil?.(scrape(sb)); // refresh weekly, in the background
    const cards: Record<string, Any> = {};
    rows.forEach((c) => cards[c.id] = c);
    return json({ cards, n: rows.length });
  } catch (e) {
    console.error(String((e as Error).message ?? e));
    return json({ error: "temporarily unavailable" }, 500);
  }
});
