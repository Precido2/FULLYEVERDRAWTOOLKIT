-- Wallets the app keeps synced in the background (added automatically when a user sets their wallet).
create table if not exists public.tracked_addresses (
  address            text primary key,
  created_at         timestamptz not null default now(),
  last_requested_at  timestamptz not null default now(),
  last_synced_at     timestamptz
);
alter table public.tracked_addresses enable row level security;

-- Replace the per-minute warm job: now syncs the quest program AND tracked wallets.
select cron.unschedule('ed-warm-quest-program') where exists (select 1 from cron.job where jobname='ed-warm-quest-program');
select cron.schedule('ed-warm-quest-program', '* * * * *', $$
  select net.http_post(
    url     := 'https://vcnlztsatyarsrlgmqsc.supabase.co/functions/v1/txs',
    headers := jsonb_build_object('content-type','application/json',
               'authorization','Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZjbmx6dHNhdHlhcnNybGdtcXNjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4Mjk3NDIsImV4cCI6MjExMTQwNTc0Mn0.9wYYWMIiEq66_zgRQvfOn40F-8t51qfJCpYDqYPjsco'),
    body    := '{"all":true}'::jsonb,
    timeout_milliseconds := 55000
  );
$$);
