-- Indexer storage for Everdraw Toolkit. Accessed only by Edge Functions (service role).

create table if not exists public.txs (
  address     text   not null,
  signature   text   not null,
  block_time  bigint not null,
  tx          jsonb  not null,
  created_at  timestamptz not null default now(),
  primary key (address, signature)
);
create index if not exists txs_addr_time_idx on public.txs (address, block_time desc);

create table if not exists public.sync_state (
  address      text primary key,
  newest_time  bigint,
  newest_sig   text,
  oldest_time  bigint,
  oldest_sig   text,
  updated_at   timestamptz not null default now()
);

create table if not exists public.rpc_cache (
  key         text primary key,
  method      text not null,
  result      jsonb,
  expires_at  timestamptz not null
);
create index if not exists rpc_cache_exp_idx on public.rpc_cache (expires_at);

-- Lock everything down: no public policies; the service role bypasses RLS.
alter table public.txs        enable row level security;
alter table public.sync_state enable row level security;
alter table public.rpc_cache  enable row level security;
