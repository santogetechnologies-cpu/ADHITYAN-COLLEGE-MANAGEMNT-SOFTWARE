-- Fix 42P17 infinite recursion between class_attendance_sessions and student_attendance_records RLS policies
SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION public.user_has_attendance_record_in_session(p_session_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.student_attendance_records r
    WHERE r.session_id = p_session_id
      AND (
        r.student_id = p_user_id
        OR public.is_parent_of(r.student_id)
      )
  );
$$;

REVOKE ALL ON FUNCTION public.user_has_attendance_record_in_session(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.user_has_attendance_record_in_session(uuid, uuid) TO authenticated;

DROP POLICY IF EXISTS att_sessions_select ON public.class_attendance_sessions;
CREATE POLICY att_sessions_select ON public.class_attendance_sessions FOR SELECT TO authenticated
  USING (
    (public.get_current_user_role() = ANY (ARRAY['admin'::text, 'principal'::text, 'hod'::text, 'coe'::text]))
    OR (
      (public.get_current_user_role() = 'teacher'::text)
      AND (
        (teacher_id = auth.uid())
        OR public.is_teacher_assigned_to_class_and_subject(auth.uid(), class_name, subject_code)
      )
    )
    OR (
      (public.get_current_user_role() = 'student'::text)
      AND (
        (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.class_name = class_attendance_sessions.class_name))
        OR (EXISTS (SELECT 1 FROM public.students s WHERE s.user_id = auth.uid() AND s.class_name = class_attendance_sessions.class_name))
        OR public.user_has_attendance_record_in_session(class_attendance_sessions.id, auth.uid())
      )
    )
    OR (
      (public.get_current_user_role() = 'parent'::text)
      AND public.user_has_attendance_record_in_session(class_attendance_sessions.id, auth.uid())
    )
  );
