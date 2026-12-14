create table if not exists public.bot_call_findings (
  call_id text not null, detector text not null, signature text not null, agent text not null,
  day date, batch_id text, turn integer not null, turns integer not null, snippet text,
  primary key (call_id, signature, turn)
);
create index if not exists bot_call_findings_day on public.bot_call_findings(day);
create index if not exists bot_call_findings_batch on public.bot_call_findings(batch_id);
create index if not exists bot_call_findings_sig on public.bot_call_findings(agent, signature, day);
create table if not exists public.bot_call_scans (
  call_id text primary key, scanned_at timestamptz not null default now(), detector_version integer not null
);
create table if not exists public.bot_call_steps (
  call_id text primary key, agent text not null, day date, batch_id text, last_bot_hash text,
  last_bot_line text, tool_seq text, line_hashes text, tool_count integer not null default 0,
  max_tool_repeat integer not null default 0, max_bot_run integer not null default 0,
  last_turn integer not null default 0, turns integer not null default 0, bot_lines integer not null default 0
);
create index if not exists bot_call_steps_day on public.bot_call_steps(day);
create index if not exists bot_call_steps_batch on public.bot_call_steps(batch_id);
create table if not exists public.bot_issue_status (
  signature text not null, agent text not null,
  status text not null check (status in ('new','raised','fix_shipped','expected')),
  fixed_on date, note text check (char_length(note) <= 300), ref text, updated_by text not null,
  updated_at timestamptz not null default now(), primary key (signature, agent)
);
create table if not exists public.bot_doctor_state (
  key text primary key, value jsonb, updated_at timestamptz not null default now()
);
create table if not exists public.bot_doctor_cache (
  key text primary key, version text not null, value jsonb not null, computed_at timestamptz not null default now()
);
alter table public.bot_call_findings enable row level security;
alter table public.bot_call_scans enable row level security;
alter table public.bot_call_steps enable row level security;
alter table public.bot_issue_status enable row level security;
alter table public.bot_doctor_state enable row level security;
alter table public.bot_doctor_cache enable row level security;

create or replace function public.bot_doctor_bots() returns table(agent text)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.agent_name from public.raya_calls c join public.program_agents p on p.agent_id = c.agent_id and p.program in ('kkb','dkb')
  where c.day >= ((now() at time zone 'Asia/Kolkata')::date - 90) group by c.agent_name order by c.agent_name
$$;
create or replace function public.bot_doctor_scan_queue(p_version int, p_since date, p_limit int, p_agents text[])
returns table(call_id text, agent text, day date, batch_id text)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.call_id, c.agent_name, c.day, c.batch_id from public.raya_calls c left join public.bot_call_scans s on s.call_id = c.call_id
  where c.connected and not c.is_test and c.direction is distinct from 'inbound' and c.day >= p_since and c.agent_name = any(p_agents)
    and exists (select 1 from public.raya_call_details d where d.call_id = c.call_id and d.transcript is not null)
    and (s.call_id is null or s.detector_version < p_version)
  order by c.started_at desc nulls last, c.call_id desc limit least(greatest(p_limit, 1), 2000)
