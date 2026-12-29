-- Fix service_role detection in security triggers for PostgREST v12+ and sb_secret_ keys.
-- Previously, triggers only checked current_setting('request.jwt.claim.role', true), which is NULL
-- on modern Supabase/PostgREST when using the new request.jwt.claims JSON object or auth.role().
-- That caused backend service_role calls (e.g., HOD leave approval/rejection) to fail with:
--   "Access Denied: Unregistered, missing or inactive account."
--
-- Security posture is strictly preserved: all end-user calls still enforce active profile,
-- role authorization, non-self-approval, and transition rules.

CREATE OR REPLACE FUNCTION public.validate_staff_leave_application() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
    v_jwt_role TEXT;
    v_caller_role TEXT;
    v_caller_status TEXT;
    v_caller_id UUID;
BEGIN
    -- Check for trusted backend service role using both legacy and modern PostgREST JWT claims
    BEGIN
        v_jwt_role := COALESCE(
            NULLIF(current_setting('request.jwt.claim.role', true), ''),
            NULLIF((current_setting('request.jwt.claims', true)::jsonb ->> 'role'), ''),
            auth.role()
        );
    EXCEPTION WHEN OTHERS THEN
        v_jwt_role := auth.role();
    END;

    IF v_jwt_role = 'service_role' THEN
        RETURN NEW;
    END IF;

    IF auth.uid() IS NULL AND session_user IN ('postgres', 'supabase_admin') THEN
        RETURN NEW;
    END IF;

    -- Fail-closed caller authentication check
    v_caller_id := auth.uid();
    SELECT role, status INTO v_caller_role, v_caller_status
    FROM public.profiles
    WHERE id = v_caller_id;

    IF v_caller_role IS NULL OR v_caller_status IS DISTINCT FROM 'active' THEN
        RAISE EXCEPTION 'Access Denied: Unregistered, missing or inactive account.'
            USING ERRCODE = '42501';
    END IF;

    -- 1. Input Sanity Checks
    IF NEW.user_id IS NULL THEN
        RAISE EXCEPTION 'Validation Error: Leave application applicant user_id cannot be null.'
            USING ERRCODE = '23502';
    END IF;

    IF NEW.start_date IS NULL OR NEW.end_date IS NULL THEN
        RAISE EXCEPTION 'Validation Error: Leave start_date and end_date are mandatory and cannot be null.'
            USING ERRCODE = '23502';
    END IF;

    IF NEW.end_date < NEW.start_date THEN
        RAISE EXCEPTION 'Validation Error: Leave end_date (%) cannot precede start_date (%).', NEW.end_date, NEW.start_date
            USING ERRCODE = '23514';
    END IF;

    IF NEW.total_days IS NULL OR NEW.total_days <= 0 THEN
        RAISE EXCEPTION 'Validation Error: total_days must be a strictly positive integer (> 0). Attempted: %.', NEW.total_days
            USING ERRCODE = '23514';
    END IF;

    IF NEW.leave_type IS NULL OR LENGTH(TRIM(NEW.leave_type)) = 0 THEN
        RAISE EXCEPTION 'Validation Error: leave_type is mandatory and cannot be empty.'
            USING ERRCODE = '23502';
    END IF;

    -- 2. Authorization & Transition Checks
    IF TG_OP = 'INSERT' THEN
        IF NEW.status = 'Approved' AND v_caller_role NOT IN ('admin', 'principal', 'hr_manager') THEN
            RAISE EXCEPTION 'Security Violation: Role % cannot directly create approved leave applications. Must submit as Pending.', v_caller_role
                USING ERRCODE = '42501';
        END IF;

        IF v_caller_role NOT IN ('admin', 'principal', 'hr_manager') AND NEW.user_id <> v_caller_id THEN
            RAISE EXCEPTION 'Security Violation: Staff cannot submit leave applications on behalf of other employees.'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.status IS NULL THEN
            NEW.status := 'Pending';
        END IF;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NEW.status = 'Approved' AND (OLD.status IS NULL OR OLD.status <> 'Approved') THEN
            IF v_caller_id = NEW.user_id AND v_caller_role <> 'admin' THEN
                RAISE EXCEPTION 'Security Violation: Staff members cannot approve their own leave applications.'
                    USING ERRCODE = '42501';
            END IF;

            IF v_caller_role NOT IN ('admin', 'principal', 'hr_manager', 'hod') THEN
                RAISE EXCEPTION 'Security Violation: Role % is not authorized to approve leave applications.', v_caller_role
                    USING ERRCODE = '42501';
            END IF;
        END IF;

        IF v_caller_id = OLD.user_id AND v_caller_role NOT IN ('admin', 'principal', 'hr_manager', 'hod') THEN
            IF NEW.status IN ('Approved', 'Rejected') AND NEW.status IS DISTINCT FROM OLD.status THEN
                RAISE EXCEPTION 'Security Violation: Applicants cannot approve or reject their own applications.'
                    USING ERRCODE = '42501';
            END IF;

            IF OLD.status IN ('Approved', 'Rejected') AND (
                NEW.total_days IS DISTINCT FROM OLD.total_days OR
                NEW.start_date IS DISTINCT FROM OLD.start_date OR
                NEW.end_date IS DISTINCT FROM OLD.end_date OR
                NEW.leave_type IS DISTINCT FROM OLD.leave_type
            ) THEN
                RAISE EXCEPTION 'Security Violation: Processed leave applications cannot be modified. Contact HR or Administrator.'
                    USING ERRCODE = '42501';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;
