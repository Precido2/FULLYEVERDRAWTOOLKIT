-- Quest Odds verification export. Run in Supabase -> SQL Editor.
-- Returns ONE cell of JSON: every settled run (with its on-chain draws) + only the cards those runs use.
-- Copy the cell, save it as d.json, then:  python3 tools/verify_odds.py --file d.json
-- Start with limit 500 to test; raise it if the editor can copy the whole cell.
with raw as (
  select run, quest, rules, last_time,
         -- some rows hold these as JSON *text* (a quoted string); unwrap them so both shapes work
         case when jsonb_typeof(party)     = 'string' then (party     #>> '{}')::jsonb else party     end as party,
         case when jsonb_typeof(survivors) = 'string' then (survivors #>> '{}')::jsonb else survivors end as survivors,
         case when jsonb_typeof(draws)     = 'string' then (draws     #>> '{}')::jsonb else draws     end as draws
  from public.quest_runs
  where status = 'settled' and survivors is not null and party is not null
  order by last_time desc
  limit 3000
),
ids as (
  select quest as id from raw
  union
  select (p ->> 'hero')::int  from raw, jsonb_array_elements(raw.party) p
  union
  select (p ->> 'equip')::int from raw, jsonb_array_elements(raw.party) p where (p ->> 'equip')::int <> 0
)
select jsonb_build_object(
  'cards', (select coalesce(jsonb_object_agg(c.id::text, jsonb_build_object(
              'id', c.id, 'rarity', c.data ->> 'rarity', 'kind', c.data ->> 'kind',
              'skill', c.data ->> 'skill', 'trait', c.data ->> 'trait')), '{}'::jsonb)
            from public.cards c where c.id in (select id from ids)),
  'runs',  (select coalesce(jsonb_agg(jsonb_build_object(
              'run', run, 'quest', quest, 'rules', rules, 'party', party, 'survivors', survivors, 'draws', draws)), '[]'::jsonb)
            from raw)
) as export;
