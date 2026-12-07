-- Fix Teacher Marks Assignment Validation for Semester-Formatted Student Profiles
-- Handles cases where student.class_name is "Semester 1" and student.department is "B.Sc Cardiac Technology",
-- while timetables.class_name is "B.Sc Cardiac Technology - Year 1 (Semester 1)" or "B.Sc Cardiac Technology (Semester 1)".

CREATE OR REPLACE FUNCTION public.is_teacher_assigned_to_student_cohort(
    p_teacher_id uuid,
    p_class_name text,
    p_department text DEFAULT NULL,
    p_subject text DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_class text := LOWER(TRIM(COALESCE(p_class_name, '')));
    v_dept text := LOWER(TRIM(COALESCE(p_department, '')));
    v_subj text := LOWER(TRIM(COALESCE(p_subject, '')));
BEGIN
    IF p_teacher_id <> auth.uid() AND public.get_current_user_role() NOT IN ('admin', 'principal', 'hod', 'coe') THEN
        RETURN FALSE;
    END IF;

    IF p_teacher_id IS NULL OR v_class = '' THEN
        RETURN FALSE;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM public.timetables t
        WHERE t.teacher_id = p_teacher_id
          AND (
              LOWER(TRIM(t.class_name)) = v_class
              OR (
                  v_dept <> ''
                  AND LOWER(t.class_name) LIKE '%' || v_dept || '%'
                  AND LOWER(t.class_name) LIKE '%' || v_class || '%'
              )
              OR (
                  LOWER(t.class_name) LIKE '%' || v_class || '%'
                  AND (v_subj = '' OR LOWER(TRIM(t.subject)) = v_subj)
              )
          )
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_assigned_to_class(p_teacher_id uuid, p_class_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    RETURN public.is_teacher_assigned_to_student_cohort(p_teacher_id, p_class_name, NULL, NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.exam_save_marks(p_exam_id uuid, p_rows jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
DECLARE
    v_role TEXT := public.get_current_user_role(); v_uid UUID := auth.uid();
    v_exam public.exams%ROWTYPE; r JSONB; v_prof public.profiles%ROWTYPE; v_sched public.exam_schedules%ROWTYPE;
    v_errors JSONB := '[]'::jsonb; v_n INT := 0; v_pass_pct NUMERIC; v_marks NUMERIC; v_max NUMERIC; v_pass_marks NUMERIC;
    v_absent BOOLEAN; v_pass BOOLEAN; v_sid UUID; v_subject TEXT; v_published BOOLEAN; v_old NUMERIC; v_idx INT := 0;
    v_changed JSONB := '[]'::jsonb;
BEGIN
    IF v_uid IS NULL OR v_role NOT IN ('admin', 'principal', 'coe', 'teacher', 'hod') THEN
        RETURN jsonb_build_object('success', false, 'code', 'FORBIDDEN', 'error', 'You are not allowed to enter marks.');
    END IF;
    IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) = 0 OR jsonb_array_length(p_rows) > 1000 THEN
        RETURN jsonb_build_object('success', false, 'code', 'VALIDATION_ERROR', 'error', 'Send between 1 and 1000 rows.');
    END IF;
    SELECT * INTO v_exam FROM public.exams WHERE id = p_exam_id;
    IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'code', 'NOT_FOUND', 'error', 'Examination not found.'); END IF;
    SELECT COALESCE(passing_marks_percentage, 40) INTO v_pass_pct FROM public.institutional_settings LIMIT 1;
    v_pass_pct := COALESCE(v_pass_pct, 40);

    -- pass 1: validate everything, write nothing
    FOR r IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
        v_idx := v_idx + 1;
        BEGIN v_sid := (r->>'student_id')::uuid; EXCEPTION WHEN others THEN v_sid := NULL; END;
        v_subject := NULLIF(trim(r->>'subject'), '');
        IF v_sid IS NULL OR v_subject IS NULL THEN
            v_errors := v_errors || jsonb_build_object('row', v_idx, 'error', 'student_id and subject are required.'); CONTINUE;
        END IF;
        SELECT * INTO v_prof FROM public.profiles WHERE id = v_sid AND role = 'student' AND COALESCE(status, 'active') = 'active';
        IF NOT FOUND THEN
            v_errors := v_errors || jsonb_build_object('row', v_idx, 'error', 'Student not found or not active.'); CONTINUE;
        END IF;
        IF v_role IN ('teacher', 'hod') AND NOT public.is_teacher_assigned_to_student_cohort(v_uid, v_prof.class_name, v_prof.department, v_subject) THEN
            v_errors := v_errors || jsonb_build_object('row', v_idx, 'student', v_prof.name, 'error', format('You are not assigned to class %s.', v_prof.class_name)); CONTINUE;
        END IF;
        SELECT is_published INTO v_published FROM public.exam_results WHERE exam_id = p_exam_id AND student_id = v_sid AND subject = v_subject;
        IF COALESCE(v_published, FALSE) AND v_role IN ('teacher', 'hod') THEN
            v_errors := v_errors || jsonb_build_object('row', v_idx, 'student', v_prof.name, 'error', 'Published marks can only be corrected by the Controller of Examinations, principal or admin.'); CONTINUE;
        END IF;
        v_absent := COALESCE((r->>'absent')::boolean, FALSE);
        IF NOT v_absent THEN
            IF r->>'marks' IS NULL OR r->>'marks' !~ '^\d+(\.\d+)?$' THEN
                v_errors := v_errors || jsonb_build_object('row', v_idx, 'student', v_prof.name, 'error', 'Marks must be a number of 0 or more.'); CONTINUE;
            END IF;
            SELECT * INTO v_sched FROM public.exam_schedules WHERE exam_id = p_exam_id AND subject = v_subject AND (class_name = v_prof.class_name OR class_name IS NULL) ORDER BY class_name NULLS LAST LIMIT 1;
            v_max := COALESCE(NULLIF(r->>'max_marks','')::numeric, v_sched.max_marks, 100);
            IF v_max <= 0 OR (r->>'marks')::numeric > v_max THEN
                v_errors := v_errors || jsonb_build_object('row', v_idx, 'student', v_prof.name, 'error', format('Marks cannot exceed the maximum (%s).', v_max)); CONTINUE;
            END IF;
        END IF;
    END LOOP;
    IF jsonb_array_length(v_errors) > 0 THEN
        RETURN jsonb_build_object('success', false, 'code', 'VALIDATION_ERROR', 'error', 'No marks were saved. Fix the listed rows and save again.', 'errors', v_errors);
    END IF;

    -- pass 2: write everything (all or nothing)
    FOR r IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
        v_sid := (r->>'student_id')::uuid; v_subject := trim(r->>'subject');
        SELECT * INTO v_prof FROM public.profiles WHERE id = v_sid;
        v_absent := COALESCE((r->>'absent')::boolean, FALSE);
        SELECT * INTO v_sched FROM public.exam_schedules WHERE exam_id = p_exam_id AND subject = v_subject AND (class_name = v_prof.class_name OR class_name IS NULL) ORDER BY class_name NULLS LAST LIMIT 1;
        v_max := COALESCE(NULLIF(r->>'max_marks','')::numeric, v_sched.max_marks, 100);
        v_marks := CASE WHEN v_absent THEN 0 ELSE (r->>'marks')::numeric END;
        v_pass_marks := COALESCE(v_sched.passing_marks, ceil(v_max * v_pass_pct / 100.0));
        v_pass := NOT v_absent AND v_marks >= v_pass_marks;
        SELECT marks_obtained INTO v_old FROM public.exam_results WHERE exam_id = p_exam_id AND student_id = v_sid AND subject = v_subject;
        INSERT INTO public.exam_results AS er (exam_id, student_id, student_name, class_name, subject, subject_code, marks_obtained, max_marks, grade, result_status, remarks, is_published)
        VALUES (p_exam_id, v_sid, v_prof.name, COALESCE(v_prof.class_name, '—'), v_subject, v_sched.subject_code, v_marks, v_max,
                CASE WHEN v_absent THEN 'AB' ELSE public.exam_grade(v_marks / v_max * 100, v_pass) END,
                CASE WHEN v_absent THEN 'Absent' WHEN v_pass THEN 'Pass' ELSE 'Fail' END,
                CASE WHEN v_absent THEN 'Absent' WHEN v_pass THEN 'Passed' ELSE 'Failed' END, FALSE)
        ON CONFLICT (exam_id, student_id, subject) WHERE student_id IS NOT NULL DO UPDATE
        SET marks_obtained = EXCLUDED.marks_obtained, max_marks = EXCLUDED.max_marks, grade = EXCLUDED.grade,
            result_status = EXCLUDED.result_status, remarks = EXCLUDED.remarks, updated_at = NOW();
        IF v_old IS DISTINCT FROM v_marks THEN
            v_changed := v_changed || jsonb_build_object('student', v_prof.name, 'old', v_old, 'new', v_marks);
        END IF;
        v_n := v_n + 1;
    END LOOP;

    IF jsonb_array_length(v_changed) > 0 THEN
        INSERT INTO public.audit_logs (user_id, user_role, action, entity_type, entity_id, new_values)
        VALUES (v_uid, v_role, 'exam_marks_saved', 'exams', p_exam_id::text, jsonb_build_object('count', v_n, 'changes', v_changed));
    END IF;

    RETURN jsonb_build_object('success', true, 'saved', v_n);
END;
$_$;
