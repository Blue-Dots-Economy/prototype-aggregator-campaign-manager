-- Normalize raw JSON booleans and Yes/No strings exactly like the sync.
create or replace function public.results_flag(value text) returns boolean language sql immutable set search_path = public as $$
 select case when lower(trim(value)) in ('yes','true','1','y') then true when lower(trim(value)) in ('no','false','0','n') then false else null end
$$;
create index if not exists raya_calls_results_day on public.raya_calls (day, agent_id) where not is_test;
create index if not exists raya_calls_results_batch on public.raya_calls (batch_id, started_at) where not is_test;

-- Shared filter. City is resolved to agent ids on the server (section 4).
create or replace function public.results_scope(p_from date, p_to date, p_program text,
  p_agent_ids text[], p_direction text)
returns setof public.raya_calls language sql stable set search_path = public as $$
  select * from raya_calls c
  where not c.is_test
    and (p_from is null or c.day >= p_from) and (p_to is null or c.day <= p_to)
    and (p_program is null or c.program = p_program)
    and (p_agent_ids is null or c.agent_id = any (p_agent_ids))
    and (p_direction is null or c.direction = p_direction)
$$;

create or replace function public.results_overview(p_from date, p_to date, p_program text default null,
  p_agent_ids text[] default null, p_direction text default null)
returns jsonb language sql stable security definer set search_path = public as $$
with s as materialized (select * from results_scope(p_from, p_to, p_program, p_agent_ids, p_direction)),
agg as (
  select grouping(day, agent_id) as g, day, agent_id, min(agent_name) as agent_name, min(program) as program,
    count(*) as calls,
    count(*) filter (where connected) as connected,
    count(*) filter (where direction = 'outbound') as out_calls,
    count(*) filter (where direction = 'outbound' and connected) as out_connected,
    count(engaged) as engaged_reported, count(*) filter (where engaged) as engaged,
    count(applied) as applied_reported, count(*) filter (where applied) as applied,
    coalesce(sum(applications), 0) as applications,
    count(*) filter (where connected and duration_s >= 90) as stayed_calls,
    avg(duration_s) filter (where connected) as avg_duration_s,
    count(*) filter (where connected and (results_flag(fields->>'loc_pin') is not null or results_flag(fields->>'loc_area') is not null or results_flag(fields->>'loc_near') is not null)) as loc_asked,
    count(*) filter (where connected and results_flag(fields->>'loc_pin') is true) as loc_pin,
    count(*) filter (where connected and results_flag(fields->>'loc_area') is true) as loc_area,
    count(*) filter (where connected and results_flag(fields->>'loc_near') is true) as loc_near,
    count(*) filter (where connected and (results_flag(fields->>'loc_pin') is true or results_flag(fields->>'loc_area') is true or results_flag(fields->>'loc_near') is true)) as loc_any,
    count(*) filter (where connected and fields is not null and fields <> '{}'::jsonb) as recorded,
    count(*) filter (where connected and fields ?| array['call_engaged','jobs_shown','applied_to_job','ready_for_interview','job_status','new_job_mentioned','new_job_posted','posting_consent']) as headline_reported,
    jsonb_build_object(
      'Engaged',             count(*) filter (where connected and engaged),
      'Jobs shown',          count(*) filter (where connected and results_flag(fields->>'jobs_shown') is true),
      'Applied',             count(*) filter (where connected and applied),
      'Ready for interview', count(*) filter (where connected and results_flag(fields->>'ready_for_interview') is true),
      'Job checked',         count(*) filter (where connected and lower(trim(fields->>'job_status')) in ('active','closed')),
      'Job still open',      count(*) filter (where connected and lower(trim(fields->>'job_status')) = 'active'),
      'New job mentioned',   count(*) filter (where connected and results_flag(fields->>'new_job_mentioned') is true),
      'New job posted',      count(*) filter (where connected and results_flag(fields->>'new_job_posted') is true),
      'Agreed to post',      count(*) filter (where connected and lower(trim(fields->>'posting_consent')) = 'given')
    ) as counts,
    min(day) as first_day, max(day) as last_day
  from s group by grouping sets ((day), (agent_id), ())
),
people as (select
    count(distinct phone_key) as people,
    count(distinct phone_key) filter (where connected) as people_reached,
    count(distinct phone_key) filter (where connected and duration_s >= 90) as people_stayed,
    count(distinct phone_key) filter (where program = 'kkb') as people_seekers,
    count(distinct phone_key) filter (where applied) as people_applied
  from s),
