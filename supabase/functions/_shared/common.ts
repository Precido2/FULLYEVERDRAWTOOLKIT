import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

export const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

export const db = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

// Secret set with: supabase secrets set HELIUS_RPC_URL="https://mainnet.helius-rpc.com/?api-key=..."
export const heliusRpcUrl = () => {
  const u = Deno.env.get("HELIUS_RPC_URL");
  if (!u) throw new Error("HELIUS_RPC_URL secret is not set");
  return u;
};
export const heliusKey = () => {
  const k = new URL(heliusRpcUrl()).searchParams.get("api-key");
  if (!k) throw new Error("HELIUS_RPC_URL has no api-key");
  return k;
};
export const B58_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
