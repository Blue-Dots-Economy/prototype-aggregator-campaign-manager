ALTER TABLE public.raya_calls
  ADD COLUMN callback_at timestamptz,
  ADD COLUMN callback_asked boolean;
CREATE INDEX raya_calls_callback_at_idx ON public.raya_calls (callback_at)
  WHERE callback_at IS NOT NULL;

ALTER TABLE public.raya_agents
  ADD COLUMN active boolean NOT NULL DEFAULT true;
UPDATE public.raya_agents
SET active = false
WHERE name IN (
  'KKB Placeholder- Hindi Signals API',
  'KKB Placeholder- Kannada Signals API',
  'TRRAIN Kannada'
);

CREATE FUNCTION public.raya_location_flags(p_out jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_catalog
AS $$
DECLARE
  result jsonb := '{}'::jsonb;
  raw text;
  value jsonb;
  key text;
  flag text;
  s text;
  got boolean;
BEGIN
  IF p_out IS NULL OR jsonb_typeof(p_out) <> 'object' THEN RETURN result; END IF;
  FOR raw, value IN SELECT e.key, e.value FROM jsonb_each(p_out) e LOOP
    key := regexp_replace(btrim(split_part(raw, '(', 1)), '[^a-zA-Z0-9_]+', '_', 'g');
    key := lower(key);
    flag := CASE
      WHEN key ~ '^pin_?code$' THEN 'loc_pin'
      WHEN key ~ '^(home_area|area|village)$' THEN 'loc_area'
      WHEN key ~ '^(nearest_)?landmark$' THEN 'loc_near'
      ELSE NULL END;
    IF flag IS NULL THEN CONTINUE; END IF;
    s := CASE WHEN jsonb_typeof(value) IN ('string', 'number')
      THEN btrim(CASE WHEN jsonb_typeof(value) = 'string' THEN value #>> '{}' ELSE value::text END)
      ELSE '' END;
    got := s !~* '^(NA|N/A|null|none|not available|unknown)$';
    IF flag = 'loc_pin' THEN
      got := got AND s ~ '^[1-9][0-9]{5}$';
    ELSE
      got := got AND s ~ '[^[:space:]]';
    END IF;
    result := result || jsonb_build_object(flag,
      CASE WHEN got OR result ->> flag = 'Yes' THEN 'Yes' ELSE 'No' END);
  END LOOP;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.raya_location_flags(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.raya_location_flags(jsonb) TO service_role;

CREATE FUNCTION public.raya_fields_of(p_out jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_catalog
AS $$
DECLARE
  result jsonb := '{}'::jsonb;
  raw text;
  value jsonb;
  key text;
  s text;
BEGIN
  IF p_out IS NULL OR jsonb_typeof(p_out) <> 'object' THEN RETURN NULL; END IF;
  FOR raw, value IN SELECT e.key, e.value FROM jsonb_each(p_out) e LOOP
    key := lower(regexp_replace(btrim(split_part(raw, '(', 1)), '[^a-zA-Z0-9_]+', '_', 'g'));
    IF key = '' OR char_length(key) > 40 OR key ~* 'name|phone|contact|company|summary|transcript|url|datetime|call_id|job_id|landmark|pin_code|home_area|village|^area$|address|evidence|questions|detail|reasoning|callback_requested|family|disabilit|sensitive|safety|favourite' THEN
      CONTINUE;
    END IF;
    s := CASE jsonb_typeof(value)
      WHEN 'string' THEN btrim(value #>> '{}')
      WHEN 'boolean' THEN CASE WHEN value::text = 'true' THEN 'Yes' ELSE 'No' END
      WHEN 'number' THEN value::text
      ELSE '' END;
    IF s = '' OR char_length(s) > 40 OR s ~* '^(NA|N/A|null)$' OR s ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN
      CONTINUE;
    END IF;
    result := result || jsonb_build_object(key, s);
  END LOOP;
  IF result = '{}'::jsonb THEN RETURN NULL; END IF;
  RETURN result || public.raya_location_flags(p_out);
END;
$$;
REVOKE ALL ON FUNCTION public.raya_fields_of(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.raya_fields_of(jsonb) TO service_role;

CREATE FUNCTION public.raya_end_stage(p_transcript jsonb, p_duration_s integer)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_catalog
AS $$
DECLARE
  parsed jsonb := p_transcript;
  turn jsonb;
  content text;
  cleaned text;
  word text;
  has_reply boolean := false;
  bot_turns integer := 0;
BEGIN
  IF parsed IS NULL OR jsonb_typeof(parsed) = 'null' THEN RETURN NULL; END IF;
  IF jsonb_typeof(parsed) = 'string' THEN
    BEGIN
      parsed := (parsed #>> '{}')::jsonb;
    EXCEPTION WHEN OTHERS THEN
      RETURN NULL;
    END;
  END IF;
  IF jsonb_typeof(parsed) <> 'array' THEN RETURN NULL; END IF;

  FOR turn IN SELECT e.value FROM jsonb_array_elements(parsed) e LOOP
    IF jsonb_typeof(turn) = 'object' AND turn ->> 'role' = 'user' THEN
      content := CASE
        WHEN turn -> 'content' IS NULL OR jsonb_typeof(turn -> 'content') = 'null' THEN ''
        WHEN jsonb_typeof(turn -> 'content') = 'string' THEN turn ->> 'content'
        ELSE (turn -> 'content')::text END;
      IF content ~* 'voicemai|forwarded|not available|can ?not be connected|trying to reach|record your|at the tone|switched off|out of (coverage|service)|वॉइसमेल|फॉरवर्डेड|रिकॉर्ड योर|नॉट अवेलेबल|नॉट बी कनेक्टेड|ट्राइंग टू रीच|स्विच्?ड? ऑफ|उपलब्ध नहीं|ಸ್ವಿಚ್ ಆಫ್|ಲಭ್ಯವಿಲ್ಲ' THEN
        RETURN 'voicemail';
      END IF;
    END IF;
  END LOOP;

  FOR turn IN SELECT e.value FROM jsonb_array_elements(parsed) e LOOP
    IF jsonb_typeof(turn) <> 'object' THEN CONTINUE; END IF;
    content := CASE
      WHEN turn -> 'content' IS NULL OR jsonb_typeof(turn -> 'content') = 'null' THEN ''
      WHEN jsonb_typeof(turn -> 'content') = 'string' THEN turn ->> 'content'
      ELSE (turn -> 'content')::text END;
    IF turn ->> 'role' = 'user' THEN
      cleaned := regexp_replace(lower(content), '\*[^*]*\*', ' ', 'g');
      cleaned := regexp_replace(cleaned, '[^[:alnum:][:space:]]', ' ', 'g');
      FOREACH word IN ARRAY regexp_split_to_array(cleaned, '[[:space:]]+') LOOP
        IF word <> '' AND word !~ '^(hello|helo|hallo|hi|हेलो|हैलो|हलो|हेल्लो|ಹಲೋ)$' THEN
          has_reply := true;
        END IF;
      END LOOP;
    ELSIF turn ->> 'role' = 'assistant' AND btrim(content) <> '' THEN
      bot_turns := bot_turns + 1;
    END IF;
  END LOOP;
  IF NOT has_reply THEN RETURN 'no_words'; END IF;
  IF bot_turns <= 2 THEN RETURN 'opening'; END IF;
  RETURN CASE WHEN COALESCE(p_duration_s, 0) < 60 THEN 'short_talk' ELSE 'talk' END;
END;
$$;
REVOKE ALL ON FUNCTION public.raya_end_stage(jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.raya_end_stage(jsonb, integer) TO service_role;

CREATE FUNCTION public.raya_desired_end_stage(
  p_connected boolean,
  p_transcript jsonb,
  p_duration_s integer,
  p_started_at timestamptz,
  p_current text,
  p_now timestamptz
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_catalog
AS $$
DECLARE
  derived text;
BEGIN
  IF NOT p_connected THEN RETURN NULL; END IF;
  derived := public.raya_end_stage(p_transcript, p_duration_s);
  IF derived IS NOT NULL THEN RETURN derived; END IF;
  IF p_current IN ('voicemail', 'no_words', 'opening', 'short_talk', 'talk', 'unknown') THEN
    RETURN p_current;
  END IF;
  IF p_started_at < p_now - interval '2 hours' THEN RETURN 'unknown'; END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.raya_desired_end_stage(boolean, jsonb, integer, timestamptz, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.raya_desired_end_stage(boolean, jsonb, integer, timestamptz, text, timestamptz) TO service_role;

CREATE FUNCTION public.mark_raya_unknown_end_stages(
  _started_before timestamptz,
  _limit integer DEFAULT 500
)
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  affected integer;
BEGIN
  WITH batch AS (
    SELECT c.call_id
    FROM public.raya_calls c
    LEFT JOIN public.raya_call_details d ON d.call_id = c.call_id
    WHERE c.connected = true
      AND c.started_at < _started_before
      AND (c.end_stage IS NULL OR c.end_stage NOT IN ('voicemail', 'no_words', 'opening', 'short_talk', 'talk', 'unknown'))
      AND public.raya_end_stage(d.transcript, c.duration_s) IS NULL
    ORDER BY c.started_at, c.call_id
    LIMIT LEAST(500, GREATEST(0, COALESCE(_limit, 500)))
    FOR UPDATE OF c
  )
  UPDATE public.raya_calls c
  SET end_stage = 'unknown'
  FROM batch
  WHERE c.call_id = batch.call_id;
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END;
$$;
REVOKE ALL ON FUNCTION public.mark_raya_unknown_end_stages(timestamptz, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_raya_unknown_end_stages(timestamptz, integer) TO service_role;

DO $$
DECLARE
  affected integer;
BEGIN
  LOOP
    WITH batch AS (
      SELECT c.call_id
      FROM public.raya_calls c
      LEFT JOIN public.raya_call_details d ON d.call_id = c.call_id
      WHERE c.fields IS DISTINCT FROM CASE WHEN d.call_id IS NOT NULL
          THEN COALESCE(public.raya_fields_of(d.outputs), '{}'::jsonb) ELSE c.fields END
        OR c.end_stage IS DISTINCT FROM public.raya_desired_end_stage(
          c.connected, d.transcript, c.duration_s, c.started_at, c.end_stage, now())
      ORDER BY c.call_id
      LIMIT 500
      FOR UPDATE OF c
    ), computed AS (
      SELECT c.call_id,
        CASE WHEN d.call_id IS NOT NULL THEN COALESCE(public.raya_fields_of(d.outputs), '{}'::jsonb)
          ELSE c.fields END AS fields,
        public.raya_desired_end_stage(c.connected, d.transcript, c.duration_s, c.started_at, c.end_stage, now()) AS end_stage
      FROM public.raya_calls c
      JOIN batch ON batch.call_id = c.call_id
      LEFT JOIN public.raya_call_details d ON d.call_id = c.call_id
    )
    UPDATE public.raya_calls c
    SET fields = computed.fields, end_stage = computed.end_stage
    FROM computed
    WHERE c.call_id = computed.call_id;
    GET DIAGNOSTICS affected = ROW_COUNT;
    EXIT WHEN affected = 0;
  END LOOP;
END;
$$;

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
      CASE WHEN ac.name IN (
        'KKB Placeholder- Hindi Signals API',
        'KKB Placeholder- Kannada Signals API',
        'TRRAIN Kannada'
      ) THEN false ELSE COALESCE(ra.active, true) END AS active,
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