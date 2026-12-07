-- Enforce Entrance Test Pass/Fail marks configured in app_settings ('admission_config')
-- inside admission_publish_merit and admission_schedule_tests.

CREATE OR REPLACE FUNCTION public.admission_publish_merit(
    p_course text,
    p_academic_year text,
    p_seats integer,
    p_weight_qualifying integer,
    p_quota text,
    p_actor uuid
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
    v_wq INTEGER := p_weight_qualifying;
    v_we INTEGER;
    v_seats INTEGER := p_seats;
    v_quota TEXT := NULLIF(trim(p_quota), '');
    v_excluded JSONB := '[]'::jsonb;
    v_rows JSONB;
    v_n INT;
    v_sel INT;
    v_year TEXT := NULLIF(trim(p_academic_year), '');
    v_cfg JSONB;
    v_max_marks NUMERIC := 100;
    v_pass_marks NUMERIC := 40;
    v_pass_ratio NUMERIC := 0.4;
BEGIN
    IF p_course IS NULL OR length(trim(p_course)) = 0 THEN
        RETURN jsonb_build_object('success', false, 'code', 'VALIDATION_ERROR', 'error', 'Course is required.');
    END IF;
    IF v_wq IS NULL OR v_wq < 0 OR v_wq > 100 THEN
        RETURN jsonb_build_object('success', false, 'code', 'VALIDATION_ERROR', 'error', 'The qualifying-marks weight must be between 0 and 100.');
    END IF;
    IF v_seats IS NULL AND v_quota IS NOT NULL AND v_year IS NOT NULL THEN
        SELECT seats INTO v_seats FROM public.admission_seats WHERE course_name = p_course AND academic_year = v_year AND quota_code = v_quota;
    END IF;
    IF v_seats IS NULL OR v_seats < 1 THEN
        RETURN jsonb_build_object('success', false, 'code', 'SEATS_REQUIRED', 'error', 'Enter the number of seats (or set them in the seat matrix for this course, year and quota).');
    END IF;
    v_we := 100 - v_wq;

    SELECT value INTO v_cfg FROM public.app_settings WHERE key = 'admission_config' LIMIT 1;
    IF v_cfg IS NOT NULL THEN
        v_max_marks := COALESCE(NULLIF(v_cfg->'general'->>'entranceTestMaxMarks', '')::numeric, 100);
        v_pass_marks := COALESCE(NULLIF(v_cfg->'general'->>'entranceTestPassMarks', '')::numeric, 40);
        IF v_max_marks <= 0 THEN v_max_marks := 100; END IF;
        IF v_pass_marks < 0 THEN v_pass_marks := 0; END IF;
    END IF;
    v_pass_ratio := v_pass_marks / v_max_marks;

    DROP TABLE IF EXISTS _cand;
    CREATE TEMP TABLE _cand ON COMMIT DROP AS
    SELECT a.id AS application_id,
           a.applicant_name,
           a.application_number,
           a.merit_category,
           a.submission_date,
           a.status,
           a.quota,
           COALESCE(a.academic_year, v_year, '—') AS academic_year,
           a.qualifying_marks AS q,
           t.score AS raw_entrance_score,
           t.max_score AS raw_entrance_max,
           t.status AS test_status,
           CASE WHEN t.id IS NOT NULL AND t.status = 'Completed' AND t.max_score > 0
                THEN round(t.score / t.max_score * 100, 2)
                ELSE NULL END AS e,
           CASE WHEN t.id IS NOT NULL AND t.status = 'Completed' AND t.max_score > 0
                THEN (t.score / t.max_score) >= v_pass_ratio
                ELSE FALSE END AS passed_entrance
      FROM public.admission_applications a
      LEFT JOIN public.admission_routes r ON r.code = a.admission_type
      LEFT JOIN LATERAL (
          SELECT et.id, et.score, et.max_score, et.status
            FROM public.admission_entrance_tests et
           WHERE et.application_id = a.id
           ORDER BY et.test_date DESC, et.updated_at DESC
           LIMIT 1
      ) t ON TRUE
     WHERE a.class_name = p_course
       AND (v_year IS NULL OR a.academic_year = v_year)
       AND (v_quota IS NULL OR a.quota = v_quota)
       AND a.status IN ('Under Review', 'Approved', 'Waitlisted', 'Offered')
       AND (r.code IS NULL OR r.requires_merit);

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'application_id', application_id,
             'name', applicant_name,
             'reason', CASE
                         WHEN q IS NOT NULL AND (q < 0 OR q > 100) THEN 'qualifying marks outside 0-100'
                         WHEN v_wq > 0 AND q IS NULL THEN 'no qualifying marks recorded'
                         WHEN test_status = 'Absent' THEN 'absent for entrance test'
                         WHEN e IS NULL THEN 'no completed entrance test'
                         WHEN NOT passed_entrance THEN format('failed entrance test (%s / %s, pass %s / %s)', raw_entrance_score, raw_entrance_max, v_pass_marks, v_max_marks)
                         ELSE 'not eligible'
                       END)), '[]'::jsonb)
      INTO v_excluded
      FROM _cand
     WHERE (q IS NOT NULL AND (q < 0 OR q > 100))
        OR (v_wq > 0 AND q IS NULL)
        OR e IS NULL
        OR NOT passed_entrance;

    DELETE FROM public.admission_merit_lists
     WHERE course_name = p_course
       AND application_id IS NOT NULL
       AND (v_year IS NULL OR academic_year = v_year)
       AND (v_quota IS NULL OR quota = v_quota);

    WITH ranked AS (
        SELECT c.*,
               round((COALESCE(c.q, 0) * v_wq + COALESCE(c.e, 0) * v_we) / 100.0, 2) AS score,
               row_number() OVER (
                   ORDER BY (COALESCE(c.q, 0) * v_wq + COALESCE(c.e, 0) * v_we) DESC,
                            c.e DESC,
                            c.submission_date ASC NULLS LAST,
                            c.application_number ASC
               ) AS rnk
          FROM _cand c
         WHERE NOT ((c.q IS NOT NULL AND (c.q < 0 OR c.q > 100)) OR (v_wq > 0 AND c.q IS NULL))
           AND c.e IS NOT NULL
           AND c.passed_entrance
    ), ins AS (
        INSERT INTO public.admission_merit_lists (application_id, student_name, course_name, merit_score, rank, category, status, academic_year, quota)
        SELECT application_id, applicant_name, p_course, score, rnk::int, COALESCE(merit_category, 'General'),
               CASE WHEN rnk <= v_seats THEN 'Selected' ELSE 'Waitlist' END, academic_year, quota
          FROM ranked
        RETURNING *
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'application_id', application_id,
             'name', student_name,
             'rank', rank,
             'score', merit_score,
             'status', status) ORDER BY rank), '[]'::jsonb),
           count(*),
           count(*) FILTER (WHERE status = 'Selected')
      INTO v_rows, v_n, v_sel
      FROM ins;

    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, new_values)
    VALUES (p_actor, 'admission_merit_published', 'admission_merit_lists', p_course,
            jsonb_build_object('seats', v_seats, 'quota', v_quota, 'weight_qualifying', v_wq, 'weight_entrance', v_we,
                               'pass_marks', v_pass_marks, 'max_marks', v_max_marks, 'ranked', v_n, 'selected', v_sel));

    RETURN jsonb_build_object('success', true, 'ranked', v_n, 'selected', v_sel, 'waitlisted', v_n - v_sel, 'seats', v_seats,
                              'excluded', v_excluded, 'rows', v_rows, 'weights', jsonb_build_object('qualifying', v_wq, 'entrance', v_we),
                              'cutoff', jsonb_build_object('pass_marks', v_pass_marks, 'max_marks', v_max_marks));
