CREATE INDEX IF NOT EXISTS raya_calls_batch_day_idx ON public.raya_calls (batch_id, day) WHERE batch_id IS NOT NULL;

CREATE FUNCTION public.campaign_batch_stats(p_batch_ids text[], p_program text DEFAULT NULL, p_from date DEFAULT NULL)
RETURNS TABLE (batch_id text, calls integer, connected integer, out_calls integer, out_connected integer,
  people integer, reached integer, first_day date, last_day date, last_call timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_catalog AS $$
  SELECT c.batch_id, count(*)::integer, count(*) FILTER (WHERE c.connected)::integer,
    count(*) FILTER (WHERE c.direction = 'outbound')::integer,
    count(*) FILTER (WHERE c.direction = 'outbound' AND c.connected)::integer,
    count(DISTINCT coalesce(c.phone_key, c.call_id))::integer,
    count(DISTINCT coalesce(c.phone_key, c.call_id)) FILTER (WHERE c.connected)::integer,
    min(c.day), max(c.day), max(c.started_at)
  FROM public.raya_calls c
  WHERE c.batch_id = ANY (p_batch_ids[1:100]) AND NOT c.is_test
    AND (p_program IS NULL OR c.program = p_program) AND (p_from IS NULL OR c.day >= p_from)
  GROUP BY c.batch_id;
$$;

CREATE FUNCTION public.campaign_batch_deep(p_batch_ids text[], p_program text DEFAULT NULL, p_from date DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_catalog AS $$
WITH c AS (
  SELECT * FROM public.raya_calls
  WHERE batch_id = ANY (p_batch_ids[1:20]) AND NOT is_test
    AND (p_program IS NULL OR program = p_program) AND (p_from IS NULL OR day >= p_from)
), n AS (
  SELECT coalesce(phone_key, call_id) pk, connected, engaged, applied,
    row_number() OVER (PARTITION BY coalesce(phone_key, call_id) ORDER BY started_at, call_id) rn
  FROM c
), p AS (
  SELECT pk, bool_or(connected) reached, count(*) attempts,
    min(rn) FILTER (WHERE connected) first_hit, bool_or(engaged) engaged, bool_or(applied) applied
  FROM n GROUP BY pk
)
SELECT jsonb_build_object(
  'contacts', (SELECT sum(total_contacts) FROM public.raya_batches WHERE batch_id = ANY (p_batch_ids[1:20])),
  'kpis', (SELECT jsonb_build_object(
    'calls', count(*), 'connected', count(*) FILTER (WHERE connected),
    'outCalls', count(*) FILTER (WHERE direction = 'outbound'),
    'outConnected', count(*) FILTER (WHERE direction = 'outbound' AND connected),
    'engagedReported', count(engaged), 'engaged', count(*) FILTER (WHERE engaged),
    'appliedReported', count(applied), 'applied', count(*) FILTER (WHERE applied),
    'avgTalkS', avg(duration_s) FILTER (WHERE connected)) FROM c),
  'people', (SELECT coalesce(jsonb_agg(x ORDER BY x.reached, x.k), '[]'::jsonb) FROM (
    SELECT reached, least(coalesce(first_hit, attempts), 4) k, count(*) people,
      count(engaged) engaged_reported, count(*) FILTER (WHERE engaged) engaged,
      count(applied) applied_reported, count(*) FILTER (WHERE applied) applied
    FROM p GROUP BY 1, 2) x),
  'hours', (SELECT coalesce(jsonb_agg(x ORDER BY x.hour), '[]'::jsonb) FROM (
    SELECT hour, count(*) calls, count(*) FILTER (WHERE connected) connected,
      avg(duration_s) FILTER (WHERE connected) avg_talk_s
    FROM c WHERE hour IS NOT NULL GROUP BY hour) x),
  'daily', (SELECT coalesce(jsonb_agg(x ORDER BY x.day), '[]'::jsonb) FROM (
    SELECT day, count(*) calls, count(*) FILTER (WHERE connected) connected
    FROM c GROUP BY day ORDER BY day DESC LIMIT 90) x),
  'drops', (SELECT coalesce(jsonb_agg(x ORDER BY x.calls DESC), '[]'::jsonb) FROM (
    SELECT CASE WHEN lower(btrim(replace(drop_reason, '_', ' '))) IN ('', 'na', 'n/a', 'none', 'null', 'not a drop', 'unknown')
        OR drop_reason IS NULL THEN 'no reason given'
        ELSE lower(btrim(replace(drop_reason, '_', ' '))) END label,
      count(*) calls, avg(duration_s) avg_talk_s, count(*) FILTER (WHERE engaged) engaged
    FROM c WHERE connected GROUP BY 1 ORDER BY count(*) DESC LIMIT 30) x),
  'stages', (SELECT coalesce(jsonb_agg(x), '[]'::jsonb) FROM (
    SELECT coalesce(end_stage, '') stage, count(*) calls FROM c WHERE connected GROUP BY 1) x),
  'talk', (SELECT coalesce(jsonb_agg(x ORDER BY x.b), '[]'::jsonb) FROM (
    SELECT CASE WHEN duration_s < 30 THEN 0 WHEN duration_s < 60 THEN 1 WHEN duration_s < 120 THEN 2
      WHEN duration_s < 300 THEN 3 ELSE 4 END b, count(*) calls
    FROM c WHERE connected AND duration_s IS NOT NULL GROUP BY 1) x)
);
$$;

CREATE FUNCTION public.campaign_batch_peers(p_batch_id text, p_program text DEFAULT NULL, p_from date DEFAULT NULL)
RETURNS TABLE (batch_id text, name text, first_day date, people integer, reached integer, answered integer,
  voicemail integer, no_words integer, opening integer, talk integer, staged integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_catalog AS $$
  WITH a AS (SELECT DISTINCT agent_id FROM public.raya_calls WHERE batch_id = p_batch_id AND NOT is_test),
  scoped AS (
    SELECT * FROM public.raya_calls
    WHERE agent_id IN (SELECT agent_id FROM a) AND batch_id IS NOT NULL AND batch_id <> '' AND NOT is_test
      AND (p_program IS NULL OR program = p_program) AND (p_from IS NULL OR day >= p_from)
  ), recent AS (
    SELECT s.batch_id FROM scoped s GROUP BY s.batch_id
    ORDER BY (s.batch_id = p_batch_id) DESC, min(s.started_at) DESC LIMIT 11
  )
  SELECT s.batch_id, min(b.name), min(s.day),
    count(DISTINCT coalesce(s.phone_key, s.call_id))::integer,
    count(DISTINCT coalesce(s.phone_key, s.call_id)) FILTER (WHERE s.connected)::integer,
    count(*) FILTER (WHERE s.connected)::integer,
    count(*) FILTER (WHERE s.end_stage = 'voicemail')::integer,
    count(*) FILTER (WHERE s.end_stage = 'no_words')::integer,
    count(*) FILTER (WHERE s.end_stage = 'opening')::integer,
    count(*) FILTER (WHERE s.end_stage = 'talk')::integer,
    count(*) FILTER (WHERE s.connected AND s.end_stage IS NOT NULL AND s.end_stage <> 'unknown')::integer
  FROM scoped s LEFT JOIN public.raya_batches b ON b.batch_id = s.batch_id
  WHERE s.batch_id IN (SELECT r.batch_id FROM recent r)
  GROUP BY s.batch_id ORDER BY min(s.day) DESC, s.batch_id DESC;
$$;

REVOKE ALL ON FUNCTION public.campaign_batch_stats(text[], text, date),
  public.campaign_batch_deep(text[], text, date),
  public.campaign_batch_peers(text, text, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.campaign_batch_stats(text[], text, date),
  public.campaign_batch_deep(text[], text, date),
  public.campaign_batch_peers(text, text, date) TO service_role;