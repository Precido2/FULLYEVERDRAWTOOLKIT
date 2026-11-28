# Everdraw Toolkit

Static front-end (`index.html` + `css/` + `js/`) backed by Supabase Edge Functions that act as an
**indexer/cache** in front of Helius, so on-chain data is fetched once and then served from Postgres.

```
index.html          tiny shell (loads js/boot.js)
js/boot.js          loader: pulls views/*.html and js/*.js in order (serve over http(s), not file://)
views/              all page markup: header, nav, toast, tabs/*.html (incl. the new Saved tab)
js/runs.js          quest runs from the DB (saved in IndexedDB, delta-synced); js/ticker.js live card feed; sw.js service worker cache
js/store.js         IndexedDB saved data; js/live.js background sync worker; js/bg.js card-art background; js/saved.js exports
css/styles.css      theme (Avenir font, emerald/gold/purple palette, glass panels)
assets/bg/          world + temple background art (1920/1080 jpg); js/bg.js crossfades them per tab
fonts/              avenir-medium.woff2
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

## Data flow
cron (every minute) -> `txs` function syncs the quest program from Helius, backfills history, and DECODES runs into `quest_runs`.
Browser -> `runs` function (decoded runs / SQL leaderboard / per-wallet history), `catalog` (cards, one request), `rpc` + `proxy` (cached).
No page fetches or decodes raw on-chain data any more; the browser only keeps a cursor and asks "what changed since?".
