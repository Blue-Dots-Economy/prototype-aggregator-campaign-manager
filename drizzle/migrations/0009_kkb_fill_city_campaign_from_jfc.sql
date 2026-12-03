-- KKB region fix: dump pipeline leaves city_campaign/language NULL and puts the
-- region in data->>'jfc_campaign'. Fill city_campaign from it so the existing
-- region classifier (GZB/KA state filter) works, and keep it filled on re-ingest.

-- 1. One-time backfill of existing rows.
update public.call_rows
set city_campaign = data->>'jfc_campaign'
where program = 'kkb'
  and coalesce(city_campaign, '') = ''
  and (data->>'jfc_campaign') is not null;

-- 2. Self-healing trigger for future inserts/updates (every dump re-ingest).
create or replace function public.call_rows_fill_region()
returns trigger
language plpgsql
as $fn$
begin
  if new.program = 'kkb'
     and coalesce(new.city_campaign, '') = ''
     and new.data ? 'jfc_campaign' then
    new.city_campaign := new.data->>'jfc_campaign';
  end if;
  return new;
end
$fn$;

drop trigger if exists call_rows_fill_region_trg on public.call_rows;
create trigger call_rows_fill_region_trg
  before insert or update on public.call_rows
  for each row
  execute function public.call_rows_fill_region();