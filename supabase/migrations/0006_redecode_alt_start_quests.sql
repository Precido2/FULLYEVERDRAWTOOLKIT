-- The quest program has TWO start_quest instructions: the one the decoder knew (disc f161b4f540169465, player at
-- accounts[1], run at accounts[6]) and a second one (disc d4b54f2cc8f20d69, player at accounts[0], run at accounts[4])
-- with the same data layout. The second was ignored, so ~2.4k runs had no party/start (and were missing from the
-- leaderboard). Queue the transactions that contain it for re-decoding; the cron job merges them into quest_runs
-- (idempotent) and bumps updated_ms so browsers re-sync those runs.
update public.txs t
   set decoded_at = null
 where t.address = 'GtsS1APAxL2bEfQQeQ7pg1WCKu9Xjdd8cvV7sgJjw1rc'
   and exists (
     select 1 from jsonb_array_elements(t.tx->'transaction'->'message'->'instructions') ix
      where ix->>'programId' = 'GtsS1APAxL2bEfQQeQ7pg1WCKu9Xjdd8cvV7sgJjw1rc'
        and ix->>'data' like 'gwHya888X1%'
   );
