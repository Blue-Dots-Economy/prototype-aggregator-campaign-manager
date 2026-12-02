ALTER TABLE public.call_rows_np ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.call_rows_np FROM anon, authenticated;
GRANT ALL ON public.call_rows_np TO service_role;

DROP POLICY IF EXISTS "Public read sheet_connections" ON public.sheet_connections;
DROP POLICY IF EXISTS "Public write sheet_connections" ON public.sheet_connections;
REVOKE ALL ON public.sheet_connections FROM anon, authenticated;
GRANT ALL ON public.sheet_connections TO service_role;

DROP POLICY IF EXISTS "campaign_requests insert" ON public.campaign_requests;
DROP POLICY IF EXISTS "campaign_requests read" ON public.campaign_requests;
DROP POLICY IF EXISTS "campaign_requests update" ON public.campaign_requests;
REVOKE ALL ON public.campaign_requests FROM anon, authenticated;
GRANT ALL ON public.campaign_requests TO service_role;

DROP POLICY IF EXISTS "north_star_config read" ON public.north_star_config;
DROP POLICY IF EXISTS "north_star_config write" ON public.north_star_config;
REVOKE ALL ON public.north_star_config FROM anon, authenticated;
GRANT ALL ON public.north_star_config TO service_role;