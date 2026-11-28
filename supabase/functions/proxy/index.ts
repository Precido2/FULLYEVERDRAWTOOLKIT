// POST { url } -> { status, data, cached, stale? }
// Cached GET proxy for the few third-party APIs the app uses (host allow-list prevents abuse).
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

// host -> TTL seconds
const HOSTS: Record<string, number> = {
  "everdraw-game-api-mainnet-production.up.railway.app": 30,
  "api-mainnet.magiceden.dev": 60,
  "www.everdraw-assistant.xyz": 60,
};
async function sha(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { url } = await req.json();
    const u = new URL(url);
    if (u.protocol !== "https:" || !(u.hostname in HOSTS)) return json({ error: "host not allowed" }, 400);
    const ttl = HOSTS[u.hostname];
    const key = await sha("GET " + u.href);
    const sb = db();
    const { data: hit } = await sb.from("rpc_cache").select("result,expires_at").eq("key", key).maybeSingle();
    if (hit && new Date(hit.expires_at) > new Date()) return json({ ...hit.result, cached: true });

    let status = 0;
    try {
      const r = await fetch(u.href, { headers: { accept: "application/json" } });
      status = r.status;
      if (r.ok) {
        const data = await r.json();
        const result = { status: 200, data };
        await sb.from("rpc_cache").upsert({ key, method: "proxy", result, expires_at: new Date(Date.now() + ttl * 1000).toISOString() });
        return json({ ...result, cached: false });
      }
    } catch (_) { /* fall through to stale */ }
    if (hit) return json({ ...hit.result, cached: true, stale: true });
    return json({ status: status || 502, data: null });
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
