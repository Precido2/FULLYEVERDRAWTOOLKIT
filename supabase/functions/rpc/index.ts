// POST { method, params } -> { result, cached, stale? }
// Allow-listed Helius JSON-RPC/DAS proxy with a DB cache. Serves stale data if upstream fails.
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
const rpcUrl = () => {
  const u = Deno.env.get("HELIUS_RPC_URL");
  if (!u) throw new Error("HELIUS_RPC_URL secret is not set");
  return u;
};

// method -> cache TTL seconds
const ALLOWED: Record<string, number> = {
  getAssetsByOwner: 300, getAssetsByGroup: 600, getAsset: 600, getAccountInfo: 60,
  getProgramAccounts: 300, getSignaturesForAddress: 20, getTransaction: 86400,
};
async function sha(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { method, params } = await req.json();
    if (!(method in ALLOWED)) return json({ error: `method not allowed: ${method}` }, 400);
    const ttl = ALLOWED[method];
    const key = await sha(method + JSON.stringify(params ?? null));
    const sb = db();
    const { data: hit } = await sb.from("rpc_cache").select("result,expires_at").eq("key", key).maybeSingle();
    if (hit && new Date(hit.expires_at) > new Date()) return json({ result: hit.result, cached: true });

    let err = "", status = 502;
    for (let a = 0; a < 3; a++) {
      const r = await fetch(rpcUrl(), {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: "ed", method, params }),
      });
      if (r.status === 429 || r.status >= 500) { err = `Upstream RPC ${r.status}`; status = r.status === 429 ? 429 : 502; await new Promise((s) => setTimeout(s, 500 * 2 ** a)); continue; }
      if (!r.ok) { err = `RPC HTTP ${r.status}`; break; }
      const j = await r.json();
      if (j.error) { err = j.error.message ?? JSON.stringify(j.error); break; }
      await sb.from("rpc_cache").upsert({ key, method, result: j.result, expires_at: new Date(Date.now() + ttl * 1000).toISOString() });
      return json({ result: j.result, cached: false });
    }
    if (hit) return json({ result: hit.result, cached: true, stale: true }); // better stale than broken
    return json({ error: err || "upstream failure" }, status);
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