$$;
create or replace function public.bot_doctor_save_scan(p_version int, p_ids text[], p_findings jsonb, p_steps jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.bot_call_findings where call_id = any(p_ids);
  delete from public.bot_call_steps where call_id = any(p_ids);
  insert into public.bot_call_findings (call_id,detector,signature,agent,day,batch_id,turn,turns,snippet)
  select call_id,detector,signature,agent,day,batch_id,turn,turns,snippet
  from jsonb_to_recordset(p_findings) as x(call_id text,detector text,signature text,agent text,day date,batch_id text,turn int,turns int,snippet text) on conflict do nothing;
  insert into public.bot_call_steps (call_id,agent,day,batch_id,last_bot_hash,last_bot_line,tool_seq,line_hashes,tool_count,max_tool_repeat,max_bot_run,last_turn,turns,bot_lines)
  select call_id,agent,day,batch_id,last_bot_hash,last_bot_line,tool_seq,line_hashes,tool_count,max_tool_repeat,max_bot_run,last_turn,turns,bot_lines
  from jsonb_to_recordset(p_steps) as x(call_id text,agent text,day date,batch_id text,last_bot_hash text,last_bot_line text,tool_seq text,line_hashes text,tool_count int,max_tool_repeat int,max_bot_run int,last_turn int,turns int,bot_lines int);
  insert into public.bot_call_scans (call_id,detector_version,scanned_at) select id,p_version,now() from unnest(p_ids) as id
  on conflict (call_id) do update set detector_version=excluded.detector_version,scanned_at=now();
end $$;
create or replace function public.bot_doctor_version() returns text language sql stable security definer set search_path = public, pg_temp as $$
  select (select coalesce(max(id),0) from public.raya_sync_runs where finished_at is not null and calls > 0)
    || ':' || (select count(*) || '/' || coalesce(max(scanned_at)::text,'') from public.bot_call_scans)
    || ':' || (select coalesce(md5(string_agg(concat_ws('|',signature,agent,status,fixed_on,ref,note),',' order by signature,agent)),'') from public.bot_issue_status)
$$;
create or replace function public.bot_doctor_scanned(p_from date,p_to date,p_batch text)
returns table(agent text,n int) language sql stable security definer set search_path = public, pg_temp as $$
  select c.agent_name,count(*)::int from public.bot_call_scans s join public.raya_calls c on c.call_id=s.call_id
  where ((p_batch is not null and c.batch_id=p_batch) or (p_batch is null and c.day>=p_from and c.day<=p_to)) group by c.agent_name
$$;
create or replace function public.bot_doctor_rule_groups(p_from date,p_to date,p_batch text)
returns table(agent text,signature text,n int,first_day date,last_day date,examples text[],snippet text)
language sql stable security definer set search_path = public, pg_temp as $$
  select f.agent,f.signature,count(distinct f.call_id)::int,min(f.day),max(f.day),
    (array_agg(f.call_id||'|'||f.turn||'|'||f.turns||'|'||coalesce(c.duration_s,0) order by c.started_at desc nulls last,f.call_id desc))[1:5],
    (array_agg(f.snippet order by c.started_at desc nulls last,f.call_id desc))[1]
  from public.bot_call_findings f join public.raya_calls c on c.call_id=f.call_id
  where ((p_batch is not null and f.batch_id=p_batch) or (p_batch is null and f.day>=p_from and f.day<=p_to)) and f.detector<>'arg_value'
  group by f.agent,f.signature order by f.agent,f.signature limit 1000
$$;
create or replace function public.bot_doctor_rule_per_batch(p_from date,p_to date,p_batch text)
returns table(agent text,signature text,batch_id text,n int) language sql stable security definer set search_path = public, pg_temp as $$
  select f.agent,f.signature,f.batch_id,count(distinct f.call_id)::int from public.bot_call_findings f
  where ((p_batch is not null and f.batch_id=p_batch) or (p_batch is null and f.day>=p_from and f.day<=p_to)) and f.detector<>'arg_value' and f.batch_id is not null
  group by f.agent,f.signature,f.batch_id limit 1000
$$;
create or replace function public.bot_doctor_batch_info(p_ids text[])
returns table(batch_id text,name text,of int) language sql stable security definer set search_path = public, pg_temp as $$
  select c.batch_id,max(b.name),count(s.call_id)::int from public.raya_calls c left join public.raya_batches b on b.batch_id=c.batch_id
  left join public.bot_call_scans s on s.call_id=c.call_id where c.batch_id=any(p_ids) group by c.batch_id limit 1000
$$;
create or replace function public.bot_doctor_campaigns_in_scope(p_from date,p_to date,p_batch text)
returns table(agent text,batch_id text,name text,day date,of int) language sql stable security definer set search_path = public, pg_temp as $$
  select c.agent_name,c.batch_id,max(b.name),min(c.day),count(*)::int from public.bot_call_scans s join public.raya_calls c on c.call_id=s.call_id
  left join public.raya_batches b on b.batch_id=c.batch_id where ((p_batch is not null and c.batch_id=p_batch) or (p_batch is null and c.day>=p_from and c.day<=p_to)) and c.batch_id is not null
  group by c.agent_name,c.batch_id limit 1000
$$;
create or replace function public.bot_doctor_first_seen(p_sigs text[])
returns table(agent text,signature text,first_day date) language sql stable security definer set search_path = public, pg_temp as $$
  select agent,signature,min(day) from public.bot_call_findings where signature=any(p_sigs) group by agent,signature limit 1000
$$;
create or replace function public.bot_doctor_arg_values(p_from date,p_to date,p_batch text)
returns table(agent text,signature text,value text,n int,first_day date,last_day date) language sql stable security definer set search_path = public, pg_temp as $$
  select agent,signature,snippet,count(distinct call_id)::int,min(day),max(day) from public.bot_call_findings
  where ((p_batch is not null and batch_id=p_batch) or (p_batch is null and day>=p_from and day<=p_to)) and detector='arg_value' group by agent,signature,snippet limit 1000
$$;
create or replace function public.bot_doctor_previous_batch(p_batch text) returns text language sql stable security definer set search_path = public, pg_temp as $$
  with me as (select max(agent_name) agent,min(started_at) started from public.raya_calls where batch_id=p_batch)
  select c.batch_id from public.raya_calls c join public.bot_call_scans s on s.call_id=c.call_id,me
  where c.agent_name=me.agent and c.batch_id is not null and c.batch_id<>p_batch group by c.batch_id,me.started
  having min(c.started_at)<me.started and count(*)>=30 order by min(c.started_at) desc limit 1
$$;
create or replace function public.bot_doctor_first_batch_after_fix(p_agent text,p_fixed_on date,p_signature text)
returns table(batch_id text,of int,calls int) language sql stable security definer set search_path = public, pg_temp as $$
  with first as (select c.batch_id,count(*)::int as scanned from public.raya_calls c join public.bot_call_scans s on s.call_id=c.call_id
    where c.agent_name=p_agent and c.day>=p_fixed_on and c.batch_id is not null group by c.batch_id order by min(c.started_at) limit 1)
  select f.batch_id,f.scanned,(select count(distinct x.call_id)::int from public.bot_call_findings x join public.raya_calls c on c.call_id=x.call_id and c.day>=p_fixed_on
    where x.batch_id=f.batch_id and x.agent=p_agent and x.signature=p_signature) from first f
$$;
create or replace function public.bot_doctor_daily_series(p_from date,p_to date)
returns table(agent text,day date,calls int,answered int,eng_of int,eng int,app_of int,app int,out_of int,outcomes jsonb,scans int,findings jsonb)
language sql stable security definer set search_path = public, pg_temp as $$
  with f as (select c.agent_name,c.day,count(*)::int calls,coalesce(sum(c.connected::int),0)::int answered,
    count(c.engaged) filter(where c.connected)::int eng_of,count(*) filter(where c.connected and c.engaged)::int eng,
    count(c.applied) filter(where c.connected)::int app_of,count(*) filter(where c.connected and c.applied)::int app,
    count(*) filter(where c.connected and case when c.end_stage='voicemail' or c.drop_reason='Voicemail' then 'voicemail'
      when c.drop_reason in ('Wrong number','Wrong person') or c.drop_reason like 'Not a student%' or c.drop_reason like 'Proxy answered%' then 'wrong_person'
      when c.drop_reason in ('Said not looking','Already employed','Not looking','Not interested','Requested to be placed on Do Not Call list') then 'not_interested'
      when c.drop_reason like 'Language barrier%' then 'other_language' when c.drop_reason in ('Asked to call later','Said busy') then 'callback'
      when c.end_stage in ('no_words','opening','short_talk','talk') then c.end_stage else 'unknown' end<>'unknown')::int out_of,
    count(*) filter(where c.connected and c.end_stage='no_words')::int no_words,count(*) filter(where c.connected and c.end_stage='opening')::int opening,
    count(*) filter(where c.connected and (c.end_stage='voicemail' or c.drop_reason='Voicemail'))::int voicemail,
    count(*) filter(where c.connected and (c.drop_reason in ('Wrong number','Wrong person') or c.drop_reason like 'Not a student%' or c.drop_reason like 'Proxy answered%'))::int wrong_person,
    count(*) filter(where c.connected and c.drop_reason like 'Language barrier%')::int other_language
    from public.raya_calls c where not c.is_test and c.direction is distinct from 'inbound' and c.day>=p_from and c.day<=p_to group by c.agent_name,c.day),
  s as (select c.agent_name,c.day,count(*)::int n from public.bot_call_scans sc join public.raya_calls c on c.call_id=sc.call_id
    where c.connected and not c.is_test and c.direction is distinct from 'inbound' and c.day>=p_from and c.day<=p_to group by c.agent_name,c.day),
  d as (select agent,day,signature,count(distinct call_id)::int n from public.bot_call_findings where detector<>'arg_value' and day>=p_from and day<=p_to group by agent,day,signature),
  g as (select agent,day,jsonb_object_agg(signature,n) findings from d group by agent,day)
  select f.agent_name,f.day,f.calls,f.answered,f.eng_of,f.eng,f.app_of,f.app,f.out_of,
    jsonb_build_object('no_words',f.no_words,'opening',f.opening,'voicemail',f.voicemail,'wrong_person',f.wrong_person,'other_language',f.other_language),coalesce(s.n,0),coalesce(g.findings,'{}'::jsonb)
  from f left join s on s.agent_name=f.agent_name and s.day=f.day left join g on g.agent=f.agent_name and g.day=f.day order by f.agent_name,f.day
$$;
create or replace function public.bot_doctor_outcomes(p_from date,p_to date)
returns table(agent text,answered int,known int,result_n int,result_of int,engaged_n int,engaged_of int,outcome text,n int,share numeric,examples text[])
language sql stable security definer set search_path = public, pg_temp as $$
  with a as (select c.*,case when c.end_stage='voicemail' or c.drop_reason='Voicemail' then 'voicemail'
    when c.drop_reason in ('Wrong number','Wrong person') or c.drop_reason like 'Not a student%' or c.drop_reason like 'Proxy answered%' then 'wrong_person'
    when c.drop_reason in ('Said not looking','Already employed','Not looking','Not interested','Requested to be placed on Do Not Call list') then 'not_interested'
    when c.drop_reason like 'Language barrier%' then 'other_language' when c.drop_reason in ('Asked to call later','Said busy') then 'callback'
    when c.end_stage in ('no_words','opening','short_talk','talk') then c.end_stage else 'unknown' end o
    from public.raya_calls c where c.connected and not c.is_test and c.direction is distinct from 'inbound' and c.day>=p_from and c.day<=p_to),
  t as (select agent_name,count(*)::int answered,count(*) filter(where o<>'unknown')::int known,count(*) filter(where applied)::int result_n,
    count(applied)::int result_of,count(*) filter(where engaged)::int engaged_n,count(engaged)::int engaged_of from a group by agent_name)
  select a.agent_name,t.answered,t.known,t.result_n,t.result_of,t.engaged_n,t.engaged_of,a.o,count(*)::int,round(count(*)::numeric/nullif(t.answered,0),6),
    (array_agg(a.call_id order by a.started_at desc nulls last,a.call_id desc))[1:3]
  from a join t on t.agent_name=a.agent_name group by a.agent_name,a.o,t.answered,t.known,t.result_n,t.result_of,t.engaged_n,t.engaged_of limit 1000
$$;
create or replace function public.bot_doctor_goals(p_today date) returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  with base as (select * from public.raya_calls c where not c.is_test and c.direction is distinct from 'inbound'),
  a as (select coalesce(sum(applied::int),0) n,count(applied) filter(where connected) of from base where day>=p_today-14 and day<p_today),
  s as (select count(*) filter(where end_stage='no_words') n,count(*) filter(where end_stage in ('no_words','opening','short_talk','talk')) of from base where connected and day>=p_today-30 and day<p_today),
  p as (select phone_key,count(distinct day) days,count(*) filter(where connected) answered from base where day>=p_today-30 and day<p_today and phone_key is not null group by phone_key),
  u as (select count(*) n,(select count(*) from base where day>=p_today-30 and day<p_today) of from base where day>=p_today-30 and day<p_today and phone_key in (select phone_key from p where days>=5 and answered=0)),
  d as (select count(*) n from (select day from base where day>=p_today-14 and day<p_today group by day having count(*)>=500) x)
  select jsonb_build_object('applications',jsonb_build_object('value',case when a.of>0 then a.n*100.0/a.of else 0 end,'good',a.of>0 and a.n*100.0/a.of>=6),
    'silence',jsonb_build_object('value',case when s.of>0 then s.n::numeric/s.of else 0 end,'good',s.of>0 and s.n::numeric/s.of<0.1),
    'unreachable',jsonb_build_object('value',case when u.of>0 then u.n::numeric/u.of else 0 end,'good',u.of>0 and u.n::numeric/u.of<0.05),
    'campaignDays',jsonb_build_object('value',d.n,'good',d.n>=12)) from a,s,u,d
$$;
create or replace function public.bot_doctor_campaigns(p_limit int)
returns table(batch_id text,name text,day date,agent text,finished boolean) language sql stable security definer set search_path = public, pg_temp as $$
  select c.batch_id,max(b.name),min(c.day),max(c.agent_name),max(b.status) in ('completed','finished','stopped') from public.raya_calls c
  left join public.raya_batches b on b.batch_id=c.batch_id where c.batch_id is not null and not c.is_test group by c.batch_id order by min(c.started_at) desc nulls last limit least(greatest(p_limit,1),60)
$$;
create or replace function public.bot_doctor_campaign_summary(p_batch text) returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  with x as (select * from public.raya_calls where batch_id=p_batch and not is_test), b as (select name from public.raya_batches where batch_id=p_batch)
  select jsonb_build_object('batchId',p_batch,'name',(select name from b),'day',min(x.day),'agent',max(x.agent_name),'people',count(distinct coalesce(x.phone_key,x.call_id)),
    'reached',count(distinct coalesce(x.phone_key,x.call_id)) filter(where x.connected),'stayed',count(distinct coalesce(x.phone_key,x.call_id)) filter(where x.connected and x.duration_s>=90),
    'recorded',count(*) filter(where x.connected and (x.engaged is not null or x.applied is not null)),
    'results',jsonb_build_array(jsonb_build_object('label','Engaged','n',count(*) filter(where x.connected and x.engaged)),jsonb_build_object('label','Applied','n',count(*) filter(where x.connected and x.applied)))) from x
$$;
create or replace function public.bot_doctor_step_rows(p_from date,p_to date,p_batch text)
returns table(call_id text,agent text,last_bot_hash text,last_bot_line text,tool_seq text,line_hashes text,tool_count int,max_tool_repeat int,max_bot_run int,last_turn int,turns int,bot_lines int,end_stage text,duration_s int,applied boolean,engaged boolean,started_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select x.call_id,x.agent,x.last_bot_hash,x.last_bot_line,x.tool_seq,x.line_hashes,x.tool_count,x.max_tool_repeat,x.max_bot_run,x.last_turn,x.turns,x.bot_lines,c.end_stage,c.duration_s,c.applied,c.engaged,c.started_at
  from public.bot_call_steps x join public.raya_calls c on c.call_id=x.call_id
  where ((p_batch is not null and x.batch_id=p_batch) or (p_batch is null and x.day>=p_from and x.day<=p_to)) order by c.started_at desc nulls last,x.call_id desc
$$;
create or replace function public.bot_doctor_prune(p_since date) returns void language sql security definer set search_path = public, pg_temp as $$
  delete from public.bot_call_findings where day<p_since; delete from public.bot_call_steps where day<p_since;
  delete from public.bot_call_scans s where not exists(select 1 from public.raya_calls c where c.call_id=s.call_id);
$$;
create or replace function public.bot_doctor_claim_alerts(p_day date,p_keys text[],p_expected jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare current jsonb; ok text;
begin
  select value into current from public.bot_doctor_state where key='doctor_alerts';
  if found then
    if current is distinct from p_expected then return false; end if;
    update public.bot_doctor_state set value=jsonb_build_object('day',p_day,'keys',p_keys),updated_at=now() where key='doctor_alerts' and value=p_expected;
  else
    insert into public.bot_doctor_state(key,value) values('doctor_alerts',jsonb_build_object('day',p_day,'keys',p_keys)) on conflict do nothing returning key into ok;
    return ok is not null;
  end if;
  return found;
end $$;
create or replace function public.bot_doctor_morning(p_day date) returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  with x as (select * from public.raya_calls where day=p_day and not is_test and direction is distinct from 'inbound'),
  o as (select agent_name,case when end_stage='voicemail' or drop_reason='Voicemail' then 'voicemail' when end_stage='no_words' then 'no_words' when end_stage='opening' then 'opening' end problem from x where connected),
  p as (select agent_name,problem,count(*) n from o where problem is not null group by agent_name,problem order by n desc limit 1)
  select jsonb_build_object('calls',(select count(*) from x),'reached',(select count(distinct phone_key) from x where connected),'engaged',(select count(distinct phone_key) from x where connected and engaged),
    'applied',(select coalesce(sum(applied::int),0) from x),'biggest',(select jsonb_build_object('agent',agent_name,'outcome',problem,'n',n) from p))
$$;
create or replace function public.dispatch_bot_doctor_hook() returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare secret text; url text;
begin
  secret := nullif(current_setting('app.settings.bot_doctor_secret',true),''); url := nullif(current_setting('app.settings.bot_doctor_url',true),'');
  if secret is null or url is null then return; end if;
  perform net.http_post(url,'{}','application/json',jsonb_build_object('x-cron-secret',secret),50000);
end $$;
grant select,insert,update,delete on public.bot_call_findings,public.bot_call_scans,public.bot_call_steps,public.bot_issue_status,public.bot_doctor_state,public.bot_doctor_cache to service_role;
revoke execute on function public.bot_doctor_bots() from anon,authenticated; grant execute on function public.bot_doctor_bots() to service_role;
revoke execute on function public.bot_doctor_scan_queue(int,date,int,text[]) from anon,authenticated; grant execute on function public.bot_doctor_scan_queue(int,date,int,text[]) to service_role;
revoke execute on function public.bot_doctor_save_scan(int,text[],jsonb,jsonb) from anon,authenticated; grant execute on function public.bot_doctor_save_scan(int,text[],jsonb,jsonb) to service_role;
revoke execute on function public.bot_doctor_version() from anon,authenticated; grant execute on function public.bot_doctor_version() to service_role;
revoke execute on function public.bot_doctor_scanned(date,date,text) from anon,authenticated; grant execute on function public.bot_doctor_scanned(date,date,text) to service_role;
revoke execute on function public.bot_doctor_rule_groups(date,date,text) from anon,authenticated; grant execute on function public.bot_doctor_rule_groups(date,date,text) to service_role;
revoke execute on function public.bot_doctor_rule_per_batch(date,date,text) from anon,authenticated; grant execute on function public.bot_doctor_rule_per_batch(date,date,text) to service_role;
revoke execute on function public.bot_doctor_batch_info(text[]) from anon,authenticated; grant execute on function public.bot_doctor_batch_info(text[]) to service_role;
revoke execute on function public.bot_doctor_campaigns_in_scope(date,date,text) from anon,authenticated; grant execute on function public.bot_doctor_campaigns_in_scope(date,date,text) to service_role;
revoke execute on function public.bot_doctor_first_seen(text[]) from anon,authenticated; grant execute on function public.bot_doctor_first_seen(text[]) to service_role;
revoke execute on function public.bot_doctor_arg_values(date,date,text) from anon,authenticated; grant execute on function public.bot_doctor_arg_values(date,date,text) to service_role;
revoke execute on function public.bot_doctor_previous_batch(text) from anon,authenticated; grant execute on function public.bot_doctor_previous_batch(text) to service_role;
revoke execute on function public.bot_doctor_first_batch_after_fix(text,date,text) from anon,authenticated; grant execute on function public.bot_doctor_first_batch_after_fix(text,date,text) to service_role;
revoke execute on function public.bot_doctor_daily_series(date,date) from anon,authenticated; grant execute on function public.bot_doctor_daily_series(date,date) to service_role;
revoke execute on function public.bot_doctor_outcomes(date,date) from anon,authenticated; grant execute on function public.bot_doctor_outcomes(date,date) to service_role;
revoke execute on function public.bot_doctor_goals(date) from anon,authenticated; grant execute on function public.bot_doctor_goals(date) to service_role;
revoke execute on function public.bot_doctor_campaigns(int) from anon,authenticated; grant execute on function public.bot_doctor_campaigns(int) to service_role;
revoke execute on function public.bot_doctor_campaign_summary(text) from anon,authenticated; grant execute on function public.bot_doctor_campaign_summary(text) to service_role;
revoke execute on function public.bot_doctor_step_rows(date,date,text) from anon,authenticated; grant execute on function public.bot_doctor_step_rows(date,date,text) to service_role;
revoke execute on function public.bot_doctor_prune(date) from anon,authenticated; grant execute on function public.bot_doctor_prune(date) to service_role;
revoke execute on function public.bot_doctor_claim_alerts(date,text[],jsonb) from anon,authenticated; grant execute on function public.bot_doctor_claim_alerts(date,text[],jsonb) to service_role;
revoke execute on function public.bot_doctor_morning(date) from anon,authenticated; grant execute on function public.bot_doctor_morning(date) to service_role;
revoke execute on function public.dispatch_bot_doctor_hook() from anon,authenticated; grant execute on function public.dispatch_bot_doctor_hook() to service_role;
