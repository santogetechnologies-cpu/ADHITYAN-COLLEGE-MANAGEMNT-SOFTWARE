-- Restricted public read functions for institution name and published control_center config.
-- Preserves all existing RLS policies and prevents exposing drafts, private app_settings keys,
-- or sensitive institutional_settings columns to anonymous users.

CREATE OR REPLACE FUNCTION public.get_public_institution_name()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE(
    NULLIF(TRIM((SELECT institution_name FROM public.institutional_settings LIMIT 1)), ''),
    NULLIF(TRIM((SELECT value->'globalSettings'->>'institutionName' FROM public.app_settings WHERE key = 'control_center' LIMIT 1)), '')
  );
$$;

REVOKE ALL ON FUNCTION public.get_public_institution_name() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_institution_name() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_public_control_center_config()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT jsonb_build_object(
    'version', version,
    'value', value
  )
  FROM public.app_settings
  WHERE key = 'control_center'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_control_center_config() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_control_center_config() TO anon, authenticated;
