ALTER TABLE public.raya_calls
  ADD COLUMN detail_error text,
  ADD COLUMN detail_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN detail_attempted_at timestamptz;

CREATE INDEX raya_calls_detail_retry_idx
  ON public.raya_calls (detail_attempted_at, call_id)
  WHERE connected = true AND detail_attempts < 5;

CREATE FUNCTION public.get_raya_call_detail_retries(
  _older_than timestamptz,
  _limit integer DEFAULT 30
)
RETURNS SETOF public.raya_calls
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
  SELECT rc.*
  FROM public.raya_calls rc
  WHERE rc.connected = true
    AND rc.detail_attempts < 5
    AND (rc.detail_attempted_at IS NULL OR rc.detail_attempted_at < _older_than)
    AND NOT EXISTS (
      SELECT 1 FROM public.raya_call_details rcd WHERE rcd.call_id = rc.call_id
    )
  ORDER BY rc.detail_attempted_at ASC NULLS FIRST, rc.call_id
  LIMIT LEAST(30, GREATEST(0, COALESCE(_limit, 30)));
$$;
REVOKE ALL ON FUNCTION public.get_raya_call_detail_retries(timestamptz, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_raya_call_detail_retries(timestamptz, integer) TO service_role;

CREATE FUNCTION public.record_raya_call_detail_failure(
  _call_id text,
  _error text,
  _attempted_at timestamptz
)
RETURNS void
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
  UPDATE public.raya_calls
  SET detail_error = left(_error, 500),
    detail_attempts = detail_attempts + 1,
    detail_attempted_at = _attempted_at
  WHERE call_id = _call_id;
$$;
REVOKE ALL ON FUNCTION public.record_raya_call_detail_failure(text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_raya_call_detail_failure(text, text, timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.get_raya_sync_dashboard()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
  WITH agent_catalog AS (
    SELECT pa.agent_id, pa.name, pa.program
    FROM public.program_agents pa
    ORDER BY pa.created_at, pa.agent_id
    LIMIT 200
  ), call_counts AS (
    SELECT rc.agent_id, count(*)::integer AS stored_count
    FROM public.raya_calls rc
    GROUP BY rc.agent_id
  ), agent_rows AS (
    SELECT ac.agent_id, ac.name, ac.program, ra.last_call_at, ra.synced_at,
      ra.raya_total, ra.total_at, ra.resume_offset,
      COALESCE(cc.stored_count, 0) AS stored_count
    FROM agent_catalog ac
    LEFT JOIN public.raya_agents ra ON ra.agent_id = ac.agent_id
    LEFT JOIN call_counts cc ON cc.agent_id = ac.agent_id
  )
  SELECT jsonb_build_object(
    'lastSuccess', (SELECT max(r.started_at) FROM public.raya_sync_runs r WHERE r.status = 'ok'),
    'latestRun', (SELECT to_jsonb(x) FROM (
      SELECT id, trigger, started_at, finished_at, status, batches, calls, error
      FROM public.raya_sync_runs ORDER BY started_at DESC, id DESC LIMIT 1
    ) x),
    'runActive', EXISTS (SELECT 1 FROM public.raya_sync_runs WHERE status = 'running'),
    'callsTotal', (SELECT count(*)::integer FROM public.raya_calls),
    'calls24h', (SELECT count(*)::integer FROM public.raya_calls WHERE started_at >= now() - interval '24 hours'),
    'callsMissingDetails', (SELECT count(*)::integer FROM public.raya_calls rc
      WHERE rc.connected = true AND NOT EXISTS (
        SELECT 1 FROM public.raya_call_details rcd WHERE rcd.call_id = rc.call_id
      )),
    'batchesTotal', (SELECT count(*)::integer FROM public.raya_batches),
    'agentsTracked', (SELECT count(*)::integer FROM public.program_agents),
    'agents', COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.program, a.name, a.agent_id) FROM agent_rows a), '[]'::jsonb),
    'runs', COALESCE((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.started_at DESC, x.id DESC) FROM (
      SELECT id, trigger, started_at, finished_at, status, batches, calls, error
      FROM public.raya_sync_runs ORDER BY started_at DESC, id DESC LIMIT 20
    ) x), '[]'::jsonb),
    'sheets', COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.program) FROM (
      SELECT program, last_synced_at, row_count, status, last_error
      FROM public.program_sync_state ORDER BY program LIMIT 20
    ) s), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.get_raya_sync_dashboard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_raya_sync_dashboard() TO service_role;