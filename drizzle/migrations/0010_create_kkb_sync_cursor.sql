create table if not exists public.kkb_sync_cursor (
  source text primary key,
  last_id text not null default '',
  done boolean not null default false,
  updated_at timestamptz not null default now()
);
GRANT ALL ON TABLE public.kkb_sync_cursor TO service_role;
REVOKE ALL ON TABLE public.kkb_sync_cursor FROM anon, authenticated;
ALTER TABLE public.kkb_sync_cursor ENABLE ROW LEVEL SECURITY;