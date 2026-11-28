-- Keep the indexer warm and the cache tidy, independent of page visits.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Every minute: pull any new Everdraw quest-program txs (limit 1 = tiny response; sync does the work).
select cron.unschedule('ed-warm-quest-program') where exists (select 1 from cron.job where jobname='ed-warm-quest-program');
select cron.schedule('ed-warm-quest-program', '* * * * *', $$
  select net.http_post(
    url     := 'https://vcnlztsatyarsrlgmqsc.supabase.co/functions/v1/txs',
    headers := jsonb_build_object('content-type','application/json',
               'authorization','Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZjbmx6dHNhdHlhcnNybGdtcXNjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4Mjk3NDIsImV4cCI6MjExMTQwNTc0Mn0.9wYYWMIiEq66_zgRQvfOn40F-8t51qfJCpYDqYPjsco'),
    body    := jsonb_build_object('address','GtsS1APAxL2bEfQQeQ7pg1WCKu9Xjdd8cvV7sgJjw1rc','limit',1,'since',extract(epoch from now())::bigint - 86400),
    timeout_milliseconds := 55000
  );
$$);

-- Daily: drop cache rows that expired more than a day ago (stale fallback window).
select cron.unschedule('ed-clean-cache') where exists (select 1 from cron.job where jobname='ed-clean-cache');
select cron.schedule('ed-clean-cache', '17 3 * * *', $$
  delete from public.rpc_cache where expires_at < now() - interval '1 day';
$$);
