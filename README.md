# Everdraw Toolkit

Static front-end (`index.html` + `css/` + `js/`) backed by Supabase Edge Functions that act as an
**indexer/cache** in front of Helius, so on-chain data is fetched once and then served from Postgres.

```
index.html          page shell
css/styles.css      styles
js/env.js           PUBLIC config: Supabase URL + anon key (no secrets)
js/config.js        collections, program ids, discriminators, tiny helpers
js/core.js          storage, tabs, asset helpers
js/api.js           data layer: routes via backend when configured, else falls back to the old browser RPC box
js/*.js             one file per tab/feature (portfolio, scanner, quests, leaderboard, market, ...)
supabase/migrations tables: txs, sync_state, rpc_cache (RLS on, service-role only)
supabase/functions  rpc   -> allow-listed Helius JSON-RPC/DAS proxy, DB cache, serves stale on upstream failure
                    txs   -> gap-free transaction indexer (sync once, serve from DB, reports `complete`)
                    proxy -> cached GET proxy for game API / Magic Eden / community API (host allow-list)
supabase/migrations 0002: pg_cron warms the quest-program index every minute + daily cache cleanup
```

## Setup
1. Apply `supabase/migrations/0001_indexer.sql` to the project.
2. Set the secret (never commit it):
   `supabase secrets set HELIUS_RPC_URL="https://mainnet.helius-rpc.com/?api-key=YOUR_KEY" --project-ref YOUR_REF`
   (or Dashboard -> Edge Functions -> Secrets)
3. Deploy: `supabase functions deploy rpc txs proxy --project-ref YOUR_REF`
4. Put the project URL and anon key in `js/env.js`.

If `js/env.js` is left blank (it is now filled with the live project) the app behaves exactly as before (paste an RPC URL in the header).
