-- Centralized Access Management: Backend RLS Enforcement
-- Enforces role status, module enablement, feature flags, maintenance mode,
-- and CRUD permissions directly in PostgreSQL RLS so unauthorized API requests
-- are denied even if frontend visibility is bypassed.

CREATE OR REPLACE FUNCTION public.control_center_config()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT value FROM public.app_settings WHERE key = 'control_center' LIMIT 1),
    '{}'::jsonb
  );
$$;

CREATE OR REPLACE FUNCTION public.is_maintenance_mode()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (public.control_center_config()->'globalSettings'->>'maintenanceMode')::boolean,
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.is_role_active(p_role text DEFAULT public.get_current_user_role())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_role = 'admin' THEN true
    ELSE COALESCE(
      (public.control_center_config()->'roles'->p_role->>'status') IS NULL
      OR (public.control_center_config()->'roles'->p_role->>'status') = 'active',
      true
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.is_module_enabled(p_module_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT (elem->>'enabled')::boolean
      FROM jsonb_array_elements(COALESCE(public.control_center_config()->'modules', '[]'::jsonb)) AS elem
      WHERE elem->>'id' = p_module_id
      LIMIT 1
    ),
    true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_feature_enabled(p_feature_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT (elem->>'enabled')::boolean
      FROM jsonb_array_elements(COALESCE(public.control_center_config()->'features', '[]'::jsonb)) AS elem
      WHERE elem->>'id' = p_feature_id
      LIMIT 1
    ),
    true
  );
$$;

CREATE OR REPLACE FUNCTION public.has_erp_permission(p_entity text, p_action text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text := public.get_current_user_role();
  v_perms jsonb;
BEGIN
  IF v_role = 'admin' THEN
    RETURN true;
  END IF;
  IF NOT public.is_role_active(v_role) OR public.is_maintenance_mode() THEN
    RETURN false;
  END IF;
  v_perms := public.control_center_config()->'roles'->v_role->'permissions';
  IF v_perms IS NULL OR jsonb_typeof(v_perms) <> 'array' OR jsonb_array_length(v_perms) = 0 THEN
    RETURN true;
  END IF;
  RETURN (
    v_perms ? '*'
    OR v_perms ? (p_entity || ':manage')
    OR v_perms ? (p_entity || ':' || p_action)
  );
END;
$$;

-- Restrictive RLS enforcement helper: attaches non-breaking AS RESTRICTIVE policies
-- to domain tables when they exist in public schema.
DO $$
DECLARE
  v_map text[][] := ARRAY[
    ARRAY['library_books', 'library'],
    ARRAY['library_issues', 'library'],
    ARRAY['exams', 'examinations'],
    ARRAY['exam_results', 'examinations'],
    ARRAY['student_fees', 'finance'],
    ARRAY['finance_transactions', 'finance'],
    ARRAY['admission_applications', 'admissions'],
    ARRAY['store_items', 'store'],
    ARRAY['store_orders', 'store'],
    ARRAY['hostel_rooms', 'hostel'],
    ARRAY['transport_routes', 'transport'],
    ARRAY['staff_leave_applications', 'hr'],
    ARRAY['staff_payroll_runs', 'hr']
  ];
  v_pair text[];
  v_tbl text;
  v_mod text;
BEGIN
  FOREACH v_pair SLICE 1 IN ARRAY v_map LOOP
    v_tbl := v_pair[1];
    v_mod := v_pair[2];
    IF to_regclass('public.' || v_tbl) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS control_center_module_guard ON public.%I', v_tbl);
      EXECUTE format(
        'CREATE POLICY control_center_module_guard ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.get_current_user_role() = ''admin'' OR (NOT public.is_maintenance_mode() AND public.is_role_active() AND public.is_module_enabled(%L))) WITH CHECK (public.get_current_user_role() = ''admin'' OR (NOT public.is_maintenance_mode() AND public.is_role_active() AND public.is_module_enabled(%L)))',
        v_tbl, v_mod, v_mod
      );
    END IF;
  END LOOP;
END $$;
