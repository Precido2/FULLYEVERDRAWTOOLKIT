-- Fix: when a party fields the SAME hero card more than once, the chain only says how many copies came back, not
-- WHICH ones. The old decoder marked the FIRST copies as survivors. Among identical copies the LOWEST draws lived
-- (a hero survives when draws[i+1] < its chance). No draws -> first copies, as before.
-- Exact when the copies carry identical gear; a best guess otherwise (the chain doesn't say which copy had which gear).

create or replace function public.assign_survivors(p_party jsonb, p_returned jsonb, p_draws jsonb)
returns jsonb language sql immutable as $$
  with party as (
    select (ord - 1)::int as idx, ((e->>'hero')::int - 1) as slot
    from jsonb_array_elements(p_party) with ordinality as t(e, ord)
  ),
  d as (
    select idx, slot,
           case when jsonb_typeof(p_draws -> (idx + 1)) = 'number' then (p_draws ->> (idx + 1))::numeric end as draw
    from party
  ),
  g as (
    select *, count(*) over (partition by slot) as cnt,
              bool_and(draw is not null) over (partition by slot) as alld
    from d
  ),
  ret as (
    select (e->>'slot')::int as slot, sum((e->>'amt')::int) as amt
    from jsonb_array_elements(coalesce(p_returned, '[]'::jsonb)) as e group by 1
  ),
  r as (
    select g.idx,
           row_number() over (partition by g.slot order by case when g.cnt > 1 and g.alld then g.draw end, g.idx) as rn,
           coalesce(ret.amt, 0) as amt
    from g left join ret using (slot)
  )
  select coalesce(jsonb_agg(rn <= amt order by idx), '[]'::jsonb) from r
$$;

-- Re-assign survivors for existing duplicate-hero runs, and bump updated_ms (strictly above everything already
-- stored) so every browser's delta sync ("changed since my cursor") picks the corrected rows up.
with dup as (
  select q.run, public.assign_survivors(q.party, q.returned, q.draws) as surv
  from public.quest_runs q
  where q.survivors is not null and q.party is not null
    and (select count(distinct e->>'hero') from jsonb_array_elements(q.party) e) < jsonb_array_length(q.party)
),
chg as (
  select d.run, d.surv, row_number() over (order by d.run) as rn
  from dup d join public.quest_runs q using (run)
  where q.survivors is distinct from d.surv
),
base as (
  select greatest(coalesce(max(updated_ms), 0), (extract(epoch from clock_timestamp()) * 1000000)::bigint) as b
  from public.quest_runs
)
update public.quest_runs q
   set survivors = c.surv, updated_ms = base.b + c.rn
  from chg c, base
 where q.run = c.run;
