-- Decoded quest runs (built once, server-side, from the indexed program txs) + card catalog + helpers.

alter table public.txs add column if not exists decoded_at timestamptz;
create index if not exists txs_undecoded_idx on public.txs (address, block_time) where decoded_at is null;

create table if not exists public.quest_runs (
  run         text primary key,
  player      text,
  quest       int,
  op          text,
  rules       text,
  party       jsonb,
  draws       jsonb,
  returned    jsonb,
  grants      jsonb,
  survivors   jsonb,
  loot        jsonb,
  started     bigint,
  resolved    bigint,
  settled     bigint,
  start_sig   text,
  resolve_sig text,
  settle_sig  text,
  status      text   not null default 'partial',
  heroes      int    not null default 0,
  lost        int    not null default 0,
  win         boolean,
  last_time   bigint not null default 0,
  updated_ms  bigint not null default 0
);
create index if not exists quest_runs_last_idx    on public.quest_runs (last_time desc);
create index if not exists quest_runs_player_idx  on public.quest_runs (player, last_time desc);
create index if not exists quest_runs_started_idx on public.quest_runs (started desc);
create index if not exists quest_runs_upd_idx     on public.quest_runs (updated_ms);
alter table public.quest_runs enable row level security;

create table if not exists public.cards (
  id         int primary key,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.cards enable row level security;

create table if not exists public.job_lock (
  name  text primary key,
  until timestamptz not null
);
alter table public.job_lock enable row level security;

-- batch helpers (POST bodies, so no URL-length limits)
create or replace function public.mark_decoded(p_address text, p_sigs text[]) returns void
language sql as $$ update public.txs set decoded_at = now() where address = p_address and signature = any(p_sigs) $$;

create or replace function public.runs_by_ids(p_ids text[]) returns setof public.quest_runs
language sql stable as $$ select * from public.quest_runs where run = any(p_ids) $$;

-- aggregates computed in SQL (no client-side crunching)
create or replace function public.lb_stats(p_since bigint, p_limit int default 1000)
returns table(player text, quests int, settled int, wins int, losses int, heroes int, lost int, open int, last bigint)
language sql stable as $$
  select player,
         count(*)::int,
         count(*) filter (where survivors is not null)::int,
         count(*) filter (where win is true)::int,
         count(*) filter (where win is false)::int,
         coalesce(sum(heroes) filter (where survivors is not null),0)::int,
         coalesce(sum(lost)   filter (where survivors is not null),0)::int,
         count(*) filter (where survivors is null)::int,
         max(last_time)
  from public.quest_runs
  where player is not null and started >= p_since
  group by player order by count(*) desc limit p_limit
$$;

create or replace function public.run_totals(p_since bigint)
returns table(total int, settled int, wins int, losses int, heroes int, lost int, running int, players int)
language sql stable as $$
  select count(*)::int,
         count(*) filter (where survivors is not null)::int,
         count(*) filter (where win is true)::int,
         count(*) filter (where win is false)::int,
         coalesce(sum(heroes) filter (where survivors is not null),0)::int,
         coalesce(sum(lost)   filter (where survivors is not null),0)::int,
         count(*) filter (where status <> 'settled')::int,
         count(distinct player)::int
  from public.quest_runs where last_time >= p_since
$$;
