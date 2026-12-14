CREATE OR REPLACE FUNCTION public.raya_fields_of(p_out jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = public, pg_catalog AS $$
DECLARE result jsonb := '{}'::jsonb; raw text; value jsonb; key text; s text;
BEGIN
  IF p_out IS NULL OR jsonb_typeof(p_out) <> 'object' THEN RETURN NULL; END IF;
  FOR raw, value IN SELECT e.key, e.value FROM jsonb_each(p_out) e LOOP
    key := lower(regexp_replace(btrim(split_part(raw, '(', 1)), '[^a-zA-Z0-9_]+', '_', 'g'));
    IF key = '' OR char_length(key) > 40 OR key ~* 'name|phone|contact|company|summary|transcript|url|datetime|call_id|job_id|landmark|pin_code|pincode|pin|mobile|number|whatsapp|email|home_area|village|^area$|address|evidence|questions|detail|reasoning|callback_requested|family|disabilit|sensitive|safety|favourite' THEN CONTINUE; END IF;
    s := CASE jsonb_typeof(value) WHEN 'string' THEN btrim(value #>> '{}') WHEN 'boolean' THEN CASE WHEN value::text = 'true' THEN 'Yes' ELSE 'No' END WHEN 'number' THEN value::text ELSE '' END;
    IF s = '' OR char_length(s) > 40 OR s ~* '^(NA|N/A|null)$' OR s ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN CONTINUE; END IF;
    result := result || jsonb_build_object(key, s);
  END LOOP;
  IF result = '{}'::jsonb THEN RETURN NULL; END IF;
  RETURN result || public.raya_location_flags(p_out);
END; $$;
REVOKE ALL ON FUNCTION public.raya_fields_of(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.raya_fields_of(jsonb) TO service_role;
CREATE FUNCTION public.raya_callback_at(p_value jsonb) RETURNS timestamptz
LANGUAGE plpgsql STABLE SET search_path = public, pg_catalog SET datestyle = 'ISO, YMD' AS $$
DECLARE s text;
BEGIN
  IF jsonb_typeof(p_value) IS DISTINCT FROM 'string' THEN RETURN NULL; END IF;
  s := btrim(regexp_replace(btrim(p_value #>> '{}'), '[[:space:]]+IST$', '', 'i'));
  IF s !~* '^[0-9]{4}-[0-9]{2}-[0-9]{2}([ T][0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]{1,3})?)?)?(Z|[+-][0-9]{2}:?[0-9]{2})?$' THEN RETURN NULL; END IF;
  IF s ~* '(Z|[+-][0-9]{2}:?[0-9]{2})$' THEN RETURN s::timestamptz; END IF;
  RETURN s::timestamp AT TIME ZONE 'Asia/Kolkata';
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN RETURN NULL;
END; $$;
CREATE FUNCTION public.raya_callback_asked(p_value jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_catalog AS $$
  SELECT CASE
    WHEN lower(btrim(p_value #>> '{}')) IN ('false','0','no','n','no.','not requested','none') THEN false
    WHEN lower(btrim(p_value #>> '{}')) IN ('true','1','yes','y') THEN true
    WHEN public.raya_callback_at(p_value) IS NOT NULL THEN true
    ELSE NULL END;
$$;
REVOKE ALL ON FUNCTION public.raya_callback_at(jsonb), public.raya_callback_asked(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.raya_callback_at(jsonb), public.raya_callback_asked(jsonb) TO service_role;
DO $$ DECLARE affected integer; BEGIN LOOP
  WITH batch AS (
    SELECT c.call_id, COALESCE((SELECT jsonb_object_agg(e.key,e.value) FROM jsonb_each(c.fields) e WHERE e.key !~* 'name|phone|contact|company|summary|transcript|url|datetime|call_id|job_id|landmark|pin_code|pincode|pin|mobile|number|whatsapp|email|home_area|village|^area$|address|evidence|questions|detail|reasoning|callback_requested|family|disabilit|sensitive|safety|favourite'), '{}'::jsonb) AS fields
    FROM public.raya_calls c WHERE EXISTS (SELECT 1 FROM jsonb_object_keys(c.fields) k WHERE k ~* 'name|phone|contact|company|summary|transcript|url|datetime|call_id|job_id|landmark|pin_code|pincode|pin|mobile|number|whatsapp|email|home_area|village|^area$|address|evidence|questions|detail|reasoning|callback_requested|family|disabilit|sensitive|safety|favourite')
    ORDER BY c.call_id LIMIT 500 FOR UPDATE OF c
  ) UPDATE public.raya_calls c SET fields = b.fields FROM batch b WHERE c.call_id = b.call_id;
  GET DIAGNOSTICS affected = ROW_COUNT; EXIT WHEN affected = 0;
END LOOP; END $$;
DO $$ DECLARE affected integer; BEGIN LOOP
  WITH batch AS (
    SELECT c.call_id, public.raya_callback_at(d.outputs->'callback_requested') AS callback_at, public.raya_callback_asked(d.outputs->'callback_requested') AS callback_asked
    FROM public.raya_calls c JOIN public.raya_call_details d USING(call_id)
    WHERE c.callback_at IS DISTINCT FROM public.raya_callback_at(d.outputs->'callback_requested') OR c.callback_asked IS DISTINCT FROM public.raya_callback_asked(d.outputs->'callback_requested')
    ORDER BY c.call_id LIMIT 500 FOR UPDATE OF c
  ) UPDATE public.raya_calls c SET callback_at=b.callback_at, callback_asked=b.callback_asked FROM batch b WHERE c.call_id=b.call_id;
  GET DIAGNOSTICS affected = ROW_COUNT; EXIT WHEN affected = 0;
END LOOP; END $$;
LOCK TABLE public.raya_sync_runs IN SHARE ROW EXCLUSIVE MODE;
CREATE UNIQUE INDEX raya_sync_runs_one_running_idx ON public.raya_sync_runs(status) WHERE status = 'running';
DROP INDEX public.raya_sync_runs_one_non_backfill_running_idx;