END;
$$;

CREATE OR REPLACE FUNCTION public.admission_schedule_tests(
    p_application_ids uuid[],
    p_test_date date,
    p_actor uuid
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
    a RECORD;
    v_t public.admission_entrance_tests%ROWTYPE;
    v_new INT := 0;
    v_moved INT := 0;
    v_skipped JSONB := '[]'::jsonb;
    v_cfg JSONB;
    v_max_marks NUMERIC := 100;
BEGIN
    IF p_test_date IS NULL THEN
        RETURN jsonb_build_object('success', false, 'code', 'VALIDATION_ERROR', 'error', 'A test date is required.');
    END IF;
    IF p_application_ids IS NULL OR cardinality(p_application_ids) = 0 THEN
        RETURN jsonb_build_object('success', false, 'code', 'VALIDATION_ERROR', 'error', 'Select at least one applicant.');
    END IF;

    SELECT value INTO v_cfg FROM public.app_settings WHERE key = 'admission_config' LIMIT 1;
    IF v_cfg IS NOT NULL THEN
        v_max_marks := COALESCE(NULLIF(v_cfg->'general'->>'entranceTestMaxMarks', '')::numeric, 100);
        IF v_max_marks <= 0 THEN v_max_marks := 100; END IF;
    END IF;

    FOR a IN SELECT * FROM public.admission_applications WHERE id = ANY (p_application_ids) ORDER BY application_number LOOP
        IF a.status IN ('Rejected', 'Cancelled', 'Enrolled') THEN
            v_skipped := v_skipped || jsonb_build_object('application_id', a.id, 'name', a.applicant_name, 'reason', format('application is %s', a.status));
            CONTINUE;
        END IF;
        SELECT * INTO v_t FROM public.admission_entrance_tests WHERE application_id = a.id FOR UPDATE;
        IF FOUND THEN
            IF v_t.status = 'Scheduled' THEN
                UPDATE public.admission_entrance_tests SET test_date = p_test_date, max_score = v_max_marks, updated_at = NOW() WHERE id = v_t.id;
                v_moved := v_moved + 1;
            ELSE
                v_skipped := v_skipped || jsonb_build_object('application_id', a.id, 'name', a.applicant_name, 'reason', format('test already %s', lower(v_t.status)));
            END IF;
        ELSE
            INSERT INTO public.admission_entrance_tests (application_id, applicant_name, roll_no, test_date, max_score, status)
            VALUES (a.id, a.applicant_name, a.application_number, p_test_date, v_max_marks, 'Scheduled');
            v_new := v_new + 1;
        END IF;
    END LOOP;

    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, new_values)
    VALUES (p_actor, 'admission_tests_scheduled', 'admission_entrance_tests', NULL,
            jsonb_build_object('date', p_test_date, 'max_marks', v_max_marks, 'scheduled', v_new, 'rescheduled', v_moved, 'skipped', jsonb_array_length(v_skipped)));
    RETURN jsonb_build_object('success', true, 'scheduled', v_new, 'rescheduled', v_moved, 'skipped', v_skipped);
END;
$$;
