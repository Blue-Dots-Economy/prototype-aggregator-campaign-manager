-- Calls overview: the questions Results does not answer for a date range.
-- People funnel, how far answered calls got, when people pick up, and how many tries it takes.
-- Same scope as Results (results_scope: test calls out, IST days, program, agent ids, direction).
-- "Spoke" = connected and the transcript shows the person said more than hello
-- (end_stage opening, short_talk or talk). Voicemail and no_words are not a person speaking.
create or replace function public.calls_overview(p_from date, p_to date, p_program text default null,
  p_agent_ids text[] default null, p_direction text default null)
returns jsonb language sql stable security definer set search_path = public, pg_catalog as $$
with s as materialized (
  select coalesce(phone_key, call_id) as pk, call_id, started_at, day, hour, agent_id, connected, engaged, applied,
    duration_s, end_stage,
    connected and end_stage in ('opening', 'short_talk', 'talk') as spoke,
    results_flag(fields->>'jobs_shown') is true as jobs_shown
  from results_scope(p_from, p_to, p_program, p_agent_ids, p_direction)
),
n as (
  select pk, connected, row_number() over (partition by pk order by started_at, call_id) as rn from s
),
p as (
  select s.pk, count(*) as attempts, bool_or(s.connected) as reached, bool_or(s.spoke) as spoke,
    bool_or(s.connected and s.duration_s >= 90) is true as stayed,
    count(s.engaged) > 0 as engaged_reported, bool_or(s.engaged) is true as engaged,
    bool_or(s.jobs_shown) as jobs_shown,
    count(s.applied) > 0 as applied_reported, bool_or(s.applied) is true as applied
  from s group by s.pk
),
first_hit as (select pk, min(rn) as k from n where connected group by pk)
select jsonb_build_object(
  'funnel', (select jsonb_build_object(
    'called', count(*),
    'reached', count(*) filter (where reached),
    'spoke', count(*) filter (where spoke),
    'stayed', count(*) filter (where stayed),
    'engaged_reported', count(*) filter (where engaged_reported),
    'engaged', count(*) filter (where engaged),
    'jobs_shown', count(*) filter (where jobs_shown),
    'applied_reported', count(*) filter (where applied_reported),
    'applied', count(*) filter (where applied),
    'calls', (select count(*) from s),
    'connected_calls', (select count(*) from s where connected),
    'spoke_calls', (select count(*) from s where spoke)) from p),
  'stages', (select jsonb_build_object(
    'voicemail', count(*) filter (where end_stage = 'voicemail'),
    'no_words', count(*) filter (where end_stage = 'no_words'),
    'opening', count(*) filter (where end_stage = 'opening'),
    'short_talk', count(*) filter (where end_stage = 'short_talk'),
    'talk', count(*) filter (where end_stage = 'talk'),
    'unread', count(*) filter (where end_stage is null or end_stage not in ('voicemail', 'no_words', 'opening', 'short_talk', 'talk')))
    from s where connected),
  'hours', (select coalesce(jsonb_agg(x order by x.hour), '[]'::jsonb) from (
    select hour, count(*) as calls, count(*) filter (where connected) as connected, count(*) filter (where spoke) as spoke
    from s where hour is not null group by hour) x),
  'weekdays', (select coalesce(jsonb_agg(x order by x.dow), '[]'::jsonb) from (
    select extract(isodow from day)::int as dow, count(*) as calls, count(*) filter (where connected) as connected,
      count(*) filter (where spoke) as spoke
    from s where day is not null group by 1) x),
  'tries', (select coalesce(jsonb_agg(x order by x.k), '[]'::jsonb) from (
    select least(f.k, 4) as k, count(*) as people from first_hit f group by 1) x),
  'attempts', (select coalesce(jsonb_agg(x order by x.k), '[]'::jsonb) from (
    select least(attempts, 4) as k, count(*) as people, count(*) filter (where reached) as reached from p group by 1) x),
  'agents', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select agent_id, count(*) as calls, count(*) filter (where connected) as connected,
      count(*) filter (where spoke) as spoke, count(*) filter (where end_stage = 'voicemail') as voicemail
    from s group by agent_id) x)
)
$$;

revoke all on function public.calls_overview(date, date, text, text[], text) from public, anon, authenticated;
grant execute on function public.calls_overview(date, date, text, text[], text) to service_role;
