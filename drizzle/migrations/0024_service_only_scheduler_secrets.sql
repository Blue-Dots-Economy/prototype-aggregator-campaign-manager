CREATE TABLE IF NOT EXISTS public.cron_hook_keys (
  job text PRIMARY KEY CHECK (job IN ('raya_sync','bot_doctor','autopilot','sync_snapshots')),
  key_value text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cron_hook_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cron_hook_keys FROM PUBLIC, anon, authenticated;
INSERT INTO public.cron_hook_keys (job, key_value)
SELECT j, encode(extensions.gen_random_bytes(32), 'hex')
FROM unnest(ARRAY['raya_sync','bot_doctor','autopilot','sync_snapshots']) AS j
ON CONFLICT (job) DO NOTHING;

CREATE OR REPLACE FUNCTION public.get_cron_secret(p_job text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT key_value FROM public.cron_hook_keys WHERE job = p_job
$$;
REVOKE ALL ON FUNCTION public.get_cron_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_cron_secret(text) TO service_role;

CREATE OR REPLACE FUNCTION public.dispatch_raya_sync_hook() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE s text := public.get_cron_secret('raya_sync');
BEGIN
  IF s IS NULL OR btrim(s) = '' THEN
    INSERT INTO public.raya_sync_runs (trigger, started_at, finished_at, status, error)
    VALUES ('cron', now(), now(), 'skipped', 'Scheduler key is missing.');
    RETURN;
  END IF;
  PERFORM net.http_post(
    url := 'https://bluedotsdashboard.lovable.app/api/public/hooks/raya-sync',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret', s),
    body := '{}'::jsonb, timeout_milliseconds := 5000);
EXCEPTION WHEN OTHERS THEN
  INSERT INTO public.raya_sync_runs (trigger, started_at, finished_at, status, error)
  VALUES ('cron', now(), now(), 'failed', left(SQLERRM, 500));
END $$;
REVOKE ALL ON FUNCTION public.dispatch_raya_sync_hook() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_raya_sync_hook() TO service_role;

CREATE OR REPLACE FUNCTION public.dispatch_bot_doctor_hook() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s text := nullif(public.get_cron_secret('bot_doctor'), '');
BEGIN
  IF s IS NULL THEN RETURN; END IF;
  PERFORM net.http_post('https://bluedotsdashboard.lovable.app/api/public/hooks/bot-doctor', '{}', 'application/json', jsonb_build_object('x-cron-secret', s), 50000);
END $$;
REVOKE ALL ON FUNCTION public.dispatch_bot_doctor_hook() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_bot_doctor_hook() TO service_role;

CREATE OR REPLACE FUNCTION public.dispatch_autopilot_hook(p_job text) RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s text := nullif(public.get_cron_secret('autopilot'), '');
BEGIN
  IF p_job NOT IN ('build','refill','expire') THEN RAISE EXCEPTION 'Unknown Autopilot job'; END IF;
  IF s IS NULL THEN RETURN NULL; END IF;
  RETURN net.http_post(url := 'https://bluedotsdashboard.lovable.app/api/public/cron/autopilot?job=' || p_job, body := '{}'::jsonb,
    headers := jsonb_build_object('Authorization', 'Bearer ' || s, 'Content-Type', 'application/json'), timeout_milliseconds := 50000);
END $$;
REVOKE ALL ON FUNCTION public.dispatch_autopilot_hook(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_autopilot_hook(text) TO service_role;

CREATE OR REPLACE FUNCTION public.dispatch_sync_snapshots_hook() RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s text := nullif(public.get_cron_secret('sync_snapshots'), '');
BEGIN
  IF s IS NULL THEN RETURN NULL; END IF;
  RETURN net.http_post(url := 'https://bluedotsdashboard.lovable.app/api/public/hooks/sync-snapshots', body := '{}'::jsonb,
    headers := jsonb_build_object('x-sync-secret', s, 'Content-Type', 'application/json'), timeout_milliseconds := 50000);
END $$;
REVOKE ALL ON FUNCTION public.dispatch_sync_snapshots_hook() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_sync_snapshots_hook() TO service_role;