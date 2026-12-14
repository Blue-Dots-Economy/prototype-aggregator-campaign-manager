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
    body := '{}'::jsonb, timeout_milliseconds := 50000);
EXCEPTION WHEN OTHERS THEN
  INSERT INTO public.raya_sync_runs (trigger, started_at, finished_at, status, error)
  VALUES ('cron', now(), now(), 'failed', left(SQLERRM, 500));
END $$;
REVOKE ALL ON FUNCTION public.dispatch_raya_sync_hook() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_raya_sync_hook() TO service_role;