drops as (select dr as label, count(*) as calls
  from (select lower(trim(replace(drop_reason, '_', ' '))) as dr from s) x
  where dr is not null and dr not in ('', 'na', 'n/a', 'none', 'null', 'not a drop', 'unknown')
  group by dr)
select jsonb_build_object(
  'kpis',   (select to_jsonb(a) - 'g' - 'day' - 'agent_id' - 'agent_name' - 'program' from agg a where g = 3)
            || (select to_jsonb(p) from people p),
  'daily',  (select coalesce(jsonb_agg(to_jsonb(a) - 'g' - 'agent_id' - 'agent_name' - 'program' order by day), '[]') from agg a where g = 1),
  'agents', (select coalesce(jsonb_agg(to_jsonb(a) - 'g' - 'day' order by calls desc), '[]') from agg a where g = 2),
  'dropReasons', (select coalesce(jsonb_agg(d order by d.calls desc), '[]') from (select * from drops order by calls desc limit 10) d),
  'dropTotal',   (select coalesce(sum(calls), 0) from drops))
$$;

create or replace function public.results_recent_campaigns(p_from date, p_to date, p_program text default null,
  p_agent_ids text[] default null, p_direction text default null)
returns jsonb language sql stable security definer set search_path = public as $$
with s as materialized (select * from results_scope(p_from, p_to, p_program, p_agent_ids, p_direction)
                        where batch_id is not null and batch_id <> ''),
recent as (select batch_id, max(started_at) as last_start from s group by batch_id
           order by max(started_at) desc nulls last, batch_id desc limit 10),
agg as (select batch_id, min(day) as first_day, max(day) as last_day, min(agent_id) as agent_id,
    min(agent_name) as agent_name, min(program) as program, count(*) as calls,
    count(*) filter (where connected) as answered,
    count(distinct coalesce(phone_key, call_id)) as people,
    count(distinct coalesce(phone_key, call_id)) filter (where connected) as reached,
    count(distinct coalesce(phone_key, call_id)) filter (where connected and duration_s >= 90) as stayed,
    count(distinct coalesce(phone_key, call_id)) filter (where applied) as people_applied,
    count(*) filter (where connected and fields is not null and fields <> '{}'::jsonb) as recorded,
    count(*) filter (where connected and applied) as main_applied,
    count(*) filter (where connected and results_flag(fields->>'new_job_posted') is true) as main_posted,
    count(*) filter (where connected and (results_flag(fields->>'loc_pin') is not null or results_flag(fields->>'loc_area') is not null or results_flag(fields->>'loc_near') is not null)) as loc_asked,
    count(*) filter (where connected and (results_flag(fields->>'loc_pin') is true or results_flag(fields->>'loc_area') is true or results_flag(fields->>'loc_near') is true)) as loc_any
  from s where batch_id in (select batch_id from recent) group by batch_id)
select coalesce(jsonb_agg(to_jsonb(agg) || jsonb_build_object('name', b.name) order by r.last_start desc nulls last, agg.batch_id desc), '[]')
from agg join recent r using (batch_id) left join raya_batches b using (batch_id)
$$;

create or replace function public.results_filter_options(p_from date default null, p_to date default null, p_program text default null, p_agent_ids text[] default null, p_direction text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.calls desc), '[]') from (
    select agent_id, min(agent_name) as agent_name, min(program) as program, count(*) as calls,
           min(day) as first_day, max(day) as last_day
    from results_scope(p_from, p_to, p_program, p_agent_ids, p_direction) group by agent_id) x
$$;

revoke all on function public.results_flag(text), public.results_scope(date,date,text,text[],text), public.results_overview(date,date,text,text[],text), public.results_recent_campaigns(date,date,text,text[],text), public.results_filter_options(date,date,text,text[],text) from public, anon, authenticated;
grant execute on function public.results_flag(text), public.results_scope(date,date,text,text[],text), public.results_overview(date,date,text,text[],text), public.results_recent_campaigns(date,date,text,text[],text), public.results_filter_options(date,date,text,text[],text) to service_role;
