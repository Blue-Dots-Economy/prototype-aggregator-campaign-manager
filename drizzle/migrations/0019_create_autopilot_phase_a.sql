create table public.autopilot_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text
);
create table public.autopilot_plans (
  id bigserial primary key,
  city text not null check (city in ('gzb','hubli')),
  day date not null,
  status text not null default 'draft' check (status in ('draft','approving','approved','rejected','expired')),
  lines int not null default 0,
  warnings jsonb not null default '[]'::jsonb,
  built_at timestamptz,
  building_since timestamptz,
  completed_at timestamptz,
  approved_by text,
  approved_at timestamptz,
  removed_on_approve int,
  unique (city,day)
);
create table public.autopilot_plan_items (
  id bigserial primary key,
  plan_id bigint not null references public.autopilot_plans(id) on delete cascade,
  position int not null,
  agent_id text not null,
  audience text not null,
  people int not null,
  concurrency int not null,
  why jsonb not null,
  left_out jsonb not null,
  contacts jsonb not null,
  batch_id text
);
create index autopilot_plan_items_plan_idx on public.autopilot_plan_items(plan_id);
create table public.autopilot_contact_status (
  phone_key text primary key,
  status text not null,
  reason text not null,
  next_due date,
  program text,
  evenings int,
  answered_evenings int,
  last_day date,
  updated_at timestamptz not null default now()
);
create index autopilot_contact_status_status_idx on public.autopilot_contact_status(status);
create table public.autopilot_holdout (
  phone_key text not null,
  cycle_start date not null,
  plan_id bigint references public.autopilot_plans(id) on delete cascade,
  primary key (phone_key,cycle_start)
);
create table public.autopilot_do_not_call (
  phone_key text primary key,
  added_by text,
  added_at timestamptz not null default now()
);
create table public.autopilot_audit (
  id bigserial primary key,
  action text not null,
  actor text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index autopilot_audit_created_idx on public.autopilot_audit(created_at desc);

alter table public.autopilot_settings enable row level security;
alter table public.autopilot_plans enable row level security;
alter table public.autopilot_plan_items enable row level security;
alter table public.autopilot_contact_status enable row level security;
alter table public.autopilot_holdout enable row level security;
alter table public.autopilot_do_not_call enable row level security;
alter table public.autopilot_audit enable row level security;
revoke all on public.autopilot_settings,public.autopilot_plans,public.autopilot_plan_items,
  public.autopilot_contact_status,public.autopilot_holdout,public.autopilot_do_not_call,public.autopilot_audit
  from public,anon,authenticated;
grant select,insert,update,delete on public.autopilot_settings,public.autopilot_plans,public.autopilot_plan_items,
  public.autopilot_contact_status,public.autopilot_holdout,public.autopilot_do_not_call,public.autopilot_audit to service_role;
grant usage,select on public.autopilot_plans_id_seq,public.autopilot_plan_items_id_seq,public.autopilot_audit_id_seq to service_role;

create function public.autopilot_claim_plan(p_city text,p_day date)
returns table(id bigint,building_since timestamptz) language sql volatile security definer set search_path=public,pg_temp as $$
  insert into public.autopilot_plans(city,day,status,lines,warnings,building_since)
  values(p_city,p_day,'draft',0,'[]'::jsonb,now())
  on conflict(city,day) do update set building_since=now(),built_at=null,completed_at=null,lines=0,warnings='[]'::jsonb
  where public.autopilot_plans.status='draft'
    and (public.autopilot_plans.building_since is null or public.autopilot_plans.building_since<now()-interval '10 minutes')
  returning public.autopilot_plans.id,public.autopilot_plans.building_since
$$;
create function public.autopilot_release_plan(p_id bigint,p_claim timestamptz) returns void
language sql volatile security definer set search_path=public,pg_temp as $$
  update public.autopilot_plans set building_since=null where id=p_id and status='draft' and building_since=p_claim
$$;
create function public.autopilot_finish_plan(p_id bigint,p_claim timestamptz,p_lines int,p_warnings jsonb) returns boolean
language sql volatile security definer set search_path=public,pg_temp as $$
  update public.autopilot_plans set lines=p_lines,warnings=coalesce(p_warnings,'[]'::jsonb),built_at=now(),completed_at=now(),building_since=null
  where id=p_id and status='draft' and building_since=p_claim returning true
$$;
create function public.autopilot_replace_items(p_plan bigint,p_items jsonb,p_holdout jsonb) returns void
language plpgsql volatile security definer set search_path=public,pg_temp as $$
begin
  if not exists(select 1 from public.autopilot_plans where id=p_plan and status='draft') then raise exception 'Draft plan not found'; end if;
  delete from public.autopilot_holdout where plan_id=p_plan;
  delete from public.autopilot_plan_items where plan_id=p_plan;
  insert into public.autopilot_plan_items(plan_id,position,agent_id,audience,people,concurrency,why,left_out,contacts)
  select p_plan,x.position,x.agent_id,x.audience,x.people,x.concurrency,x.why,x.left_out,x.contacts
  from jsonb_to_recordset(coalesce(p_items,'[]'::jsonb)) as x(position int,agent_id text,audience text,people int,concurrency int,why jsonb,left_out jsonb,contacts jsonb);
  insert into public.autopilot_holdout(phone_key,cycle_start,plan_id)
  select x.phone_key,x.cycle_start,p_plan from jsonb_to_recordset(coalesce(p_holdout,'[]'::jsonb)) as x(phone_key text,cycle_start date)
  on conflict(phone_key,cycle_start) do update set plan_id=excluded.plan_id;
end $$;
create function public.autopilot_edit_item(p_item bigint,p_change jsonb,p_actor text) returns bigint
language plpgsql volatile security definer set search_path=public,pg_temp as $$
declare v_plan bigint;
begin
  select i.plan_id into v_plan from public.autopilot_plan_items i join public.autopilot_plans p on p.id=i.plan_id
  where i.id=p_item and p.status='draft' for update of i;
  if v_plan is null then raise exception 'Draft list not found'; end if;
  if coalesce((p_change->>'remove')::boolean,false) then
    delete from public.autopilot_plan_items where id=p_item;
  else
    update public.autopilot_plan_items set people=(p_change->>'people')::int,concurrency=(p_change->>'concurrency')::int,
      contacts=coalesce(p_change->'contacts',contacts) where id=p_item;
  end if;
  update public.autopilot_plans p set lines=coalesce((select sum(i.concurrency) from public.autopilot_plan_items i where i.plan_id=v_plan),0) where p.id=v_plan;
  insert into public.autopilot_audit(action,actor,detail) values('edit_item',p_actor,jsonb_build_object('itemId',p_item,'planId',v_plan,'people',p_change->'people','lines',p_change->'concurrency','removed',coalesce(p_change->'remove','false'::jsonb)));
  return v_plan;
end $$;
create function public.autopilot_reject_plan(p_plan bigint,p_actor text) returns boolean
language plpgsql volatile security definer set search_path=public,pg_temp as $$
declare v_ok boolean;
begin
  update public.autopilot_plans set status='rejected',building_since=null where id=p_plan and status='draft' returning true into v_ok;
  if coalesce(v_ok,false) then
    delete from public.autopilot_holdout where plan_id=p_plan;
    insert into public.autopilot_audit(action,actor,detail) values('reject_plan',p_actor,jsonb_build_object('planId',p_plan));
  end if;
  return coalesce(v_ok,false);
end $$;
create function public.autopilot_expire() returns int language plpgsql volatile security definer set search_path=public,pg_temp as $$
declare v_count int;
begin
  with expired as (
    update public.autopilot_plans set status='expired',building_since=null
    where status='draft' and now()>((day+time '20:00') at time zone 'Asia/Kolkata') returning id
  ), removed as (delete from public.autopilot_holdout where plan_id in(select id from expired) returning phone_key)
  select count(*) into v_count from expired;
  return v_count;
end $$;
create function public.autopilot_tonight(p_day date) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with summaries as (
    select p.id,p.city,p.day,p.status,p.lines,p.warnings,p.built_at,p.completed_at,
      count(i.id)::int lists,coalesce(sum(i.people),0)::int people
    from public.autopilot_plans p left join public.autopilot_plan_items i on i.plan_id=p.id
    where p.day=p_day group by p.id
  ), last_night as (
    select count(*)::int calls,count(*) filter(where connected)::int connected,count(distinct phone_key)::int people
    from public.raya_calls where day=p_day-1 and not is_test and direction is distinct from 'inbound'
  )
  select jsonb_build_object(
    'plans',coalesce((select jsonb_agg(to_jsonb(s) order by s.city) from summaries s),'[]'::jsonb),
    'manualBatches',coalesce((select jsonb_agg(jsonb_build_object('batchId',b.batch_id,'name',b.batch_name,'agent',b.agent_name,'program',b.program) order by b.created_at)
      from (select * from public.launched_batches where (created_at at time zone 'Asia/Kolkata')::date=p_day order by created_at desc limit 50) b),'[]'::jsonb),
    'lastNight',(select to_jsonb(l) from last_night l)
  )
$$;
create function public.dispatch_autopilot_hook(p_job text) returns bigint language plpgsql volatile security definer set search_path=public,pg_temp as $$
declare secret text; url text;
begin
  if p_job not in('build','refill','expire') then raise exception 'Unknown Autopilot job'; end if;
  secret:=nullif(current_setting('app.settings.autopilot_secret',true),'');
  url:=nullif(current_setting('app.settings.autopilot_url',true),'');
  if secret is null or url is null then return null; end if;
  return net.http_post(url:=url||'?job='||p_job,body:='{}'::jsonb,headers:=jsonb_build_object('Authorization','Bearer '||secret,'Content-Type','application/json'),timeout_milliseconds:=50000);
end $$;

revoke execute on function public.autopilot_claim_plan(text,date) from public,anon,authenticated;
revoke execute on function public.autopilot_release_plan(bigint,timestamptz) from public,anon,authenticated;
revoke execute on function public.autopilot_finish_plan(bigint,timestamptz,int,jsonb) from public,anon,authenticated;
revoke execute on function public.autopilot_replace_items(bigint,jsonb,jsonb) from public,anon,authenticated;
revoke execute on function public.autopilot_edit_item(bigint,jsonb,text) from public,anon,authenticated;
revoke execute on function public.autopilot_reject_plan(bigint,text) from public,anon,authenticated;
revoke execute on function public.autopilot_expire() from public,anon,authenticated;
revoke execute on function public.autopilot_tonight(date) from public,anon,authenticated;
revoke execute on function public.dispatch_autopilot_hook(text) from public,anon,authenticated;
grant execute on function public.autopilot_claim_plan(text,date) to service_role;
grant execute on function public.autopilot_release_plan(bigint,timestamptz) to service_role;
grant execute on function public.autopilot_finish_plan(bigint,timestamptz,int,jsonb) to service_role;
grant execute on function public.autopilot_replace_items(bigint,jsonb,jsonb) to service_role;
grant execute on function public.autopilot_edit_item(bigint,jsonb,text) to service_role;
grant execute on function public.autopilot_reject_plan(bigint,text) to service_role;
grant execute on function public.autopilot_expire() to service_role;
grant execute on function public.autopilot_tonight(date) to service_role;
grant execute on function public.dispatch_autopilot_hook(text) to service_role;
comment on column public.autopilot_plan_items.batch_id is 'RESERVED FOR PHASE B: Phase A never creates or starts a batch';
comment on column public.autopilot_plans.approved_by is 'RESERVED FOR PHASE B: approval is disabled in Phase A';
comment on column public.autopilot_plans.approved_at is 'RESERVED FOR PHASE B: approval is disabled in Phase A';
comment on column public.autopilot_plans.removed_on_approve is 'RESERVED FOR PHASE B: approval is disabled in Phase A';