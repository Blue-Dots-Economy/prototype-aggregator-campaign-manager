CREATE OR REPLACE FUNCTION public.dispatch_bot_doctor_hook() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s text := nullif(public.get_cron_secret('bot_doctor'), '');
BEGIN
  IF s IS NULL THEN RETURN; END IF;
  PERFORM net.http_post(
    url := 'https://bluedotsdashboard.lovable.app/api/public/hooks/bot-doctor',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', s),
    timeout_milliseconds := 50000
  );
END $$;
REVOKE ALL ON FUNCTION public.dispatch_bot_doctor_hook() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_bot_doctor_hook() TO service_role;