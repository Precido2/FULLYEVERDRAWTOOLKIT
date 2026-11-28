// POST { method, params }  ->  { result, cached }
// Server-side Helius JSON-RPC/DAS proxy with a DB cache. The Helius key never reaches the browser.
import { cors, db, heliusRpcUrl, json } from "../_shared/common.ts";

// method -> cache TTL in seconds (0 = never cache)
const ALLOWED: Record<string, number> = {
  getAssetsByOwner: 300,
  getAssetsByGroup: 600,
  getAsset: 600,
  getAccountInfo: 60,
  getProgramAccounts: 300,
  getSignaturesForAddress: 20,
  getTransaction: 86400, // finalized txs are immutable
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

    if (ttl > 0) {
      const { data } = await sb.from("rpc_cache").select("result,expires_at").eq("key", key).maybeSingle();
      if (data && new Date(data.expires_at) > new Date()) return json({ result: data.result, cached: true });
    }

    const r = await fetch(heliusRpcUrl(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: "ed", method, params }),
    });
    if (r.status === 429) return json({ error: "Rate limited by upstream RPC (429)" }, 429);
    if (!r.ok) return json({ error: `RPC HTTP ${r.status}` }, 502);
    const j = await r.json();
    if (j.error) return json({ error: j.error.message ?? JSON.stringify(j.error) }, 502);

    if (ttl > 0) {
      await sb.from("rpc_cache").upsert({
        key, method, result: j.result,
        expires_at: new Date(Date.now() + ttl * 1000).toISOString(),
      });
    }
    return json({ result: j.result, cached: false });
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
