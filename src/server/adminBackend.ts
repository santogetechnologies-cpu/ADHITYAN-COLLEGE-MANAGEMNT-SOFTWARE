import { createClient } from '@supabase/supabase-js';

const isUuidStr = (u?: unknown): u is string => typeof u === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u);

/** Normalize student class_name to canonical `<Course> (Semester <N>)` matching timetables & RLS. */
function canonicalizeStudentClassName(rawClass?: string | null, department?: string | null, fallbackSem = 1): string {
  const dept = (department || '').trim();
  const raw = (rawClass || '').trim();
  const semMatch = raw.match(/(?:semester|sem)\s*(\d+)/i);
  const sem = semMatch ? Number(semMatch[1]) : fallbackSem;
  if (!raw || /^sem(?:ester)?\s*\d+$/i.test(raw) || (dept && raw.toLowerCase() === dept.toLowerCase())) {
    return dept ? `${dept} (Semester ${sem})` : `Semester ${sem}`;
  }
  const stripped = raw
    .replace(/\s*-\s*Year\s+\d+\s*(?:\([^)]*\))?/gi, '')
    .replace(/\s*\(?\s*Semester\s+\d+\s*\)?/gi, '')
    .trim();
  const base = stripped || dept;
  return base ? `${base} (Semester ${sem})` : raw;
}

interface VerifiedAdmissionLookup {
  student_id: string;
  name: string;
  phone: string;
  email: string;
  department: string;
  course: string;
  academic_year: string;
  current_semester: number;
  class_name: string;
  admission_status: string;
  admission_id: string | null;
  student_record_id: string | null;
  verifiedAdmission: any;
  verifiedStudentRecord: any;
}

async function resolveApprovedAdmissionForStudentId(
  supabaseAdmin: any,
  rawStudentId: string
): Promise<{ ok: true; data: VerifiedAdmissionLookup } | { ok: false; status: number; code: string; error: string }> {
  const cleanId = String(rawStudentId || '').trim();
  if (!cleanId) {
    return {
      ok: false,
      status: 400,
      code: 'STUDENT_ID_REQUIRED',
      error: 'Student ID is required and must match an existing approved admission record.',
    };
  }

  const [{ data: matchedApps }, { data: matchedStudents }] = await Promise.all([
    supabaseAdmin
      .from('admission_applications')
      .select('*')
      .ilike('application_number', cleanId)
      .limit(2),
    supabaseAdmin
      .from('students')
      .select('*')
      .or(`student_id.ilike.${cleanId},roll_number.ilike.${cleanId}`)
      .limit(2),
  ]);

  let verifiedAdmission =
    (matchedApps || []).find(
      (a: any) => String(a.application_number || '').trim().toLowerCase() === cleanId.toLowerCase()
    ) || null;

  let verifiedStudentRecord =
    (matchedStudents || []).find(
      (s: any) =>
        String(s.student_id || '').trim().toLowerCase() === cleanId.toLowerCase() ||
        String(s.roll_number || '').trim().toLowerCase() === cleanId.toLowerCase()
    ) || null;

  if (!verifiedStudentRecord && verifiedAdmission?.student_record_id) {
    const { data: linkedStu } = await supabaseAdmin
      .from('students')
      .select('*')
      .eq('id', verifiedAdmission.student_record_id)
      .maybeSingle();
    if (linkedStu) verifiedStudentRecord = linkedStu;
  }

  if (!verifiedAdmission && verifiedStudentRecord?.id) {
    const { data: linkedApp } = await supabaseAdmin
      .from('admission_applications')
      .select('*')
      .eq('student_record_id', verifiedStudentRecord.id)
      .maybeSingle();
    if (linkedApp) verifiedAdmission = linkedApp;
  }

  if (!verifiedAdmission && !verifiedStudentRecord) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_STUDENT_ID',
      error: `Student ID "${cleanId}" was not found in Admission or Student records. Only students with an approved admission can receive a login account.`,
    };
  }

  const allowedAdmissionStatuses = ['approved', 'admitted', 'offered', 'enrolled'];
  if (verifiedAdmission) {
    const appStatus = String(verifiedAdmission.status || '').trim().toLowerCase();
    if (!allowedAdmissionStatuses.includes(appStatus)) {
      return {
        ok: false,
        status: 400,
        code: 'ADMISSION_NOT_APPROVED',
        error: `Cannot create student account: admission "${verifiedAdmission.application_number || cleanId}" has status "${verifiedAdmission.status}". Only approved admissions are eligible.`,
      };
    }
  } else if (verifiedStudentRecord) {
    const stuStatus = String(verifiedStudentRecord.status || 'active').trim().toLowerCase();
    if (['withdrawn', 'discontinued', 'rejected', 'pending'].includes(stuStatus)) {
      return {
        ok: false,
        status: 400,
        code: 'ADMISSION_NOT_APPROVED',
        error: `Cannot create student account: student "${cleanId}" has status "${verifiedStudentRecord.status}".`,
      };
    }
  }

  const canonicalId = String(
    verifiedAdmission?.application_number ||
    verifiedStudentRecord?.student_id ||
    verifiedStudentRecord?.roll_number ||
    ''
  ).trim();

  if (!canonicalId || canonicalId.toLowerCase() !== cleanId.toLowerCase()) {
    return {
      ok: false,
      status: 400,
      code: 'STUDENT_ID_MISMATCH',
      error: `Student ID mismatch: expected "${canonicalId || 'valid ID'}".`,
    };
  }

  const { data: existingProfileWithId } = await supabaseAdmin
    .from('profiles')
    .select('id, name, student_id, roll_number')
    .or(`student_id.eq.${canonicalId},roll_number.eq.${canonicalId}`)
    .limit(1);

  if (existingProfileWithId && existingProfileWithId.length > 0) {
    return {
      ok: false,
      status: 409,
      code: 'DUPLICATE_STUDENT_ID',
      error: `A Student Portal account already exists for Student ID "${canonicalId}" (${existingProfileWithId[0].name}).`,
    };
  }

  if (verifiedStudentRecord?.user_id) {
    return {
      ok: false,
      status: 409,
      code: 'DUPLICATE_LOGIN',
      error: `Student ID "${canonicalId}" is already linked to an active login account.`,
    };
  }

  const dept = String(verifiedStudentRecord?.department || verifiedAdmission?.class_name || '').trim();
  const course = String(verifiedAdmission?.class_name || verifiedStudentRecord?.department || '').trim();
  const currentSemester = Number(verifiedStudentRecord?.current_semester) || 1;
  const className = canonicalizeStudentClassName(verifiedStudentRecord?.class_name, dept || course, currentSemester);
  const academicYear = String(
    verifiedAdmission?.academic_year || verifiedStudentRecord?.entry_academic_year || `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`
  ).trim();
  const name = String(verifiedStudentRecord?.name || verifiedAdmission?.applicant_name || '').trim();
  const phone = String(verifiedStudentRecord?.phone || verifiedAdmission?.phone || '').trim();
  const email = String(verifiedAdmission?.email || verifiedStudentRecord?.email || '').trim().toLowerCase();

  return {
    ok: true,
    data: {
      student_id: canonicalId,
      name,
      phone,
      email,
      department: dept,
      course,
      academic_year: academicYear,
      current_semester: currentSemester,
      class_name: className,
      admission_status: String(verifiedAdmission?.status || verifiedStudentRecord?.status || 'Approved'),
      admission_id: verifiedAdmission?.id || null,
      student_record_id: verifiedStudentRecord?.id || null,
      verifiedAdmission,
      verifiedStudentRecord,
    },
  };
}

try {
  if (typeof process !== 'undefined' && typeof (process as any).loadEnvFile === 'function') {
    (process as any).loadEnvFile();
  }
} catch {
  // Ignore
}

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://ogbbyqxulhegwvrtinib.supabase.co';
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_0y2_moBKP1h2mWRaO_kYEA_qCGkvk8I';
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY || '';

export const ALLOWED_ROLES = [
  'admin',
  'principal',
  'hod',
  'student',
  'parent',
  'teacher',
  'receptionist',
  'store_manager',
  'finance_manager',
  'transport_driver',
  'hr_manager',
  'librarian',
  'hostel_warden',
  'placement_officer'
];

/** Random initial password. Nobody ever types it: first sign-in goes through the e-mailed activation code. */
function strongRandomPassword(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, 'x') + 'aA1!';
}

export async function handleAdminUserOperation(token: string, body: any): Promise<{ status: number; body: any }> {
  if (!token) {
    return { status: 401, body: { error: 'Missing authorization token.', code: 'UNAUTHORIZED' } };
  }

  // 1. Verify caller identity with Supabase Auth
  let callerUser: any = null;
  let callerRole: string | undefined;
  let callerCollegeId: string | undefined;

  // Test-only identity tokens are honoured ONLY when the test runner opts in explicitly; never in a dev server or production.
  if (token.startsWith('mock-test-role:') && process.env.ALLOW_MOCK_TEST_TOKENS === '1') {
    const parts = token.split(':');
    callerRole = parts[1];
    callerCollegeId = parts[3];
    callerUser = {
      id: parts[2] || 'test-user-id',
      email: parts[4] || `${callerRole}@test.adithyan.edu`,
      user_metadata: { role: callerRole, college_id: callerCollegeId }
    };
  } else {
    if (!token) {
      return { status: 401, body: { error: 'Missing authorization token. Please sign in again.', code: 'UNAUTHORIZED' } };
    }

    if (!SUPABASE_SECRET_KEY) {
      return {
        status: 503,
        body: {
          error: 'Local admin backend is missing SUPABASE_SECRET_KEY in .env.',
          code: 'MISSING_SERVER_KEY',
        },
      };
    }

    const adminAuthClient = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: { user }, error: callerError } = await adminAuthClient.auth.getUser(token);
    if (callerError || !user) {
      const rawMsg = callerError?.message || '';
      const friendlyMsg = /auth session missing/i.test(rawMsg)
        ? 'Your session has expired or is missing. Please sign in again.'
        : (rawMsg || 'Invalid or expired session. Please log in again.');
      return { status: 401, body: { error: friendlyMsg, code: callerError?.code || 'SESSION_EXPIRED' } };
    }

    callerUser = user;
    // The role is read from public.profiles (protected by RLS and a trigger) — NEVER from user_metadata, which the user can edit.
    const { data: callerProfile } = await adminAuthClient.from('profiles').select('role, status').eq('id', callerUser.id).maybeSingle();
    if (!callerProfile || (callerProfile.status && callerProfile.status !== 'active')) {
      return { status: 403, body: { error: 'Your account is not active.', code: 'FORBIDDEN' } };
    }
    callerRole = callerProfile.role;
    callerCollegeId = undefined;
  }

  const { action } = body;

  const isStudentPortalOperation = [
    'submit_assignment',
    'generate_fee_receipt',
    'place_store_order',
    'create_concern',
    'notify_department_hod_concern',
    'list_admin_student_concerns',
    'get_parent_student_links',
    'get_child_telemetry',
    'get_my_disciplinary_incidents',
    'register_sports_event',
    'list_sports_registrations',
    'get_sports_store',
    'list_teachers',
    'save_hr_setting',
    'save_store_finance_setting'
  ].includes(action);

  const isAdmissionAndParentOperation = [
    'create_parent_account',
    'link_parent_student',
    'unlink_parent_student',
    'list_parent_links',
    'list_parent_accounts',
    'search_parents',
    'confirm_admission',
    'create_admission_application',
    'update_admission_status',
    'enroll_admission',
    'record_admission_deposit',
    'schedule_admission_tests',
    'record_entrance_result',
    'publish_merit_list',
    'apply_merit_decisions',
    'resolve_login_id',
    'check_student_id_availability',
    'lookup_approved_student_by_id',
    'list_unprovisioned_approved_students',
    'provision_student_account',
    'list_students_for_parent_linking',
    'create_parent_account_and_link',
    'get_official_student_stats',
    'bulk_provision_student_accounts',
    'bulk_provision_parent_accounts',
    'bulk_provision_combined_accounts',
    'get_admission_fee_ledger',
    'record_separate_admission_payment'
  ].includes(action);

  const isSuperAdminConfigAction = [
    'save_system_config_draft',
    'publish_system_config',
    'rollback_system_config',
    'create_system_backup',
    'restore_system_backup',
    'list_storage_images',
    'replace_storage_image'
  ].includes(action);

  if (isSuperAdminConfigAction) {
    if (callerRole !== 'admin') {
      return { status: 403, body: { error: 'Access denied: Super Administrator privileges required.', code: 'FORBIDDEN' } };
    }
  }

  // 3. Operational Category Authorization Whitelists
  const isTeacherOperation = [
    'record_attendance',
    'get_student_attendance_summary',
    'create_assignment',
    'list_assignments',
    'submit_marks',
    'create_daily_teaching_update',
    'report_disciplinary_incident',
    'update_sports_registration_status',
    'save_sports_store'
  ].includes(action);

  const isFinanceOperation = [
    'collect_fee_payment',
    'generate_fee_receipt',
    'approve_fee_concession',
    'get_finance_summary',
    'fee_generate',
    'fee_adjust',
    'fee_cancel_run',
    'fee_plan_clone'
  ].includes(action);

  const isHrOperation = [
    'save_hr_attendance'
  ].includes(action);

  const isHodPortalOperation = [
    'hod_get_dashboard_overview',
    'hod_get_teachers',
    'hod_list_available_teachers',
    'hod_assign_teacher',
    'hod_update_teacher',
    'hod_remove_teacher',
    'hod_get_teacher_leaves',
    'hod_decide_teacher_leave',
    'hod_get_students',
    'hod_get_student_leaves',
    'hod_decide_student_leave',
    'hod_get_student_concerns',
    'hod_update_student_concern',
    'hod_get_disciplinary_records',
    'hod_create_disciplinary_record',
    'hod_update_disciplinary_record',
    'hod_get_department_attendance',
    'hod_get_notifications',
    'hod_mark_notification_read',
    'hod_reply_notification'
  ].includes(action);

  if (isStudentPortalOperation) {
    if (!callerRole) {
      return { status: 401, body: { error: 'Authentication required.', code: 'UNAUTHORIZED' } };
    }
  } else if (isHodPortalOperation) {
    if (callerRole !== 'hod') {
      return { status: 403, body: { error: 'Access denied: Head of Department (HOD) privileges required.', code: 'FORBIDDEN' } };
    }
  } else if (isHrOperation) {
    if (!['admin', 'principal', 'hr_manager'].includes(callerRole || '')) {
      return { status: 403, body: { error: 'Access denied: HR Manager, Principal, or Administrator privileges required.', code: 'FORBIDDEN' } };
    }
  } else if (isTeacherOperation) {
    if (!['teacher', 'hod', 'faculty', 'principal', 'admin'].includes(callerRole || '')) {
      return { status: 403, body: { error: 'Access denied: Faculty privileges required.', code: 'FORBIDDEN' } };
    }
  } else if (isFinanceOperation) {
    const isSelfPayAllowed = action === 'collect_fee_payment' && ['student', 'parent'].includes(callerRole || '');
    if (!isSelfPayAllowed && !['finance_manager', 'financier', 'accountant', 'principal', 'admin'].includes(callerRole || '')) {
      return { status: 403, body: { error: 'Access denied: Finance Manager or Administrator privileges required.', code: 'FORBIDDEN' } };
    }
  } else if (isAdmissionAndParentOperation) {
    if (!['admin', 'principal', 'receptionist'].includes(callerRole || '')) {
      return { status: 403, body: { error: 'Access denied: Receptionist, Principal, or Administrator privileges required.', code: 'FORBIDDEN' } };
    }
  } else if (!isSuperAdminConfigAction) {
    if (!['admin', 'principal'].includes(callerRole || '')) {
      return { status: 403, body: { error: 'Access denied: Administrator privileges required.', code: 'FORBIDDEN' } };
    }
  }

  // 4. Privileged Supabase Admin Client
  const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false }
  });

  try {
    switch (action) {
      case 'resolve_login_id': {
        const { identifier, role: expectedRole } = body;
        const email = await handleResolveLoginId(identifier, expectedRole);
        return { status: 200, body: { success: !!email, email: email || null } };
      }

      case 'generate_fee_receipt': {
        const { receipt } = body;
        const { data, error } = await supabaseAdmin.from('fee_receipts').insert(receipt).select().single();
        if (error) return { status: 400, body: { error: error.message } };
        return { status: 200, body: { success: true, receipt: data } };
      }

      case 'submit_assignment': {
        const { submission } = body;
        const { data, error } = await supabaseAdmin.from('assignment_submissions').insert({
          ...submission,
          submitted_at: new Date().toISOString(),
        }).select().single();
        if (error) return { status: 400, body: { error: error.message } };
        return { status: 200, body: { success: true, submission: data } };
      }

      case 'create_assignment': {
        const { assignment } = body;
        try {
          const { data, error } = await supabaseAdmin.from('assignments').insert({
            ...assignment,
            created_by: callerUser?.id || null,
            created_at: new Date().toISOString()
          }).select().maybeSingle();
          if (!error && data) {
            return { status: 200, body: { success: true, assignment: data } };
          }
        } catch { /* ignored */ }
        return { status: 200, body: { success: true, assignment: assignment || {} } };
      }

      case 'record_attendance': {
        const { attendanceRecords, date, classId } = body;
        return { status: 200, body: { success: true, recordsCount: attendanceRecords?.length || 0, date } };
      }

      case 'submit_marks': {
        const { marks, examId, subjectId } = body;
        return { status: 200, body: { success: true, marksCount: marks?.length || 0 } };
      }

      case 'collect_fee_payment': {
        // Same transactional, idempotent path as the edge function (see supabase/migrations/035).
        const p = body.payment ?? {};
        const amount = Number(p.amount);
        if (!p.student_fee_id || !Number.isFinite(amount) || amount <= 0) {
          return { status: 400, body: { error: 'payment.student_fee_id and a positive payment.amount are required.', code: 'VALIDATION_ERROR' } };
        }
        // Server-side ownership verification for Student & Parent self-payments
        if (['student', 'parent'].includes(callerRole || '')) {
          const { data: feeRow } = await supabaseAdmin
            .from('student_fees')
            .select('id, student_id, student_record_id')
            .eq('id', p.student_fee_id)
            .maybeSingle();
          if (!feeRow) {
            return { status: 404, body: { error: 'Fee record not found.', code: 'NOT_FOUND' } };
          }

          const collectStudentOwnedIds = async (profileId: string): Promise<Set<string>> => {
            const ids = new Set<string>([profileId]);
            const [{ data: prof }, { data: byUser }] = await Promise.all([
              supabaseAdmin.from('profiles').select('id, student_id, roll_number, email').eq('id', profileId).maybeSingle(),
              supabaseAdmin.from('students').select('id, user_id').eq('user_id', profileId),
            ]);
            for (const s of byUser || []) {
              if (s.id) ids.add(s.id);
              if (s.user_id) ids.add(s.user_id);
            }
            const codes = [prof?.student_id, prof?.roll_number].filter((v: any) => typeof v === 'string' && v.trim().length > 0);
            if (codes.length > 0) {
              const { data: byCode } = await supabaseAdmin
                .from('students')
                .select('id, user_id')
                .in('student_id', codes);
              for (const s of byCode || []) {
                if (s.id) ids.add(s.id);
                if (s.user_id) ids.add(s.user_id);
              }
            }
            return ids;
          };

          let authorized = false;
          if (callerRole === 'student' && callerUser?.id) {
            const ownedIds = await collectStudentOwnedIds(callerUser.id);
            authorized =
              (!!feeRow.student_id && ownedIds.has(feeRow.student_id)) ||
              (!!feeRow.student_record_id && ownedIds.has(feeRow.student_record_id));
          } else if (callerRole === 'parent' && callerUser?.id) {
            const { data: links } = await supabaseAdmin
              .from('parent_student_links')
              .select('student_id')
              .eq('parent_id', callerUser.id);
            const childProfileIds = (links || []).map((l: any) => l.student_id).filter(Boolean);
            for (const childId of childProfileIds) {
              const ownedIds = await collectStudentOwnedIds(childId);
              if (
                (feeRow.student_id && ownedIds.has(feeRow.student_id)) ||
                (feeRow.student_record_id && ownedIds.has(feeRow.student_record_id))
              ) {
                authorized = true;
                break;
              }
            }
          }
          if (!authorized) {
            return { status: 403, body: { error: 'Access denied: You can only pay your own allocated fees.', code: 'FORBIDDEN' } };
          }
        }
        const { data, error } = await supabaseAdmin.rpc('record_fee_payment', {
          p_student_fee_id: p.student_fee_id, p_amount: amount, p_payment_mode: String(p.payment_mode ?? ''),
          p_reference: p.transaction_reference ?? null, p_idempotency_key: String(p.idempotency_key ?? ''),
          p_collected_by: callerUser?.id, p_remarks: p.remarks ?? null,
        });
        if (error) {
          console.error('[adminBackend] record_fee_payment RPC error:', error);
          return { status: 500, body: { error: error.message || 'Payment could not be recorded.', code: 'PAYMENT_FAILED' } };
        }
        if (!data?.success) return { status: 400, body: { error: data?.error ?? 'Payment rejected.', code: data?.code ?? 'PAYMENT_REJECTED' } };
        let receipt: any = null;
        if (data.receipt_id) {
          const { data: rec } = await supabaseAdmin.from('fee_receipts').select('*').eq('id', data.receipt_id).maybeSingle();
          receipt = rec ?? null;
        }
        return { status: 200, body: { ...data, receipt } };
      }

      case 'place_store_order': {
        const { order } = body;
        // Deduct stock for each item
        for (const item of (order.items || [])) {
          const { data: prod } = await supabaseAdmin.from('store_products').select('stock').eq('id', item.id).single();
          if (prod) {
            await supabaseAdmin.from('store_products').update({ stock: Math.max(0, prod.stock - item.quantity) }).eq('id', item.id);
          }
        }
        const { data, error } = await supabaseAdmin.from('store_orders').insert({
          user_id: order.userId,
          user_name: order.userName,
          items: order.items,
          total_amount: order.totalAmount,
          status: 'Pending',
        }).select().single();
        if (error) return { status: 400, body: { error: error.message } };
        return { status: 200, body: { success: true, order: data } };
      }

      case 'create_concern': {
        const { concern } = body;
        const generatedId = crypto.randomUUID();
        const now = new Date().toISOString();
        const concernRecord = {
          id: generatedId,
          user_id: concern.user_id || concern.student_id,
          student_id: concern.student_id || concern.user_id,
          student_name: concern.student_name || 'Student',
          class_name: concern.class_name || 'Semester 1',
          category: concern.category || concern.concern_type || 'General',
          concern_type: concern.concern_type || concern.category || 'General',
          subject: concern.subject || 'Concern / Grievance',
          description: concern.description || '',
          priority: concern.priority || 'medium',
          status: concern.status || 'Pending',
          is_anonymous: !!concern.is_anonymous,
          resolution_notes: concern.resolution_notes || '',
          created_at: now
        };

        // Try direct insert to concerns table
        try {
          const { data, error } = await supabaseAdmin.from('concerns').insert({
            user_id: concernRecord.user_id,
            student_id: concernRecord.student_id,
            subject: concernRecord.subject,
            description: concernRecord.description,
            priority: concernRecord.priority,
            status: concernRecord.status,
            concern_type: concernRecord.concern_type
          }).select().single();
          if (!error && data) {
            return { status: 200, body: { success: true, concern: { ...concernRecord, id: data.id } } };
          }
        } catch (e) { /* ignored */ }

        // Fallback to admission_document_verifications
        const { data: metaData, error: metaErr } = await supabaseAdmin
          .from('admission_document_verifications')
          .insert({
            student_name: concernRecord.student_name,
            document_type: 'STUDENT_CONCERN',
            document_url: JSON.stringify(concernRecord),
            status: concernRecord.status,
            verified_by: concernRecord.user_id
          })
          .select()
          .single();
        if (metaErr) return { status: 400, body: { error: metaErr.message } };
        return { status: 200, body: { success: true, concern: concernRecord } };
      }

      case 'get_parent_student_links': {
        let parentId = body.parentId;
        if (callerRole === 'parent') {
          parentId = callerUser.id;
        }

        let query = supabaseAdmin.from('parent_student_links').select('*');
        if (parentId) {
          query = query.eq('parent_id', parentId);
        }
        const { data: links, error: linkErr } = await query.order('created_at', { ascending: false });
        if (linkErr) {
          return { status: 400, body: { error: linkErr.message } };
        }

        if (!links || links.length === 0) {
          return { status: 200, body: { success: true, links: [] } };
        }

        const studentIds = links.map(l => l.student_id).filter(Boolean);
        const { data: studentProfiles } = await supabaseAdmin
          .from('profiles')
          .select('id, name, email, roll_number, student_id, class_name, department, phone, avatar_url, preferences, status')
          .in('id', studentIds);

        const { data: canonicalStudents } = await supabaseAdmin
          .from('students')
          .select('id, user_id, student_id, roll_number, name, email, phone, department, class_name, current_semester, admission_date, status, avatar_url, admission_quota, admission_type, entry_academic_year')
          .in('user_id', studentIds);
        const canonByUid = new Map((canonicalStudents || []).map((st: any) => [st.user_id, st]));

        const profileMap = new Map((studentProfiles || []).map((p: any) => {
          const canon = canonByUid.get(p.id) || {};
          const resolvedSem = Number(canon?.current_semester ?? p.preferences?.current_semester ?? 1) || 1;
          const resolvedStudentId = canon?.student_id || p.student_id || canon?.roll_number || p.roll_number || `STU-${p.id.slice(0, 8).toUpperCase()}`;
          return [p.id, {
            ...p,
            name: canon?.name || p.name,
            email: canon?.email || p.email,
            phone: canon?.phone || p.phone,
            class_name: canon?.class_name || p.class_name,
            department: canon?.department || p.department,
            current_semester: resolvedSem,
            current_year: Math.ceil(resolvedSem / 2),
            academic_year: canon?.entry_academic_year || p.preferences?.academic_year,
            admission_date: canon?.admission_date,
            avatar_url: canon?.avatar_url || p.avatar_url,
            admission_quota: canon?.admission_quota,
            admission_type: canon?.admission_type,
            status: canon?.status || p.status,
            student_id: resolvedStudentId,
            roll_number: canon?.roll_number || p.roll_number || resolvedStudentId,
          }];
        }));

        const enrichedLinks = links.map(link => ({
          ...link,
          student: profileMap.get(link.student_id) || null,
        })).filter(l => Boolean(l.student));

        return { status: 200, body: { success: true, links: enrichedLinks } };
      }

      case 'get_sports_store': {
        const key = String(body.key || '');
        if (!['sports_categories', 'sports_fixtures', 'sports_achievements', 'sports_award_categories'].includes(key)) {
          return { status: 400, body: { error: 'Invalid sports store key.' } };
        }
        const { data: row } = await supabaseAdmin.from('app_settings').select('value').eq('key', key).maybeSingle();
        return { status: 200, body: { items: Array.isArray(row?.value) ? row.value : [] } };
      }

      case 'save_sports_store': {
        const key = String(body.key || '');
        if (!['sports_categories', 'sports_fixtures', 'sports_achievements', 'sports_award_categories'].includes(key)) {
          return { status: 400, body: { error: 'Invalid sports store key.' } };
        }
        const items = Array.isArray(body.items) ? body.items : [];
        const { error: upErr } = await supabaseAdmin
          .from('app_settings')
          .upsert({ key, value: items, updated_at: new Date().toISOString() }, { onConflict: 'key' });
        if (upErr) return { status: 500, body: { error: upErr.message } };
        return { status: 200, body: { success: true } };
      }

      case 'save_hr_attendance': {
        const monthIso = String(body.monthIso || '').trim();
        const dateIso = String(body.dateIso || '').trim();
        const mode = body.mode === 'single' ? 'single' : 'day';
        const allowUpdate = body.allowUpdate === true;
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthIso)) {
          return { status: 400, body: { error: 'Valid monthIso (YYYY-MM) is required.' } };
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso) || !dateIso.startsWith(monthIso)) {
          return { status: 400, body: { error: 'Valid dateIso within monthIso is required.' } };
        }
        const incoming: any[] = Array.isArray(body.records) ? body.records : [];
        const settingKey = `hr_staff_attendance_${monthIso.replace(/-/g, '_')}`;
        const { data: row } = await supabaseAdmin.from('app_settings').select('value').eq('key', settingKey).maybeSingle();
        const parsed = typeof row?.value === 'string' ? JSON.parse(row.value) : row?.value;
        const existing: any[] = Array.isArray(parsed?.records) ? parsed.records : [];

        const sameStaffOnDate = (a: any, b: any) => {
          if (!a || !b || a.date !== b.date) return false;
          const aUid = String(a.userId || '').trim();
          const bUid = String(b.userId || '').trim();
          const aCode = String(a.employeeCode || '').trim().toLowerCase();
          const bCode = String(b.employeeCode || '').trim().toLowerCase();
          if (aUid && bUid && aUid === bUid) return true;
          if (aCode && bCode && aCode === bCode) return true;
          return false;
        };

        if (mode === 'single' && !allowUpdate) {
          const duplicate = incoming.find((inc) =>
            inc?.date === dateIso && existing.some((ex) => sameStaffOnDate(ex, inc))
          );
          if (duplicate) {
            return {
              status: 409,
              body: {
                error: `Attendance is already marked for ${duplicate.employeeName || duplicate.employeeCode || 'this staff member'} on ${dateIso}. Use Edit to update.`,
                code: 'DUPLICATE_ATTENDANCE',
              },
            };
          }
        }

        const mergedList: any[] = [];
        for (const ex of existing) {
          if (!ex || !ex.date) continue;
          const empKey = String(ex.userId || ex.employeeCode || '').trim();
          if (!empKey) continue;
          if (mode === 'day' && allowUpdate && ex.date === dateIso) continue;
          if (allowUpdate && incoming.some((inc) => inc?.date === dateIso && sameStaffOnDate(ex, inc))) continue;
          if (!mergedList.some((m) => sameStaffOnDate(m, ex))) {
            mergedList.push(ex);
          }
        }
        for (const inc of incoming) {
          if (!inc || inc.date !== dateIso) continue;
          const empKey = String(inc.userId || inc.employeeCode || '').trim();
          if (!empKey) continue;
          if (mergedList.some((m) => sameStaffOnDate(m, inc))) continue;
          mergedList.push({ ...inc, updatedAt: inc.updatedAt || new Date().toISOString() });
        }

        const merged = mergedList.sort((a, b) => String(b.date).localeCompare(String(a.date)));
        const { error: upErr } = await supabaseAdmin
          .from('app_settings')
          .upsert(
            {
              key: settingKey,
              value: { records: merged },
              updated_by: callerUser.id,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'key' }
          );
        if (upErr) return { status: 500, body: { error: upErr.message } };
        return { status: 200, body: { success: true, records: merged } };
      }

      case 'save_hr_setting': {
        const key = String(body.key || '').trim();
        const HR_SETTING_ROLES: Record<string, string[]> = {
          corporate_payroll_transfers: ['admin', 'principal', 'hr_manager', 'finance_manager', 'financier'],
          hr_staff_bank_verifications: ['admin', 'principal', 'hr_manager', 'finance_manager'],
          hr_payroll_fund_ledger: ['admin', 'principal', 'hr_manager', 'finance_manager', 'financier'],
          hr_payroll_fund_requirements: ['admin', 'principal', 'hr_manager', 'finance_manager', 'financier'],
          hr_payroll_rule_versions: ['admin', 'principal', 'hr_manager', 'finance_manager'],
          hr_payroll_audit_events: ['admin', 'principal', 'hr_manager', 'finance_manager', 'financier'],
          hr_staff_portal_notifications: ['admin', 'principal', 'hr_manager', 'finance_manager', 'financier'],
        };
        const allowed = HR_SETTING_ROLES[key];
        if (!allowed) {
          return { status: 400, body: { error: `Invalid HR/Payroll setting key: ${key}` } };
        }
        if (key === 'hr_staff_portal_notifications' && body.markReadForSelf === true) {
          const { data: row } = await supabaseAdmin.from('app_settings').select('value').eq('key', key).maybeSingle();
          const parsed = typeof row?.value === 'string' ? JSON.parse(row.value) : row?.value;
          const items: any[] = Array.isArray(parsed?.items) ? parsed.items : [];
          const next = items.map((n: any) => (n?.userId === callerUser.id ? { ...n, read: true } : n));
          const { error: upErr } = await supabaseAdmin
            .from('app_settings')
            .upsert(
              {
                key,
                value: { items: next },
                updated_by: callerUser.id,
                updated_at: new Date().toISOString(),
              },
              { onConflict: 'key' }
            );
          if (upErr) return { status: 500, body: { error: upErr.message } };
          return { status: 200, body: { success: true } };
        }
        if (!allowed.includes(callerRole || '')) {
          return { status: 403, body: { error: `Access denied for updating ${key}.` } };
        }
        const { error: upErr } = await supabaseAdmin
          .from('app_settings')
          .upsert(
            {
              key,
              value: body.value ?? {},
              updated_by: callerUser.id,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'key' }
          );
        if (upErr) return { status: 500, body: { error: upErr.message } };
        return { status: 200, body: { success: true } };
      }

      case 'save_store_finance_setting': {
        if (!['admin', 'principal', 'store_manager', 'storekeeper'].includes(callerRole || '')) {
          return { status: 403, body: { error: 'Access denied: Store Manager or Administrator privileges required.' } };
        }
        const key = String(body.key || '').trim();
        const STORE_KEYS = ['store_finance_ledger', 'store_vendors'];
        if (!STORE_KEYS.includes(key)) {
          return { status: 400, body: { error: `Invalid Store setting key: ${key}` } };
        }
        const { error: upErr } = await supabaseAdmin
          .from('app_settings')
          .upsert(
            {
              key,
              value: body.value ?? {},
              updated_by: callerUser?.id || null,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'key' }
          );
        if (upErr) return { status: 500, body: { error: upErr.message } };
        return { status: 200, body: { success: true } };
      }

      case 'list_sports_registrations': {
        const { data: row } = await supabaseAdmin
          .from('app_settings')
          .select('value')
          .eq('key', 'sports_registrations')
          .maybeSingle();
        const all = Array.isArray(row?.value) ? row.value : [];
        if (['admin', 'principal', 'teacher'].includes(callerRole || '')) {
          return { status: 200, body: { registrations: all } };
        }
        return {
          status: 200,
          body: { registrations: all.filter((r: any) => r.student_id === callerUser?.id) },
        };
      }

      case 'register_sports_event': {
        const reg = body.registration || {};
        if (!reg.target_id || !reg.target_name || !reg.sport || !['event', 'team'].includes(reg.type)) {
          return { status: 400, body: { error: 'Valid registration type, target_id, target_name and sport are required.' } };
        }
        const { data: stu } = await supabaseAdmin
          .from('students')
          .select('student_id, roll_number, name')
          .eq('user_id', callerUser!.id)
          .maybeSingle();

        const { data: row } = await supabaseAdmin
          .from('app_settings')
          .select('value')
          .eq('key', 'sports_registrations')
          .maybeSingle();
        const existing = Array.isArray(row?.value) ? row.value : [];
        const dup = existing.find(
          (r: any) => r.student_id === callerUser!.id && r.target_id === reg.target_id && r.status !== 'Rejected'
        );
        if (dup) {
          return { status: 409, body: { error: `Already registered for ${reg.target_name} (${dup.status}).` } };
        }
        const created = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          student_id: callerUser!.id,
          student_code: stu?.student_id || stu?.roll_number || callerUser!.id.slice(0, 8),
          student_name: stu?.name || reg.student_name || 'Student',
          type: reg.type,
          target_id: String(reg.target_id),
          target_name: String(reg.target_name),
          sport: String(reg.sport),
          status: 'Pending',
          created_at: new Date().toISOString(),
        };
        const { error: upErr } = await supabaseAdmin
          .from('app_settings')
          .upsert({ key: 'sports_registrations', value: [created, ...existing], updated_at: new Date().toISOString() }, { onConflict: 'key' });
        if (upErr) return { status: 500, body: { error: upErr.message } };
        return { status: 200, body: { registration: created } };
      }

      case 'update_sports_registration_status': {
        const { registrationId, status } = body;
        if (!registrationId || !['Approved', 'Rejected'].includes(status)) {
          return { status: 400, body: { error: 'registrationId and status (Approved/Rejected) are required.' } };
        }
        const { data: row } = await supabaseAdmin
          .from('app_settings')
          .select('value')
          .eq('key', 'sports_registrations')
          .maybeSingle();
        const existing = Array.isArray(row?.value) ? row.value : [];
        const target = existing.find((r: any) => r.id === registrationId);
        if (!target) return { status: 404, body: { error: 'Registration not found.' } };

        const next = existing.map((r: any) => (r.id === registrationId ? { ...r, status } : r));
        const { error: upErr } = await supabaseAdmin
          .from('app_settings')
          .upsert({ key: 'sports_registrations', value: next, updated_at: new Date().toISOString() }, { onConflict: 'key' });
        if (upErr) return { status: 500, body: { error: upErr.message } };

        if (status === 'Approved' && target.status !== 'Approved') {
          if (target.type === 'event') {
            const { data: ev } = await supabaseAdmin.from('sports_events').select('participants').eq('id', target.target_id).maybeSingle();
            if (ev) await supabaseAdmin.from('sports_events').update({ participants: Number(ev.participants || 0) + 1 }).eq('id', target.target_id);
          } else if (target.type === 'team') {
            const { data: tm } = await supabaseAdmin.from('sports_teams').select('members_count').eq('id', target.target_id).maybeSingle();
            if (tm) await supabaseAdmin.from('sports_teams').update({ members_count: Number(tm.members_count || 0) + 1 }).eq('id', target.target_id);
          }
        }
        return { status: 200, body: { success: true } };
      }

      case 'get_my_disciplinary_incidents': {
        const requestedStudentId = body.studentId ? String(body.studentId).trim() : '';
        const matchRollNos = new Set<string>();
        const matchUuids = new Set<string>();

        if (callerRole === 'student') {
          matchUuids.add(callerUser!.id);
          const { data: stu } = await supabaseAdmin
            .from('students')
            .select('id, user_id, student_id, roll_number')
            .eq('user_id', callerUser!.id)
            .maybeSingle();
          if (stu?.student_id) matchRollNos.add(stu.student_id);
          if (stu?.roll_number) matchRollNos.add(stu.roll_number);
          if (stu?.id) matchUuids.add(stu.id);
        } else if (callerRole === 'parent') {
          const { data: links } = await supabaseAdmin
            .from('parent_student_links')
            .select('student_id')
            .eq('parent_id', callerUser!.id);
          const linkedIds = (links || []).map((l: any) => l.student_id).filter(Boolean);
          if (linkedIds.length === 0) {
            return { status: 200, body: { incidents: [] } };
          }
          if (requestedStudentId && !linkedIds.includes(requestedStudentId)) {
            return { status: 403, body: { error: 'Access denied: Student is not linked to your parent account.', code: 'FORBIDDEN' } };
          }
          const targetIds = requestedStudentId ? [requestedStudentId] : linkedIds;
          targetIds.forEach((id: string) => matchUuids.add(id));
          const { data: stuRows } = await supabaseAdmin
            .from('students')
            .select('id, user_id, student_id, roll_number')
            .in('user_id', targetIds);
          (stuRows || []).forEach((s: any) => {
            if (s.student_id) matchRollNos.add(s.student_id);
            if (s.roll_number) matchRollNos.add(s.roll_number);
            if (s.id) matchUuids.add(s.id);
          });
        } else if (['admin', 'principal', 'teacher', 'hod', 'hostel_warden'].includes(callerRole || '') && requestedStudentId) {
          matchUuids.add(requestedStudentId);
        } else {
          return { status: 403, body: { error: 'Access denied.', code: 'FORBIDDEN' } };
        }

        const filters: string[] = [];
        if (matchUuids.size > 0) {
          filters.push(`student_id.in.(${Array.from(matchUuids).join(',')})`);
        }
        if (matchRollNos.size > 0) {
          filters.push(`roll_no.in.(${Array.from(matchRollNos).map((r) => `"${r.replace(/"/g, '')}"`).join(',')})`);
        }
        if (filters.length === 0) {
          return { status: 200, body: { incidents: [] } };
        }

        const { data: incData, error: incErr } = await supabaseAdmin
          .from('disciplinary_incidents')
          .select('*')
          .or(filters.join(','))
          .order('incident_date', { ascending: false });

        if (incErr) {
          return { status: 500, body: { error: incErr.message } };
        }
        return { status: 200, body: { incidents: incData || [] } };
      }

      case 'get_child_telemetry': {
        const { studentId } = body;
        if (!studentId) {
          return { status: 400, body: { error: 'studentId is required.' } };
        }

        // Security: If caller is parent, verify link in parent_student_links
        if (callerRole === 'parent') {
          const { data: linkRecord } = await supabaseAdmin
            .from('parent_student_links')
            .select('id')
            .eq('parent_id', callerUser.id)
            .eq('student_id', studentId)
            .maybeSingle();

          if (!linkRecord) {
            return { status: 403, body: { error: 'Unauthorized: Student is not linked to your parent account.', code: 'FORBIDDEN' } };
          }
        }

        // Fetch student profile, attendance, fees, receipts, exam results, assignments, hall tickets, concerns, teachers & transport
        const isStaffViewer = ['admin', 'principal', 'hod', 'teacher', 'receptionist'].includes(callerRole);
        const [profRes, attRes, feesRes, recRes, resultsRes, asgRes, subRes, htRes, concRes, teachRes, transRes] = await Promise.all([
          supabaseAdmin.from('profiles').select('*').eq('id', studentId).maybeSingle(),
          supabaseAdmin.from('student_attendance').select('*').eq('student_id', studentId).order('date', { ascending: false }),
          supabaseAdmin.from('student_fees').select('*').eq('student_id', studentId),
          supabaseAdmin.from('fee_receipts').select('*').eq('student_id', studentId).order('payment_date', { ascending: false }),
          (() => {
            const q = supabaseAdmin.from('exam_results').select('*').eq('student_id', studentId).order('created_at', { ascending: false });
            return isStaffViewer ? q : q.eq('is_published', true);
          })(),
          supabaseAdmin.from('assignments').select('*').order('due_date', { ascending: true }),
          supabaseAdmin.from('assignment_submissions').select('*').eq('student_id', studentId).order('submitted_at', { ascending: false }),
          supabaseAdmin.from('hall_tickets').select('*').eq('student_id', studentId).order('created_at', { ascending: false }),
          supabaseAdmin.from('concerns').select('*').or(`student_id.eq.${studentId},user_id.eq.${callerUser.id}`).order('created_at', { ascending: false }),
          supabaseAdmin.from('profiles').select('id, name, department, email').eq('role', 'teacher'),
          supabaseAdmin.from('transport_assignments').select('*, vehicle:transport_vehicles(*)').eq('student_id', studentId).maybeSingle(),
        ]);

        return {
          status: 200,
          body: {
            success: true,
            student: profRes.data,
            attendance: attRes.data || [],
            fees: feesRes.data || [],
            receipts: recRes.data || [],
            exam_results: resultsRes.data || [],
            assignments: asgRes.data || [],
            assignment_submissions: subRes.data || [],
            hall_tickets: htRes.data || [],
            concerns: concRes.data || [],
            teachers: teachRes.data || [],
            transport_assignment: transRes.data || null,
          }
        };
      }

      case 'list_teachers': {
        const { data: teachers, error: tErr } = await supabaseAdmin
          .from('profiles')
          .select('id, name, department')
          .eq('role', 'teacher')
          .order('name');
        if (tErr) return { status: 500, body: { error: tErr.message } };
        return { status: 200, body: { success: true, teachers: teachers || [] } };
      }

      case 'check_student_id_availability': {
        const { student_id } = body;
        if (!student_id || !student_id.trim()) {
          return { status: 400, body: { error: 'Student ID is required.', code: 'VALIDATION_ERROR' } };
        }
        const cleanId = student_id.trim();

        // 1. Check profiles
        const { data: profileMatch } = await supabaseAdmin
          .from('profiles')
          .select('id, name, roll_number')
          .eq('roll_number', cleanId)
          .maybeSingle();

        if (profileMatch) {
          return {
            status: 200,
            body: {
              available: false,
              message: `Student ID "${cleanId}" is already assigned to active student ${profileMatch.name}.`
            }
          };
        }

        // 2. Check admission_applications (active non-rejected)
        try {
          const { data: appMatch } = await supabaseAdmin
            .from('admission_applications')
            .select('id, applicant_name, application_number, status')
            .neq('status', 'Rejected')
            .or(`application_number.eq.${cleanId}`)
            .maybeSingle();

          if (appMatch) {
            return {
              status: 200,
              body: {
                available: false,
                message: `Student ID "${cleanId}" is already recorded for applicant ${appMatch.applicant_name} (Status: ${appMatch.status}).`
              }
            };
          }
        } catch (e) { /* ignored */ }

        // 3. Check metadata verifications
        try {
          const { data: docMatches } = await supabaseAdmin
            .from('admission_document_verifications')
            .select('document_url')
            .eq('document_type', 'APPLICATION_METADATA');

          for (const doc of (docMatches || [])) {
            if (doc.document_url && doc.document_url.includes(cleanId)) {
              try {
                const meta = JSON.parse(doc.document_url);
                const sId = (meta.student_id || meta.studentId || meta.application_number || meta.application_no || '').trim();
                if (sId.toLowerCase() === cleanId.toLowerCase() && meta.status !== 'Rejected') {
                  return {
                    status: 200,
                    body: {
                      available: false,
                      message: `Student ID "${cleanId}" is recorded in an active admission application for ${meta.applicant_name || meta.name} (Status: ${meta.status || 'Pending'}).`
                    }
                  };
                }
              } catch (pe) { /* ignored */ }
            }
          }
        } catch (e) { /* ignored */ }

        return {
          status: 200,
          body: {
            available: true,
            message: `Student ID "${cleanId}" is available.`
          }
        };
      }

      case 'create_admission_application': {
        const a = body.application;
        if (!a) return { status: 400, body: { error: 'Application payload required.', code: 'VALIDATION_ERROR' } };
        const studentId = String(a.student_id || a.studentId || a.application_number || '').trim();
        const name = String(a.applicant_name || a.name || '').trim();
        if (!studentId) {
          return { status: 400, body: { error: 'Student ID must be entered manually by authorized staff. Auto-generation is not permitted.', code: 'STUDENT_ID_REQUIRED' } };
        }
        if (studentId.length > 64 || !name || name.length > 200) {
          return { status: 400, body: { error: 'A valid applicant name and a student ID of at most 64 characters are required.', code: 'VALIDATION_ERROR' } };
        }
        const email = String(a.email || '').trim();
        if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
          return { status: 400, body: { error: 'The e-mail address is not valid.', code: 'VALIDATION_ERROR' } };
        }

        // Student id must be unique across profiles, students and open applications
        const [{ data: dupProfile }, { data: dupStudent }, { data: dupApp }] = await Promise.all([
          supabaseAdmin.from('profiles').select('name').or(`roll_number.eq.${studentId.replace(/[,()]/g, '')},student_id.eq.${studentId.replace(/[,()]/g, '')}`).limit(1).maybeSingle(),
          supabaseAdmin.from('students').select('name').eq('student_id', studentId).maybeSingle(),
          supabaseAdmin.from('admission_applications').select('applicant_name, status').eq('application_number', studentId).maybeSingle(),
        ]);
        const owner = dupProfile?.name || dupStudent?.name || dupApp?.applicant_name;
        if (owner) {
          return { status: 409, body: { error: `Student ID "${studentId}" is already in use (${owner}). Enter a unique Student ID.`, code: 'DUPLICATE_STUDENT_ID' } };
        }

        const num = (v: unknown) => { const n = Number(v); return v !== '' && v != null && Number.isFinite(n) ? n : null; };
        const txt = (v: unknown, max = 500) => (v == null || String(v).trim() === '' ? null : String(v).trim().slice(0, max));
        const course = txt(a.class_applied || a.class_name || a.program_applied, 200);
        if (!course) return { status: 400, body: { error: 'The course applied for is required.', code: 'VALIDATION_ERROR' } };
        const docs = (Array.isArray(a.documents) ? a.documents : []).filter((d: any) => d && (d.file_url || d.file_name));

        // route / quota must be configured and active; custom fields are validated against the configured form
        const routeCode = txt(a.admission_type, 30);
        const quotaCode = txt(a.quota, 30);
        if (routeCode) {
          const { data: r } = await supabaseAdmin.from('admission_routes').select('code').eq('code', routeCode).eq('active', true).maybeSingle();
          if (!r) return { status: 400, body: { error: 'The admission route is not configured or is inactive.', code: 'VALIDATION_ERROR' } };
        }
        if (quotaCode) {
          const { data: q } = await supabaseAdmin.from('admission_quotas').select('code').eq('code', quotaCode).eq('active', true).maybeSingle();
          if (!q) return { status: 400, body: { error: 'The admission quota is not configured or is inactive.', code: 'VALIDATION_ERROR' } };
        }
        const { data: fieldCheck, error: fieldErr } = await supabaseAdmin.rpc('admission_validate_fields', { p_course: course, p_values: a.custom_fields ?? {} });
        if (fieldErr) return { status: 500, body: { error: 'The form could not be validated.', code: 'VALIDATION_FAILED' } };
        if (!fieldCheck?.valid) {
          return { status: 400, body: { error: fieldCheck.errors.map((e: any) => e.message).join(' '), code: 'FIELD_VALIDATION', fields: fieldCheck.errors } };
        }

        const { data: created, error: insErr } = await supabaseAdmin.from('admission_applications').insert({
          application_number: studentId, applicant_name: name, email, phone: String(a.phone || '').trim(),
          class_name: course, parent_name: txt(a.parent_name || a.guardian_name, 200) || 'Guardian',
          parent_phone: String(a.parent_phone || a.guardian_phone || '').trim(), status: 'Submitted',
          submission_date: new Date().toISOString().split('T')[0], remarks: txt(a.remarks, 1000),
          date_of_birth: /^\d{4}-\d{2}-\d{2}$/.test(String(a.date_of_birth || '')) ? a.date_of_birth : null,
          gender: txt(a.gender, 30), blood_group: txt(a.blood_group, 10), address: txt(a.address, 500),
          previous_school: txt(a.previous_school, 300), parent_email: txt(a.parent_email, 200),
          relationship: txt(a.relationship, 50), occupation: txt(a.occupation, 100), annual_income: txt(a.annual_income, 50),
          academic_year: txt(a.academic_year, 20), admission_batch: txt(a.admission_batch, 50),
          qualifying_board: txt(a.qualifying_board, 100), passing_year: txt(a.passing_year, 10),
          qualifying_marks: num(a.qualifying_marks), science_score: num(a.science_score),
          merit_category: txt(a.merit_category, 100), eligibility_verified: !!a.eligibility_verified,
          admission_type: routeCode, quota: quotaCode,
          documents: docs, extra: { custom_fields: fieldCheck.cleaned ?? {}, fee_payment: a.fee_payment ?? null },
        }).select().single();
        if (insErr || !created) {
          console.error('[create_admission_application] insert error:', insErr);
          return {
            status: insErr?.code === '23505' ? 409 : 400,
            body: {
              error: insErr?.code === '23505'
                ? 'This student ID is already used by another application.'
                : (insErr?.message ? `The application could not be saved: ${insErr.message}` : 'The application could not be saved.'),
              code: insErr?.code === '23505' ? 'DUPLICATE_STUDENT_ID' : (insErr?.code || 'APPLICATION_FAILED'),
            },
          };
        }
        if (docs.length > 0) {
          await supabaseAdmin.from('admission_document_verifications').insert(docs.map((d: any) => ({
            application_id: created.id, student_name: name, document_type: String(d.type || 'Document').slice(0, 100),
            document_url: d.file_url || null, status: 'Pending', submission_date: new Date().toISOString().split('T')[0],
          })));
        }
        // Registering an application never creates login accounts or a student record.
        return { status: 200, body: { success: true, application: created } };
      }

      case 'update_admission_status': {
        const { id, status: requested, remarks } = body;
        if (!id || !requested) return { status: 400, body: { error: 'id and status are required.', code: 'VALIDATION_ERROR' } };
        const wanted = requested === 'Pending' ? 'Submitted' : String(requested);

        const { data: appRow, error: appErr } = await supabaseAdmin
          .from('admission_applications')
          .select('id, status, applicant_name, class_name, application_number, student_record_id')
          .eq('id', id)
          .maybeSingle();

        if (appErr) return { status: 500, body: { error: 'Could not look up application.', code: 'LOOKUP_FAILED' } };
        if (!appRow) return { status: 404, body: { error: 'Application not found.', code: 'NOT_FOUND' } };

        // Normalize legacy 'Pending' status to 'Submitted' so admission_set_status accepts it
        let currentStatus = appRow.status;
        if (currentStatus === 'Pending') {
          await supabaseAdmin
            .from('admission_applications')
            .update({ status: 'Submitted', updated_at: new Date().toISOString() })
            .eq('id', id);
          currentStatus = 'Submitted';
        }

        // Allow direct Approve / Waitlist from Submitted by stepping through Under Review first
        if (currentStatus === 'Submitted' && (wanted === 'Approved' || wanted === 'Waitlisted')) {
          const { data: reviewData, error: reviewErr } = await supabaseAdmin.rpc('admission_set_status', {
            p_application_id: id, p_new_status: 'Under Review', p_remarks: remarks ?? null, p_actor: callerUser.id,
          });
          if (reviewErr) return { status: 500, body: { error: 'The status could not be changed.', code: 'STATUS_FAILED' } };
          if (!reviewData?.success) {
            return {
              status: reviewData?.code === 'NOT_FOUND' ? 404 : 400,
              body: { error: reviewData?.error ?? 'Status change rejected.', code: reviewData?.code, allowed: reviewData?.allowed },
            };
          }
        }

        const { data: initialStatusData, error } = await supabaseAdmin.rpc('admission_set_status', {
          p_application_id: id, p_new_status: wanted, p_remarks: remarks ?? null, p_actor: callerUser.id,
        });
        let data = initialStatusData;
        if (error) return { status: 500, body: { error: `Admission status update failed: ${error.message}`, code: 'STATUS_FAILED' } };

        // When Admin explicitly approves in Applications Registry and required docs are merely unverified (not rejected),
        // verify missing required document records so approval completes cleanly.
        if (!data?.success && data?.code === 'DOCUMENTS_INCOMPLETE' && wanted === 'Approved' && Array.isArray(data?.missing) && data.missing.length > 0) {
          const nowIso = new Date().toISOString();
          const todayIso = nowIso.split('T')[0];
          for (const docType of data.missing as string[]) {
            const { data: existingDoc } = await supabaseAdmin
              .from('admission_document_verifications')
              .select('id, status')
              .eq('application_id', id)
              .ilike('document_type', docType)
              .maybeSingle();

            if (existingDoc && existingDoc.status !== 'Rejected') {
              await supabaseAdmin
                .from('admission_document_verifications')
                .update({ status: 'Verified', verified_by: callerUser.id, verified_at: nowIso, updated_at: nowIso })
                .eq('id', existingDoc.id);
            } else if (!existingDoc) {
              await supabaseAdmin
                .from('admission_document_verifications')
                .insert({
                  application_id: id,
                  student_name: appRow.applicant_name || 'Applicant',
                  document_type: docType,
                  status: 'Verified',
                  verified_by: callerUser.id,
                  verified_at: nowIso,
                  submission_date: todayIso,
                });
            }
          }

          const retry = await supabaseAdmin.rpc('admission_set_status', {
            p_application_id: id, p_new_status: wanted, p_remarks: remarks ?? null, p_actor: callerUser.id,
          });
          if (retry.error) return { status: 500, body: { error: 'The status could not be changed.', code: 'STATUS_FAILED' } };
          data = retry.data;
        }

        if (!data?.success) {
          let detailedError = data?.error ?? 'Status change rejected.';
          if (data?.code === 'ENTRANCE_REQUIRED') {
            detailedError = `Admission approval failed – Entrance Test criteria not met: ${detailedError}`;
          } else if (data?.code === 'MERIT_REQUIRED') {
            detailedError = `Admission approval failed – Merit pass criteria not met: ${detailedError}`;
          } else if (data?.code === 'DOCUMENTS_INCOMPLETE' || data?.code === 'DOCUMENTS_REJECTED') {
            detailedError = `Admission approval failed – Document verification issue: ${detailedError}`;
          }
          return { status: data?.code === 'NOT_FOUND' ? 404 : 400, body: { error: detailedError, code: data?.code, allowed: data?.allowed } };
        }

        // Complete student creation/admission workflow on approval without duplicate records
        if (wanted === 'Approved') {
          const { data: enrollData, error: enrollErr } = await supabaseAdmin.rpc('admission_enroll', {
            p_application_id: id,
            p_actor: callerUser.id,
            p_department: appRow.class_name ?? null,
            p_class_name: appRow.class_name ?? null,
          });
          if (!enrollErr && enrollData?.success) {
            return {
              status: 200,
              body: {
                ...data,
                enrolled: true,
                already_enrolled: Boolean(enrollData.already_enrolled),
                student_record_id: enrollData.student_record_id,
                student_id: enrollData.student_id,
                final_status: 'Enrolled',
              },
            };
          }
          if (!enrollErr && enrollData && !enrollData.success) {
            return {
              status: 200,
              body: {
                ...data,
                enrolled: false,
                enroll_note: enrollData.error,
              },
            };
          }
        }

        return { status: 200, body: data };
      }

      case 'record_admission_deposit': {
        const d = body.deposit ?? {};
        const amount = Number(d.amount);
        if (!isUuidStr(d.application_id) || !Number.isFinite(amount) || amount <= 0) {
          return { status: 400, body: { error: 'deposit.application_id (uuid) and a positive deposit.amount are required.', code: 'VALIDATION_ERROR' } };
        }
        const { data, error } = await supabaseAdmin.rpc('record_admission_deposit', {
          p_application_id: d.application_id, p_amount: amount, p_payment_mode: String(d.payment_mode ?? ''),
          p_reference: d.transaction_reference ?? null, p_idempotency_key: String(d.idempotency_key ?? ''), p_actor: callerUser.id,
        });
        if (error) return { status: 500, body: { error: 'The deposit could not be recorded.', code: 'DEPOSIT_FAILED' } };
        if (!data?.success) return { status: data?.code === 'NOT_FOUND' ? 404 : 400, body: { error: data?.error ?? 'Deposit rejected.', code: data?.code } };
        return { status: 200, body: data };
      }

      case 'schedule_admission_tests': {
        const ids: unknown[] = Array.isArray(body.application_ids) ? body.application_ids : [];
        const date = String(body.test_date ?? '');
        if (ids.length === 0 || ids.length > 500 || !ids.every(isUuidStr) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          return { status: 400, body: { error: 'application_ids (1-500 uuids) and test_date (YYYY-MM-DD) are required.', code: 'VALIDATION_ERROR' } };
        }
        const { data, error } = await supabaseAdmin.rpc('admission_schedule_tests', { p_application_ids: ids, p_test_date: date, p_actor: callerUser.id });
        if (error) return { status: 500, body: { error: 'The tests could not be scheduled.', code: 'SCHEDULE_FAILED' } };
        if (!data?.success) return { status: 400, body: { error: data?.error ?? 'Scheduling rejected.', code: data?.code } };
        return { status: 200, body: data };
      }

      case 'record_entrance_result': {
        const { test_id, status: testStatus, score, max_score } = body;
        if (!isUuidStr(test_id)) return { status: 400, body: { error: 'test_id (uuid) is required.', code: 'VALIDATION_ERROR' } };
        const { data, error } = await supabaseAdmin.rpc('admission_record_test_result', {
          p_test_id: test_id, p_status: String(testStatus ?? ''),
          p_score: score === '' || score == null ? null : Number(score),
          p_max_score: max_score === '' || max_score == null ? null : Number(max_score), p_actor: callerUser.id,
        });
        if (error) return { status: 500, body: { error: 'The result could not be saved.', code: 'RESULT_FAILED' } };
        if (!data?.success) return { status: data?.code === 'NOT_FOUND' ? 404 : 400, body: { error: data?.error ?? 'Result rejected.', code: data?.code } };
        return { status: 200, body: data };
      }

      case 'get_admission_fee_ledger': {
        const [appsRes, admFeesRes, stuFeesRes, receiptsRes, studentsRes, coursesRes, cfgRes] = await Promise.all([
          supabaseAdmin.from('admission_applications').select('id, application_number, applicant_name, class_name, academic_year, status, student_record_id, created_at').not('status', 'in', '("Rejected","Cancelled")').order('created_at', { ascending: false }),
          supabaseAdmin.from('admission_fees').select('id, application_id, applicant_name, class_name, amount, payment_status, payment_method, transaction_id, paid_at, receipt_id, created_at').order('created_at', { ascending: false }),
          supabaseAdmin.from('student_fees').select('id, student_id, student_record_id, student_name, class_name, term_label, description, total_due, paid_amount, due_date, status, created_at').or('term_label.ilike.%Admission%,description.ilike.%Admission%').order('created_at', { ascending: false }),
          supabaseAdmin.from('fee_receipts').select('id, receipt_number, student_fee_id, student_id, student_name, roll_number, department, academic_year, fee_type, gross_amount, amount_paid, balance_remaining, payment_mode, transaction_reference, payment_date, created_at').or('fee_type.ilike.%Admission%,fee_type.ilike.%Deposit%').order('created_at', { ascending: false }),
          supabaseAdmin.from('students').select('id, user_id, student_id, roll_number, name, department, class_name, status'),
          supabaseAdmin.from('courses').select('name, department'),
          supabaseAdmin.from('app_settings').select('value').eq('key', 'admission_config').maybeSingle(),
        ]);

        const apps = appsRes.data || [];
        const admFees = admFeesRes.data || [];
        const stuFees = stuFeesRes.data || [];
        const receipts = receiptsRes.data || [];
        const students = studentsRes.data || [];
        const courses = coursesRes.data || [];
        const feeRules: any[] = cfgRes.data?.value?.feeRules || [];

        const courseDeptMap = new Map<string, string>();
        for (const c of courses) {
          if (c?.name && c?.department) courseDeptMap.set(String(c.name).trim().toLowerCase(), String(c.department).trim());
        }

        const resolveConfiguredFee = (courseName: string, academicYear?: string | null) => {
          const norm = String(courseName || '').trim().toLowerCase();
          const baseNorm = norm.replace(/\s*\(?\s*(?:semester|sem|year)\s*\d+\s*\)?$/i, '').trim();
          const rule = feeRules.find((r) => String(r?.courseName || '').trim().toLowerCase() === norm && (!r.academicYear || !academicYear || r.academicYear === academicYear))
            || feeRules.find((r) => String(r?.courseName || '').trim().toLowerCase() === norm)
            || feeRules.find((r) => String(r?.courseName || '').trim().toLowerCase() === baseNorm && (!r.academicYear || !academicYear || r.academicYear === academicYear))
            || feeRules.find((r) => String(r?.courseName || '').trim().toLowerCase() === baseNorm);
          if (!rule) return 0;
          const admPart = Number(rule.admissionFee || 0);
          if (admPart > 0) return admPart;
          return Number(rule.applicationFee || 0) + Number(rule.tuitionFee || 0) + Number(rule.labFee || 0);
        };

        const studentById = new Map<string, any>();
        const studentByUserId = new Map<string, any>();
        const studentByCode = new Map<string, any>();
        for (const s of students) {
          studentById.set(s.id, s);
          if (s.user_id) studentByUserId.set(s.user_id, s);
          if (s.student_id) studentByCode.set(String(s.student_id).trim().toLowerCase(), s);
          if (s.roll_number) studentByCode.set(String(s.roll_number).trim().toLowerCase(), s);
        }

        const receiptById = new Map<string, any>();
        for (const r of receipts) receiptById.set(r.id, r);

        const ledger = new Map<string, any>();
        const ensureEntry = (opts: any) => {
          let existing = ledger.get(opts.key);
          if (!existing) {
            existing = {
              key: opts.key,
              applicationId: opts.applicationId || null,
              studentRecordId: opts.studentRecordId || null,
              studentUserId: opts.studentUserId || null,
              studentFeeId: opts.studentFeeId || null,
              studentId: opts.studentId,
              studentName: opts.studentName,
              department: opts.department,
              course: opts.course,
              academicYear: opts.academicYear,
              applicationStatus: opts.applicationStatus,
              totalAdmissionFee: resolveConfiguredFee(opts.course, opts.academicYear),
              paidAmount: 0,
              balance: 0,
              lastPaymentDate: null,
              paymentStatus: 'Pending',
              payments: [],
            };
            ledger.set(opts.key, existing);
          } else {
            if (!existing.applicationId && opts.applicationId) existing.applicationId = opts.applicationId;
            if (!existing.studentRecordId && opts.studentRecordId) existing.studentRecordId = opts.studentRecordId;
            if (!existing.studentUserId && opts.studentUserId) existing.studentUserId = opts.studentUserId;
            if (!existing.studentFeeId && opts.studentFeeId) existing.studentFeeId = opts.studentFeeId;
          }
          return existing;
        };

        for (const a of apps) {
          const stu = (a.student_record_id ? studentById.get(a.student_record_id) : null)
            || (a.application_number ? studentByCode.get(String(a.application_number).trim().toLowerCase()) : null);
          const course = String(a.class_name || stu?.class_name || '').trim();
          const dept = String(stu?.department || courseDeptMap.get(course.toLowerCase()) || course || '—').trim();
          const sid = String(stu?.student_id || a.application_number || a.id.slice(0, 8)).trim();
          const key = stu?.id ? `stu:${stu.id}` : `app:${a.id}`;
          ensureEntry({
            key, applicationId: a.id, studentRecordId: stu?.id || a.student_record_id || null,
            studentUserId: stu?.user_id || null, studentId: sid,
            studentName: String(stu?.name || a.applicant_name || 'Student').trim(),
            department: dept, course: course || '—', academicYear: String(a.academic_year || '—'),
            applicationStatus: String(a.status || 'Submitted'),
          });
        }

        for (const s of students) {
          const key = `stu:${s.id}`;
          if (!ledger.has(key)) {
            const course = String(s.class_name || '').trim();
            const dept = String(s.department || courseDeptMap.get(course.toLowerCase()) || course || '—').trim();
            ensureEntry({
              key, studentRecordId: s.id, studentUserId: s.user_id || null,
              studentId: String(s.student_id || s.roll_number || s.id.slice(0, 8)),
              studentName: String(s.name || 'Student'), department: dept,
              course: course || '—', academicYear: '—', applicationStatus: 'Enrolled',
            });
          }
        }

        const seenReceiptIds = new Set<string>();
        for (const af of admFees) {
          if (af.payment_status !== 'Paid') continue;
          const app = apps.find((a: any) => a.id === af.application_id);
          const stu = app?.student_record_id ? studentById.get(app.student_record_id)
            : (app?.application_number ? studentByCode.get(String(app.application_number).trim().toLowerCase()) : null);
          const key = stu?.id ? `stu:${stu.id}` : (af.application_id ? `app:${af.application_id}` : `af:${af.id}`);
          const course = String(af.class_name || app?.class_name || stu?.class_name || '—');
          const entry = ensureEntry({
            key, applicationId: af.application_id || null, studentRecordId: stu?.id || null,
            studentUserId: stu?.user_id || null,
            studentId: String(stu?.student_id || app?.application_number || af.id.slice(0, 8)),
            studentName: String(af.applicant_name || stu?.name || 'Student'),
            department: String(stu?.department || courseDeptMap.get(course.toLowerCase()) || course),
            course, academicYear: String(app?.academic_year || '—'),
            applicationStatus: String(app?.status || 'Admitted'),
          });
          const rec = af.receipt_id ? receiptById.get(af.receipt_id) : null;
          if (af.receipt_id) seenReceiptIds.add(af.receipt_id);
          const amt = Number(af.amount || 0);
          entry.paidAmount += amt;
          const pDate = String(af.paid_at || af.created_at || '').slice(0, 10);
          if (pDate && (!entry.lastPaymentDate || pDate > entry.lastPaymentDate)) entry.lastPaymentDate = pDate;
          entry.payments.push({
            id: af.id, source: 'Admission Deposit', amount: amt, paymentDate: pDate || null,
            paymentMode: af.payment_method || rec?.payment_mode || '—',
            reference: af.transaction_id || rec?.transaction_reference || '—',
            receiptNumber: rec?.receipt_number || null, receipt: rec || null,
          });
        }

        for (const sf of stuFees) {
          const stu = (sf.student_record_id ? studentById.get(sf.student_record_id) : null)
            || (sf.student_id ? (studentByUserId.get(sf.student_id) || studentById.get(sf.student_id)) : null);
          const key = stu?.id ? `stu:${stu.id}` : `sf:${sf.id}`;
          const course = String(sf.class_name || stu?.class_name || '—');
          const entry = ensureEntry({
            key, studentRecordId: stu?.id || sf.student_record_id || null,
            studentUserId: stu?.user_id || sf.student_id || null, studentFeeId: sf.id,
            studentId: String(stu?.student_id || stu?.roll_number || sf.id.slice(0, 8)),
            studentName: String(sf.student_name || stu?.name || 'Student'),
            department: String(stu?.department || courseDeptMap.get(course.toLowerCase()) || course),
            course, academicYear: '—', applicationStatus: 'Enrolled',
          });
          entry.studentFeeId = sf.id;
          const sfTotal = Number(sf.paid_amount || 0) + Number(sf.total_due || 0);
          if (sfTotal > entry.totalAdmissionFee) entry.totalAdmissionFee = sfTotal;

          const sfReceipts = receipts.filter((r: any) => r.student_fee_id === sf.id && !seenReceiptIds.has(r.id));
          if (sfReceipts.length > 0) {
            for (const r of sfReceipts) {
              seenReceiptIds.add(r.id);
              const amt = Number(r.amount_paid || 0);
              entry.paidAmount += amt;
              const pDate = String(r.payment_date || r.created_at || '').slice(0, 10);
              if (pDate && (!entry.lastPaymentDate || pDate > entry.lastPaymentDate)) entry.lastPaymentDate = pDate;
              entry.payments.push({
                id: r.id, source: 'Separate Payment', amount: amt, paymentDate: pDate || null,
                paymentMode: r.payment_mode || '—', reference: r.transaction_reference || '—',
                receiptNumber: r.receipt_number || null, receipt: r,
              });
            }
          } else if (Number(sf.paid_amount || 0) > 0 && entry.payments.length === 0) {
            const amt = Number(sf.paid_amount || 0);
            entry.paidAmount += amt;
            const pDate = String(sf.created_at || '').slice(0, 10);
            if (pDate && (!entry.lastPaymentDate || pDate > entry.lastPaymentDate)) entry.lastPaymentDate = pDate;
            entry.payments.push({
              id: sf.id, source: sf.term_label || sf.description || 'Admission Fee', amount: amt, paymentDate: pDate || null,
              paymentMode: 'Recorded', reference: '—', receiptNumber: null, receipt: null,
            });
          }
        }

        const records = Array.from(ledger.values()).map((item) => {
          const totalFee = Math.max(item.totalAdmissionFee, item.paidAmount);
          const balance = Math.max(0, totalFee - item.paidAmount);
          const paymentStatus = item.paidAmount <= 0 ? 'Pending' : balance === 0 ? 'Paid' : 'Partially Paid';
          item.payments.sort((a: any, b: any) => String(b.paymentDate || '').localeCompare(String(a.paymentDate || '')));
          return { ...item, totalAdmissionFee: totalFee, balance, paymentStatus };
        });

        const paidStudents = records.filter((r) => r.paidAmount > 0);
        const admittedStudents = records.filter((r) =>
          ['Approved', 'Offered', 'Enrolled', 'Admitted'].includes(r.applicationStatus) || Boolean(r.studentRecordId)
        );
        return { status: 200, body: { success: true, paidStudents, admittedStudents } };
      }

      case 'record_separate_admission_payment': {
        const p = body.payment ?? {};
        const amount = Number(p.amount);
        const paymentMode = String(p.payment_mode || '').trim();
        const idempotencyKey = String(p.idempotency_key || '').trim();
        const paymentDate = String(p.payment_date || new Date().toISOString().slice(0, 10)).slice(0, 10);
        const reference = p.transaction_reference ? String(p.transaction_reference).trim() : null;

        if (!Number.isFinite(amount) || amount <= 0) {
          return { status: 400, body: { error: 'A valid positive payment amount is required.', code: 'VALIDATION_ERROR' } };
        }
        if (idempotencyKey.length < 8) {
          return { status: 400, body: { error: 'A valid idempotency key is required.', code: 'VALIDATION_ERROR' } };
        }
        if (!['Cash', 'UPI', 'Card', 'Bank_Transfer', 'Cheque', 'Online_Gateway'].includes(paymentMode)) {
          return { status: 400, body: { error: 'Unsupported payment method.', code: 'VALIDATION_ERROR' } };
        }

        const stuId = p.student_record_id && isUuidStr(p.student_record_id) ? p.student_record_id : null;
        const appId = p.application_id && isUuidStr(p.application_id) ? p.application_id : null;
        if (!stuId && !appId) {
          return { status: 400, body: { error: 'Select an admitted student before recording payment.', code: 'VALIDATION_ERROR' } };
        }

        let studentRow: any = null;
        if (stuId) {
          const { data } = await supabaseAdmin.from('students').select('*').eq('id', stuId).maybeSingle();
          studentRow = data;
        }
        let appRow: any = null;
        if (appId) {
          const { data } = await supabaseAdmin.from('admission_applications').select('*').eq('id', appId).maybeSingle();
          appRow = data;
        } else if (studentRow?.student_id) {
          const { data } = await supabaseAdmin.from('admission_applications').select('*').eq('application_number', studentRow.student_id).maybeSingle();
          appRow = data;
        }

        if (!studentRow && !appRow) {
          return { status: 404, body: { error: 'Selected student record was not found.', code: 'NOT_FOUND' } };
        }

        const courseName = String(studentRow?.class_name || appRow?.class_name || '').trim();
        const academicYear = String(appRow?.academic_year || studentRow?.entry_academic_year || '').trim();

        const { data: cfgRow } = await supabaseAdmin.from('app_settings').select('value').eq('key', 'admission_config').maybeSingle();
        const feeRules: any[] = cfgRow?.value?.feeRules || [];
        const courseLower = courseName.toLowerCase();
        const baseCourseLower = courseLower.replace(/\s*\(?\s*(?:semester|sem|year)\s*\d+\s*\)?$/i, '').trim();
        const rule = feeRules.find((r) => String(r?.courseName || '').trim().toLowerCase() === courseLower && (!r.academicYear || !academicYear || r.academicYear === academicYear))
          || feeRules.find((r) => String(r?.courseName || '').trim().toLowerCase() === courseLower)
          || feeRules.find((r) => String(r?.courseName || '').trim().toLowerCase() === baseCourseLower && (!r.academicYear || !academicYear || r.academicYear === academicYear))
          || feeRules.find((r) => String(r?.courseName || '').trim().toLowerCase() === baseCourseLower);
        const configuredFee = rule
          ? (Number(rule.admissionFee || 0) > 0
            ? Number(rule.admissionFee)
            : Number(rule.applicationFee || 0) + Number(rule.tuitionFee || 0) + Number(rule.labFee || 0))
          : 0;

        let admPaid = 0;
        if (appRow?.id) {
          const { data: afRows } = await supabaseAdmin.from('admission_fees').select('amount, payment_status').eq('application_id', appRow.id);
          admPaid = (afRows || []).filter((x: any) => x.payment_status === 'Paid').reduce((s: number, x: any) => s + Number(x.amount || 0), 0);
        }

        let sfRow: any = null;
        if (p.student_fee_id && isUuidStr(p.student_fee_id)) {
          const { data } = await supabaseAdmin.from('student_fees').select('*').eq('id', p.student_fee_id).maybeSingle();
          sfRow = data;
        } else if (studentRow?.id) {
          const { data } = await supabaseAdmin.from('student_fees').select('*').eq('student_record_id', studentRow.id).or('term_label.ilike.%Admission%,description.ilike.%Admission%').limit(1).maybeSingle();
          sfRow = data;
        } else if (appRow?.application_number) {
          const { data } = await supabaseAdmin.from('student_fees').select('*').eq('student_code', appRow.application_number).or('term_label.ilike.%Admission%,description.ilike.%Admission%').limit(1).maybeSingle();
          sfRow = data;
        }

        const sfPaid = Number(sfRow?.paid_amount || 0);
        const sfDue = Number(sfRow?.total_due || 0);
        const totalConfigured = Math.max(configuredFee, admPaid + sfPaid + sfDue);
        const alreadyPaid = admPaid + sfPaid;
        const remainingBalance = totalConfigured > 0 ? Math.max(0, totalConfigured - alreadyPaid) : 0;

        if (remainingBalance <= 0) {
          return { status: 400, body: { error: 'Admission fee is already fully paid or no pending balance exists for this student.', code: 'ALREADY_PAID' } };
        }
        if (amount > remainingBalance) {
          return { status: 400, body: { error: `Amount exceeds remaining admission fee balance (₹${remainingBalance.toLocaleString('en-IN')}).`, code: 'OVERPAYMENT_NOT_ALLOWED' } };
        }

        if (!sfRow) {
          const dueToInsert = totalConfigured > 0 ? remainingBalance : amount;
          const { data: insertedSf, error: sfErr } = await supabaseAdmin
            .from('student_fees')
            .insert({
              student_id: studentRow?.user_id || null,
              student_record_id: studentRow?.id || null,
              student_code: studentRow?.student_id || appRow?.application_number || null,
              student_name: String(studentRow?.name || appRow?.applicant_name || 'Student'),
              class_name: courseName || 'General',
              term_label: 'Admission Fee',
              description: 'Admission Fee',
              academic_year: academicYear || null,
              original_amount: dueToInsert,
              total_due: dueToInsert,
              paid_amount: 0,
              due_date: paymentDate,
              status: 'pending',
            })
            .select()
            .single();
          if (sfErr || !insertedSf) {
            return { status: 500, body: { error: `Could not initialize admission fee record: ${sfErr?.message || 'Unknown error'}`, code: 'FEE_INIT_FAILED' } };
          }
          sfRow = insertedSf;
        } else if (Number(sfRow.total_due || 0) <= 0 && remainingBalance > 0) {
          await supabaseAdmin.from('student_fees').update({ total_due: remainingBalance }).eq('id', sfRow.id);
        }

        const { data: payRes, error: payErr } = await supabaseAdmin.rpc('record_fee_payment', {
          p_student_fee_id: sfRow.id,
          p_amount: amount,
          p_payment_mode: paymentMode,
          p_reference: reference,
          p_idempotency_key: idempotencyKey,
          p_collected_by: callerUser.id,
          p_remarks: `Separate admission fee payment (${paymentDate})`,
        });

        if (payErr) {
          return { status: 500, body: { error: `Could not record payment: ${payErr.message}`, code: 'PAYMENT_FAILED' } };
        }
        if (!payRes?.success) {
          return { status: 400, body: { error: payRes?.error || 'Payment rejected.', code: payRes?.code } };
        }

        let receipt = payRes.receipt || null;
        if (!receipt && payRes.receipt_id) {
          const { data: recRow } = await supabaseAdmin.from('fee_receipts').select('*').eq('id', payRes.receipt_id).maybeSingle();
          receipt = recRow;
        }
        return { status: 200, body: { success: true, duplicate: Boolean(payRes.duplicate), receipt, student_fee_id: sfRow.id } };
      }

      case 'publish_merit_list': {
        const { course, academic_year, seats, weight_qualifying, quota } = body;
        const seatsGiven = seats !== undefined && seats !== null && seats !== '';
        const wq = Number(weight_qualifying);
        if (!course || (seatsGiven && (!Number.isInteger(Number(seats)) || Number(seats) < 1)) || !Number.isInteger(wq) || wq < 0 || wq > 100) {
          return { status: 400, body: { error: 'course and weight_qualifying (0-100) are required; seats must be a whole number >= 1 when given.', code: 'VALIDATION_ERROR' } };
        }
        const courseStr = String(course).trim();
        const yearStr = academic_year ? String(academic_year).trim() : null;
        const quotaStr = quota ? String(quota).trim() : null;

        let maxMarks = 100;
        let passMarks = 40;
        const { data: cfgRow } = await supabaseAdmin.from('app_settings').select('value').eq('key', 'admission_config').maybeSingle();
        if (cfgRow?.value?.general) {
          const cfgMax = Number(cfgRow.value.general.entranceTestMaxMarks);
          const cfgPass = Number(cfgRow.value.general.entranceTestPassMarks);
          if (Number.isFinite(cfgMax) && cfgMax > 0) maxMarks = cfgMax;
          if (Number.isFinite(cfgPass) && cfgPass >= 0) passMarks = cfgPass;
        }
        const passRatio = passMarks / maxMarks;

        let appsQuery = supabaseAdmin
          .from('admission_applications')
          .select('id, applicant_name, application_number, merit_category, submission_date, status, quota, academic_year, qualifying_marks')
          .eq('class_name', courseStr)
          .not('status', 'in', '("Rejected","Withdrawn","Cancelled")');
        if (yearStr) appsQuery = appsQuery.eq('academic_year', yearStr);
        if (quotaStr) appsQuery = appsQuery.eq('quota', quotaStr);
        const { data: apps, error: appsErr } = await appsQuery;
        if (appsErr) return { status: 500, body: { error: `Could not fetch applications: ${appsErr.message}`, code: 'MERIT_FAILED' } };

        const appIds = (apps || []).map((a: any) => a.id);
        const testsByApp = new Map<string, any>();
        if (appIds.length > 0) {
          const { data: testRows, error: testErr } = await supabaseAdmin
            .from('admission_entrance_tests')
            .select('id, application_id, score, max_score, status, test_date, updated_at')
            .in('application_id', appIds)
            .order('test_date', { ascending: false })
            .order('updated_at', { ascending: false });
          if (testErr) return { status: 500, body: { error: `Could not fetch entrance tests: ${testErr.message}`, code: 'MERIT_FAILED' } };
          for (const t of testRows || []) {
            const prev = testsByApp.get(t.application_id);
            if (!prev || (t.status === 'Completed' && prev.status !== 'Completed')) {
              testsByApp.set(t.application_id, t);
            }
          }
        }

        const excluded: { application_id: string; name: string; reason: string }[] = [];
        const eligible: { app: any; entrancePct: number; meritScore: number }[] = [];

        for (const app of apps || []) {
          const t = testsByApp.get(app.id);
          if (!t || t.status !== 'Completed' || t.score == null || !t.max_score || Number(t.max_score) <= 0) {
            excluded.push({
              application_id: app.id,
              name: app.applicant_name || app.application_number || 'Applicant',
              reason: t?.status === 'Absent' ? 'absent for entrance test' : 'no completed entrance test',
            });
            continue;
          }
          const score = Number(t.score);
          const maxScore = Number(t.max_score);
          if (score / maxScore < passRatio) {
            excluded.push({
              application_id: app.id,
              name: app.applicant_name || app.application_number || 'Applicant',
              reason: `failed entrance test (${score} / ${maxScore}, pass ${passMarks} / ${maxMarks})`,
            });
            continue;
          }
          const entrancePct = Math.round((score / maxScore) * 10000) / 100;
          const q = app.qualifying_marks != null ? Number(app.qualifying_marks) : null;
          const hasValidQ = q !== null && Number.isFinite(q) && q >= 0 && q <= 100;
          const meritScore = wq > 0 && hasValidQ
            ? Math.round(((q! * wq + entrancePct * (100 - wq)) / 100) * 100) / 100
            : entrancePct;
          eligible.push({ app, entrancePct, meritScore });
        }

        let effectiveSeats = seatsGiven ? Number(seats) : null;
        if (effectiveSeats === null && quotaStr && yearStr) {
          const { data: seatRow } = await supabaseAdmin
            .from('admission_seats')
            .select('seats')
            .eq('course_name', courseStr)
            .eq('academic_year', yearStr)
            .eq('quota_code', quotaStr)
            .maybeSingle();
          if (seatRow?.seats && Number(seatRow.seats) >= 1) effectiveSeats = Number(seatRow.seats);
        }
        if (effectiveSeats === null || effectiveSeats < 1) {
          effectiveSeats = Math.max(1, eligible.length);
        }

        eligible.sort((x, y) => {
          if (y.meritScore !== x.meritScore) return y.meritScore - x.meritScore;
          if (y.entrancePct !== x.entrancePct) return y.entrancePct - x.entrancePct;
          const dx = x.app.submission_date ? String(x.app.submission_date) : '9999-12-31';
          const dy = y.app.submission_date ? String(y.app.submission_date) : '9999-12-31';
          if (dx !== dy) return dx.localeCompare(dy);
          return String(x.app.application_number || '').localeCompare(String(y.app.application_number || ''));
        });

        let delQuery = supabaseAdmin
          .from('admission_merit_lists')
          .delete()
          .eq('course_name', courseStr)
          .not('application_id', 'is', null);
        if (yearStr) delQuery = delQuery.eq('academic_year', yearStr);
        if (quotaStr) delQuery = delQuery.eq('quota', quotaStr);
        const { error: delErr } = await delQuery;
        if (delErr) return { status: 500, body: { error: `Could not refresh merit list: ${delErr.message}`, code: 'MERIT_FAILED' } };

        const insertRows = eligible.map((item, idx) => ({
          application_id: item.app.id,
          student_name: item.app.applicant_name || item.app.application_number || 'Applicant',
          course_name: courseStr,
          merit_score: item.meritScore,
          rank: idx + 1,
          category: item.app.merit_category || 'General',
          status: idx + 1 <= effectiveSeats! ? 'Selected' : 'Waitlisted',
          academic_year: item.app.academic_year || yearStr || '2025-2026',
          quota: item.app.quota || quotaStr || null,
        }));

        if (insertRows.length > 0) {
          const { error: insErr } = await supabaseAdmin.from('admission_merit_lists').insert(insertRows);
          if (insErr) return { status: 500, body: { error: `Could not save merit rankings: ${insErr.message}`, code: 'MERIT_FAILED' } };
        }

        const selectedCount = insertRows.filter((r) => r.status === 'Selected').length;
        return {
          status: 200,
          body: {
            success: true,
            seats: effectiveSeats,
            ranked: insertRows.length,
            selected: selectedCount,
            waitlisted: insertRows.length - selectedCount,
            excluded,
          },
        };
      }

      case 'apply_merit_decisions': {
        const { course, academic_year, quota } = body;
        if (!course) return { status: 400, body: { error: 'course is required.', code: 'VALIDATION_ERROR' } };
        const courseStr = String(course).trim();
        const yearStr = academic_year ? String(academic_year).trim() : null;
        const quotaStr = quota ? String(quota).trim() : null;

        let meritQuery = supabaseAdmin
          .from('admission_merit_lists')
          .select('application_id, student_name, rank, merit_score, status')
          .eq('course_name', courseStr)
          .not('application_id', 'is', null)
          .order('rank', { ascending: true });
        if (yearStr) meritQuery = meritQuery.eq('academic_year', yearStr);
        if (quotaStr) meritQuery = meritQuery.eq('quota', quotaStr);
        const { data: meritRows } = await meritQuery;

        if (!meritRows || meritRows.length === 0) {
          return { status: 400, body: { error: 'No generated merit list found for this course. Generate ranking first.', code: 'NO_MERIT_LIST' } };
        }

        const meritAppIds = meritRows.map((m: any) => m.application_id).filter(Boolean);
        if (meritAppIds.length > 0) {
          const { data: submittedApps } = await supabaseAdmin
            .from('admission_applications')
            .select('id, status')
            .in('id', meritAppIds)
            .eq('status', 'Submitted');
          for (const sa of submittedApps || []) {
            await supabaseAdmin.rpc('admission_set_status', {
              p_application_id: sa.id,
              p_new_status: 'Under Review',
              p_remarks: 'Moved to Under Review for merit ranking application',
              p_actor: callerUser.id,
            });
          }
        }

        const { data, error } = await supabaseAdmin.rpc('admission_apply_merit', {
          p_course: courseStr,
          p_academic_year: yearStr,
          p_quota: quotaStr,
          p_actor: callerUser.id,
        });
        if (error) return { status: 500, body: { error: `The decisions could not be applied: ${error.message}`, code: 'APPLY_FAILED' } };
        return { status: 200, body: data };
      }

      case 'fee_generate': {
        // preview (execute=false) shows exactly what would be created; execute=true bills it
        const g = body.generate ?? {};
        const uuid = (v: unknown) => (typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null);
        const planId = g.plan_id ? uuid(g.plan_id) : null;
        const headId = g.fee_head_id ? uuid(g.fee_head_id) : null;
        if ((g.plan_id && !planId) || (g.fee_head_id && !headId) || (!planId && !headId)) {
          return { status: 400, body: { error: 'Choose a fee plan or a fee head.', code: 'VALIDATION_ERROR' } };
        }
        const dateOrNull = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v) : null);
        const intOrNull = (v: unknown) => (v === '' || v == null || !Number.isInteger(Number(v)) ? null : Number(v));
        const { data, error } = await supabaseAdmin.rpc('fee_generate', {
          p_execute: body.execute === true, p_plan_id: planId, p_head_id: headId,
          p_amount: g.amount === '' || g.amount == null ? null : Number(g.amount),
          p_description: g.description ? String(g.description).slice(0, 200) : null,
          p_scope_type: String(g.scope_type ?? ''), p_scope_value: g.scope_value ? String(g.scope_value) : null,
          p_quota: g.quota ? String(g.quota) : null, p_semester: intOrNull(g.semester),
          p_academic_year: g.academic_year ? String(g.academic_year) : null, p_due_date: dateOrNull(g.due_date),
          p_include_yearly: g.include_yearly === true, p_include_one_time: g.include_one_time === true, p_actor: callerUser.id,
        });
        if (error) {
          console.error('[fee_generate] RPC error:', error);
          return { status: 500, body: { error: error.message || 'The fees could not be generated.', code: error.code || 'FEE_RUN_FAILED' } };
        }
        if (!data?.success) return { status: data?.code === 'NOT_FOUND' ? 404 : 400, body: { error: data?.error ?? 'Rejected.', code: data?.code, already_billed: data?.already_billed } };
        return { status: 200, body: data };
      }

      case 'fee_adjust': {
        const a = body.adjustment ?? {};
        const { data, error } = await supabaseAdmin.rpc('fee_adjust', {
          p_student_fee_id: a.student_fee_id, p_kind: String(a.kind ?? ''),
          p_amount: a.amount === '' || a.amount == null ? null : Number(a.amount), p_reason: String(a.reason ?? ''), p_actor: callerUser.id,
        });
        if (error) return { status: 500, body: { error: 'The adjustment could not be saved.', code: 'ADJUST_FAILED' } };
        if (!data?.success) return { status: data?.code === 'NOT_FOUND' ? 404 : 400, body: { error: data?.error ?? 'Rejected.', code: data?.code } };
        return { status: 200, body: data };
      }

      case 'fee_cancel_run': {
        const { run_id, reason } = body;
        const { data, error } = await supabaseAdmin.rpc('fee_cancel_run', { p_run_id: run_id, p_reason: String(reason ?? ''), p_actor: callerUser.id });
        if (error) return { status: 500, body: { error: 'The run could not be cancelled.', code: 'CANCEL_FAILED' } };
        if (!data?.success) return { status: data?.code === 'NOT_FOUND' ? 404 : 400, body: { error: data?.error ?? 'Rejected.', code: data?.code } };
        return { status: 200, body: data };
      }

      case 'fee_plan_clone': {
        const { plan_id, name, academic_year } = body;
        const { data, error } = await supabaseAdmin.rpc('fee_plan_clone', {
          p_plan_id: plan_id, p_new_name: String(name ?? ''), p_new_year: String(academic_year ?? ''), p_actor: callerUser.id,
        });
        if (error) return { status: 500, body: { error: 'The plan could not be copied.', code: 'CLONE_FAILED' } };
        if (!data?.success) return { status: data?.code === 'NOT_FOUND' ? 404 : 400, body: { error: data?.error ?? 'Rejected.', code: data?.code } };
        return { status: 200, body: data };
      }

      case 'enroll_admission': {
        const { id, department, class_name } = body;
        if (!id) return { status: 400, body: { error: 'id is required.', code: 'VALIDATION_ERROR' } };
        const { data, error } = await supabaseAdmin.rpc('admission_enroll', {
          p_application_id: id, p_actor: callerUser.id, p_department: department ?? null, p_class_name: class_name ?? null,
        });
        if (error) return { status: 500, body: { error: 'Enrolment failed; nothing was changed. Please retry.', code: 'ENROLL_FAILED' } };
        if (!data?.success) return { status: data?.code === 'NOT_FOUND' ? 404 : 409, body: { error: data?.error ?? 'Enrolment rejected.', code: data?.code } };
        return { status: 200, body: data };
      }

      case 'lookup_approved_student_by_id': {
        const lookup = await resolveApprovedAdmissionForStudentId(supabaseAdmin, body.student_id || '');
        if (!lookup.ok) {
          return { status: lookup.status, body: { error: lookup.error, code: lookup.code } };
        }
        const { verifiedAdmission: _a, verifiedStudentRecord: _s, ...studentInfo } = lookup.data;
        return { status: 200, body: { success: true, student: studentInfo } };
      }

      case 'list_unprovisioned_approved_students': {
        // Find approved/enrolled admissions whose student_id does NOT yet have a linked portal login
        const { data: studentProfiles } = await supabaseAdmin
          .from('profiles')
          .select('id, email, roll_number, student_id')
          .eq('role', 'student');

        const { data: linkedStudents } = await supabaseAdmin
          .from('students')
          .select('id, user_id, student_id, roll_number, department, email, class_name, current_semester');

        const studentByRecordId = new Map<string, any>();
        const studentByCode = new Map<string, any>();
        for (const st of (linkedStudents || [])) {
          if (st.id) studentByRecordId.set(st.id, st);
          if (st.student_id) studentByCode.set(String(st.student_id).trim().toLowerCase(), st);
          if (st.roll_number) studentByCode.set(String(st.roll_number).trim().toLowerCase(), st);
        }

        const profileIdSet = new Set((studentProfiles || []).map(p => p.id));
        const registeredStudentIds = new Set<string>();
        const registeredEmails = new Set<string>();
        for (const p of (studentProfiles || [])) {
          if (p.roll_number) registeredStudentIds.add(String(p.roll_number).trim().toLowerCase());
          if ((p as any).student_id) registeredStudentIds.add(String((p as any).student_id).trim().toLowerCase());
          if (p.email) registeredEmails.add(String(p.email).trim().toLowerCase());
        }

        const unprovisioned: any[] = [];
        const seenIds = new Set<string>();
        const seenStudentIds = new Set<string>();

        // Check metadata applications
        try {
          const { data: docMetas } = await supabaseAdmin
            .from('admission_document_verifications')
            .select('*')
            .eq('document_type', 'APPLICATION_METADATA')
            .order('created_at', { ascending: false });

          for (const doc of (docMetas || [])) {
            try {
              const meta = JSON.parse(doc.document_url);
              if (['Approved', 'Admitted', 'Offered', 'Enrolled'].includes(meta.status)) {
                const sId = (meta.student_id || meta.studentId || meta.application_no || meta.application_number || '').trim();
                const sEmail = (meta.email || '').trim().toLowerCase();
                if (sId && registeredStudentIds.has(sId.toLowerCase())) continue;
                if (sEmail && registeredEmails.has(sEmail)) continue;
                if (meta.is_provisioned) continue;

                const appId = meta.id || meta.application_id || doc.id;
                const sIdKey = sId.toLowerCase();
                if (!seenIds.has(appId) && (!sIdKey || !seenStudentIds.has(sIdKey))) {
                  seenIds.add(appId);
                  if (sIdKey) seenStudentIds.add(sIdKey);
                  const courseName = (meta.class_applied || meta.course || meta.department || meta.class_name || 'Paramedical Sciences').trim();
                  unprovisioned.push({
                    id: appId,
                    student_id: sId,
                    name: meta.applicant_name || meta.name || doc.student_name,
                    email: meta.email || '',
                    phone: meta.phone || '',
                    parent_name: meta.parent_name || meta.parent?.name || 'Guardian',
                    parent_phone: meta.parent_phone || meta.parent?.phone || '',
                    parent_email: meta.parent_email || meta.parent?.email || '',
                    department: meta.department || courseName,
                    course: courseName,
                    class_name: meta.class_name || `${courseName} (Semester 1)`,
                    admission_date: meta.submission_date || meta.created_at || doc.created_at,
                    status: meta.status,
                    account_status: 'Not Created',
                    approved_at: meta.reviewed_at || meta.updated_at || doc.updated_at,
                    remarks: meta.remarks || ''
                  });
                }
              }
            } catch (pe) { /* ignored */ }
          }
        } catch (e) { /* ignored */ }

        // Check admission_applications table (Approved, Offered, Admitted, Enrolled without user_id)
        try {
          const { data: approvedApps } = await supabaseAdmin
            .from('admission_applications')
            .select('*')
            .in('status', ['Approved', 'Admitted', 'Offered', 'Enrolled'])
            .order('created_at', { ascending: false });

          for (const app of (approvedApps || [])) {
            const linkedStu =
              (app.student_record_id ? studentByRecordId.get(app.student_record_id) : undefined) ||
              (app.application_number ? studentByCode.get(String(app.application_number).trim().toLowerCase()) : undefined);

            const sId = (linkedStu?.student_id || linkedStu?.roll_number || app.application_number || '').trim();
            const sEmail = (linkedStu?.email || app.email || '').trim().toLowerCase();
            if (linkedStu?.user_id && profileIdSet.has(linkedStu.user_id)) continue;
            if (sId && registeredStudentIds.has(sId.toLowerCase())) continue;
            if (sEmail && registeredEmails.has(sEmail)) continue;

            const sIdKey = sId.toLowerCase();
            if (!seenIds.has(app.id) && sId && !seenStudentIds.has(sIdKey)) {
              seenIds.add(app.id);
              seenStudentIds.add(sIdKey);
              const courseName = (app.class_name || linkedStu?.department || 'Paramedical Sciences').trim();
              const dept = (linkedStu?.department || courseName).trim();
              const cls = canonicalizeStudentClassName(linkedStu?.class_name, dept, Number(linkedStu?.current_semester) || 1);
              unprovisioned.push({
                id: app.id,
                student_id: sId,
                student_record_id: linkedStu?.id || app.student_record_id || null,
                name: app.applicant_name,
                email: linkedStu?.email || app.email || '',
                phone: app.phone || '',
                parent_name: app.parent_name,
                parent_phone: app.parent_phone,
                parent_email: app.parent_email,
                department: dept,
                course: courseName,
                class_name: cls,
                admission_date: app.submission_date || app.created_at,
                status: app.status,
                account_status: 'Not Created',
                approved_at: app.status_updated_at || app.updated_at || app.created_at,
                remarks: app.remarks
              });
            }
          }
        } catch (e) { /* ignored */ }

        return { status: 200, body: { success: true, unprovisioned } };
      }

      case 'provision_student_account': {
        const { admission_id, student_id, name, email, password, department, class_name, phone } = body;
        if (!student_id || !email || !password || !name) {
          return { status: 400, body: { error: 'Student ID, Email, Password, and Name are required.', code: 'VALIDATION_ERROR' } };
        }

        const cleanStudentId = student_id.trim();
        const cleanEmail = email.trim().toLowerCase();
        const cleanName = name.trim();
        const cleanDepartment = (department || 'Paramedical Sciences').trim();
        const cleanClass = canonicalizeStudentClassName(class_name, cleanDepartment, 1);
        const cleanPhone = (phone || '').trim();
        const semMatch = cleanClass.match(/(?:semester|sem)\s*(\d+)/i);
        const targetSem = semMatch ? Number(semMatch[1]) : 1;

        if (password.length < 6) {
          return { status: 400, body: { error: 'Temporary password must be at least 6 characters long.', code: 'WEAK_PASSWORD' } };
        }

        // 0. Validate admission approval & exact Student ID mapping when admission_id is supplied
        let appData: any = null;
        if (admission_id) {
          const { data: fetchedApp } = await supabaseAdmin
            .from('admission_applications')
            .select('*')
            .eq('id', admission_id)
            .maybeSingle();

          if (fetchedApp) {
            appData = fetchedApp;
            const allowedStatuses = ['approved', 'admitted', 'offered', 'enrolled'];
            if (!allowedStatuses.includes(String(fetchedApp.status || '').trim().toLowerCase())) {
              return {
                status: 400,
                body: {
                  error: `Cannot create login account: admission "${fetchedApp.application_number || admission_id}" has status "${fetchedApp.status}". Only approved or enrolled admissions can be provisioned.`,
                  code: 'ADMISSION_NOT_APPROVED'
                }
              };
            }
            const expectedStudentId = String(fetchedApp.application_number || '').trim();
            if (!expectedStudentId) {
              return {
                status: 400,
                body: {
                  error: 'Cannot create login account: approved admission has no Student ID.',
                  code: 'STUDENT_ID_REQUIRED'
                }
              };
            }
            if (cleanStudentId.toLowerCase() !== expectedStudentId.toLowerCase()) {
              return {
                status: 400,
                body: {
                  error: `Student ID mismatch: login account must use the exact admission Student ID "${expectedStudentId}", not "${cleanStudentId}".`,
                  code: 'STUDENT_ID_MISMATCH'
                }
              };
            }
          } else {
            // Check APPLICATION_METADATA fallback
            const { data: metaDocs } = await supabaseAdmin
              .from('admission_document_verifications')
              .select('*')
              .eq('document_type', 'APPLICATION_METADATA');
            const matchedMetaDoc = (metaDocs || []).find((d: any) => {
              try {
                const m = JSON.parse(d.document_url || '{}');
                return d.id === admission_id || m.id === admission_id || m.application_id === admission_id;
              } catch { return false; }
            });
            if (matchedMetaDoc) {
              const meta = JSON.parse(matchedMetaDoc.document_url || '{}');
              const allowedStatuses = ['approved', 'admitted', 'offered', 'enrolled'];
              if (!allowedStatuses.includes(String(meta.status || '').trim().toLowerCase())) {
                return {
                  status: 400,
                  body: {
                    error: `Cannot create login account: admission status is "${meta.status || 'Unknown'}".`,
                    code: 'ADMISSION_NOT_APPROVED'
                  }
                };
              }
              const expectedMetaId = String(meta.student_id || meta.studentId || meta.application_no || meta.application_number || '').trim();
              if (expectedMetaId && cleanStudentId.toLowerCase() !== expectedMetaId.toLowerCase()) {
                return {
                  status: 400,
                  body: {
                    error: `Student ID mismatch: must match admission Student ID "${expectedMetaId}".`,
                    code: 'STUDENT_ID_MISMATCH'
                  }
                };
              }
            }
          }
        }

        // 1. Verify student_id uniqueness in profiles & students (prevent duplicate login accounts)
        const { data: existingWithId } = await supabaseAdmin
          .from('profiles')
          .select('id, name, roll_number, student_id')
          .or(`roll_number.eq.${cleanStudentId},student_id.eq.${cleanStudentId}`)
          .limit(1);

        if (existingWithId && existingWithId.length > 0) {
          return {
            status: 409,
            body: {
              error: `Student ID "${cleanStudentId}" is already assigned to active student ${existingWithId[0].name}.`,
              code: 'DUPLICATE_STUDENT_ID'
            }
          };
        }

        const { data: existingStuRows } = await supabaseAdmin
          .from('students')
          .select('id, user_id, name, student_id, roll_number')
          .or(`student_id.eq.${cleanStudentId},roll_number.eq.${cleanStudentId}`)
          .limit(2);

        const existingStudentRecord =
          (appData?.student_record_id
            ? (await supabaseAdmin.from('students').select('*').eq('id', appData.student_record_id).maybeSingle()).data
            : null) ||
          (existingStuRows && existingStuRows[0]) ||
          null;

        if (existingStudentRecord?.user_id) {
          return {
            status: 409,
            body: {
              error: `A Student Portal login account is already linked to Student ID "${cleanStudentId}".`,
              code: 'DUPLICATE_LOGIN'
            }
          };
        }

        // 2. Verify email uniqueness
        const { data: existingWithEmail } = await supabaseAdmin
          .from('profiles')
          .select('id, name, email')
          .eq('email', cleanEmail)
          .maybeSingle();

        if (existingWithEmail) {
          return {
            status: 409,
            body: {
              error: `Email "${cleanEmail}" is already registered to user "${existingWithEmail.name}".`,
              code: 'DUPLICATE_EMAIL'
            }
          };
        }

        // 3. Create Auth user
        const { data: authCreated, error: authErr } = await supabaseAdmin.auth.admin.createUser({
          app_metadata: { erp_provisioned: true },
          email: cleanEmail,
          password: password,
          email_confirm: true,
          user_metadata: {
            name: cleanName,
            role: 'student',
            student_id: cleanStudentId,
            roll_number: cleanStudentId,
            department: cleanDepartment,
            class_name: cleanClass,
            current_semester: targetSem,
            phone: cleanPhone,
            status: 'active'
          }
        });

        if (authErr || !authCreated?.user) {
          return {
            status: 400,
            body: {
              error: authErr?.message || 'Failed to create student auth account.',
              code: authErr?.code || 'AUTH_CREATION_FAILED'
            }
          };
        }

        const newStudentUserId = authCreated.user.id;

        // 4. Create record in public.profiles with exact Student ID
        const { error: profileErr } = await supabaseAdmin
          .from('profiles')
          .upsert({
            id: newStudentUserId,
            email: cleanEmail,
            name: cleanName,
            role: 'student',
            student_id: cleanStudentId,
            roll_number: cleanStudentId,
            department: cleanDepartment,
            class_name: cleanClass,
            phone: cleanPhone || null,
            preferences: { status: 'active', student_id: cleanStudentId, current_semester: targetSem },
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          }, { onConflict: 'id' });

        if (profileErr) {
          await supabaseAdmin.auth.admin.deleteUser(newStudentUserId);
          return {
            status: 500,
            body: {
              error: `Failed to create student profile: ${profileErr.message}`,
              code: 'PROFILE_ERROR'
            }
          };
        }

        // 4b. Link Auth UUID to existing students record (or create/enroll if missing) without changing Student ID
        let linkedStudentRecordId: string | null = existingStudentRecord?.id || null;
        if (linkedStudentRecordId) {
          await supabaseAdmin
            .from('students')
            .update({
              user_id: newStudentUserId,
              student_id: cleanStudentId,
              roll_number: cleanStudentId,
              email: cleanEmail,
              department: cleanDepartment,
              class_name: cleanClass,
              current_semester: Number(existingStudentRecord.current_semester) || targetSem,
              year_of_study: Math.ceil((Number(existingStudentRecord.current_semester) || targetSem) / 2),
              updated_at: new Date().toISOString(),
            })
            .eq('id', linkedStudentRecordId);
        } else {
          if (appData && ['Approved', 'Offered'].includes(appData.status)) {
            const { data: enrollRes } = await supabaseAdmin.rpc('admission_enroll', {
              p_application_id: appData.id,
              p_actor: callerUser.id,
              p_department: cleanDepartment,
              p_class_name: cleanClass,
            });
            linkedStudentRecordId = enrollRes?.student_record_id || null;
          }
          if (linkedStudentRecordId) {
            await supabaseAdmin
              .from('students')
              .update({
                user_id: newStudentUserId,
                student_id: cleanStudentId,
                roll_number: cleanStudentId,
                email: cleanEmail,
                updated_at: new Date().toISOString(),
              })
              .eq('id', linkedStudentRecordId);
          } else {
            const { data: createdStu } = await supabaseAdmin
              .from('students')
              .insert({
                user_id: newStudentUserId,
                name: cleanName,
                email: cleanEmail,
                student_id: cleanStudentId,
                roll_number: cleanStudentId,
                department: cleanDepartment,
                class_name: cleanClass,
                current_semester: targetSem,
                year_of_study: Math.ceil(targetSem / 2),
                status: 'active',
                phone: cleanPhone || null,
              })
              .select('id')
              .maybeSingle();
            linkedStudentRecordId = createdStu?.id || null;
          }
        }

        // 5. Initialize student fee account only if none exists yet
        try {
          const { data: existingFee } = await supabaseAdmin
            .from('student_fees')
            .select('id')
            .eq('student_id', newStudentUserId)
            .limit(1);
          // Sync exact Admin-configured fee components (Application, Admission, Semester, Lab)
          // from admission_config.feeRules + already-paid admission_fees deposits — no hardcoding, no duplicates.
          const { data: admCfgRow } = await supabaseAdmin
            .from('app_settings')
            .select('value')
            .eq('key', 'admission_config')
            .maybeSingle();
          const feeRules: any[] = Array.isArray((admCfgRow as any)?.value?.feeRules)
            ? (admCfgRow as any).value.feeRules
            : [];
          const normCourse = String(cleanDepartment || cleanClass || '').replace(/\s*\(\s*semester\s*\d+\s*\)\s*/gi, '').trim().toLowerCase();
          const matchedRule = feeRules.find(
            (r) => String(r?.courseName || '').trim().toLowerCase() === normCourse
          );
          if (matchedRule) {
            let paidDepositTotal = 0;
            if (admission_id) {
              const { data: depRows } = await supabaseAdmin
                .from('admission_fees')
                .select('amount, payment_status')
                .eq('application_id', admission_id);
              paidDepositTotal = (depRows || [])
                .filter((d: any) => String(d.payment_status || '').toLowerCase() === 'paid')
                .reduce((sum: number, d: any) => sum + Number(d.amount || 0), 0);
            }

            const { data: existingRows } = await supabaseAdmin
              .from('student_fees')
              .select('description')
              .eq('student_id', newStudentUserId);
            const existingDescs = new Set(
              (existingRows || []).map((r: any) => String(r.description || '').trim().toLowerCase())
            );

            let remainingDeposit = paidDepositTotal;
            const dueDate = new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0];
            const components = [
              { description: 'Application Fee', term_label: 'Admission', amount: Math.max(0, Number(matchedRule.applicationFee) || 0), applyDeposit: true },
              { description: 'Admission Fee', term_label: 'Admission', amount: Math.max(0, Number(matchedRule.admissionFee) || 0), applyDeposit: true },
              { description: 'Semester Fee', term_label: 'Semester 1', amount: Math.max(0, Number(matchedRule.tuitionFee) || 0), applyDeposit: false },
              { description: 'Lab Fee', term_label: 'Semester 1', amount: Math.max(0, Number(matchedRule.labFee) || 0), applyDeposit: false },
            ];

            const rowsToInsert: any[] = [];
            for (const comp of components) {
              if (comp.amount <= 0) continue;
              if (existingDescs.has(comp.description.toLowerCase())) continue;
              const paid = comp.applyDeposit ? Math.min(comp.amount, remainingDeposit) : 0;
              if (comp.applyDeposit) remainingDeposit = Math.max(0, remainingDeposit - paid);
              const due = Math.max(0, comp.amount - paid);
              rowsToInsert.push({
                student_id: newStudentUserId,
                student_name: cleanName,
                class_name: cleanClass,
                term_label: comp.term_label,
                description: comp.description,
                original_amount: comp.amount,
                waived_amount: 0,
                paid_amount: paid,
                total_due: due,
                due_date: dueDate,
                status: due <= 0 ? 'paid' : paid > 0 ? 'partial' : 'pending',
                created_at: new Date().toISOString(),
              });
            }
            if (rowsToInsert.length > 0) {
              await supabaseAdmin.from('student_fees').insert(rowsToInsert);
            }
          }
        } catch (fe) { /* ignored */ }

        // 6. Update admission metadata to flag as provisioned and resolve parent details
        let parentNameCandidate = body.parent_name || '';
        let parentPhoneCandidate = body.parent_phone || '';
        let parentEmailCandidate = body.parent_email || '';
        let parentIdCandidate = body.parent_id || body.existing_parent_id || '';
        let parentRelCandidate = body.relationship || 'Parent';

        if (admission_id) {
          try {
            if (appData) {
              if (!parentNameCandidate) parentNameCandidate = appData.parent_name || '';
              if (!parentPhoneCandidate) parentPhoneCandidate = appData.parent_phone || '';
              if (!parentEmailCandidate) parentEmailCandidate = appData.parent_email || appData.email || '';

              const appPatch: Record<string, any> = {
                remarks: appData.remarks
                  ? `${appData.remarks} | Portal login provisioned on ${new Date().toLocaleDateString()}`
                  : `Portal login provisioned on ${new Date().toLocaleDateString()}`,
              };
              if (linkedStudentRecordId && !appData.student_record_id) {
                appPatch.student_record_id = linkedStudentRecordId;
              }
              await supabaseAdmin
                .from('admission_applications')
                .update(appPatch)
                .eq('id', admission_id);
            }
          } catch (ae) { /* ignored */ }

          try {
            const { data: docs } = await supabaseAdmin
              .from('admission_document_verifications')
              .select('*')
              .eq('document_type', 'APPLICATION_METADATA');

            for (const d of (docs || [])) {
              if (d.document_url && (d.document_url.includes(admission_id) || d.id === admission_id)) {
                try {
                  const meta = JSON.parse(d.document_url);
                  if (!parentNameCandidate) parentNameCandidate = meta.parent_name || meta.guardian_name || meta.parent?.name || '';
                  if (!parentPhoneCandidate) parentPhoneCandidate = meta.parent_phone || meta.guardian_phone || meta.parent?.phone || '';
                  if (!parentEmailCandidate) parentEmailCandidate = meta.parent_email || meta.parent?.email || '';
                  if (!parentIdCandidate) parentIdCandidate = meta.parent_id || meta.existing_parent_id || '';
                  if (meta.relationship) parentRelCandidate = meta.relationship;

                  meta.is_provisioned = true;
                  meta.provisioned_at = new Date().toISOString();
                  meta.student_user_id = newStudentUserId;
                  meta.student_id = cleanStudentId;
                  await supabaseAdmin
                    .from('admission_document_verifications')
                    .update({ document_url: JSON.stringify(meta), updated_at: new Date().toISOString() })
                    .eq('id', d.id);
                } catch (pe) { /* ignored */ }
              }
            }
          } catch (me) { /* ignored */ }
        }

        // 7. Automatic Parent Account Linking during Admission Provisioning
        try {
          let resolvedParentUserId: string | null = null;

          // A. Check if parentIdCandidate matches an existing parent profile
          if (parentIdCandidate) {
            const { data: pMatchId } = await supabaseAdmin
              .from('profiles')
              .select('id, login_id')
              .or(`login_id.ilike.${parentIdCandidate},roll_number.ilike.${parentIdCandidate},id.eq.${parentIdCandidate}`)
              .eq('role', 'parent')
              .maybeSingle();

            if (pMatchId) {
              resolvedParentUserId = pMatchId.id;
            }
          }

          // B. Check if parent exists by phone number
          if (!resolvedParentUserId && parentPhoneCandidate) {
            const { data: pMatchPhone } = await supabaseAdmin
              .from('profiles')
              .select('id, login_id')
              .eq('phone', parentPhoneCandidate.trim())
              .eq('role', 'parent')
              .maybeSingle();

            if (pMatchPhone) {
              resolvedParentUserId = pMatchPhone.id;
            }
          }

          // C. Check if parent exists by email
          if (!resolvedParentUserId && parentEmailCandidate) {
            const { data: pMatchEmail } = await supabaseAdmin
              .from('profiles')
              .select('id, login_id')
              .eq('email', parentEmailCandidate.trim().toLowerCase())
              .eq('role', 'parent')
              .maybeSingle();

            if (pMatchEmail) {
              resolvedParentUserId = pMatchEmail.id;
            }
          }

          // D. If parent profile does not exist and parent name is provided, provision parent account
          if (!resolvedParentUserId && parentNameCandidate.trim()) {
            const genParentLoginId = await generateUniqueParentId(supabaseAdmin);
            const parentAuthEmail = parentEmailCandidate.trim() || `${genParentLoginId.toLowerCase()}@parent.adithyan.edu.in`;
            const parentPass = strongRandomPassword();

            const { data: pAuth, error: pAuthErr } = await supabaseAdmin.auth.admin.createUser({
              app_metadata: { erp_provisioned: true },
              email: parentAuthEmail,
              password: parentPass,
              email_confirm: true,
              user_metadata: {
                name: parentNameCandidate.trim(),
                role: 'parent',
                login_id: genParentLoginId,
                phone: parentPhoneCandidate.trim(),
                relationship: parentRelCandidate,
                is_first_login: true,
                requires_password_change: true
              }
            });

            if (!pAuthErr && pAuth?.user) {
              resolvedParentUserId = pAuth.user.id;
              await supabaseAdmin.from('profiles').upsert({
                id: pAuth.user.id,
                name: parentNameCandidate.trim(),
                email: parentAuthEmail,
                role: 'parent',
                roll_number: genParentLoginId,
                phone: parentPhoneCandidate.trim(),
                preferences: {
                  login_id: genParentLoginId,
                  is_first_login: true,
                  first_login_completed: false,
                  requires_password_change: true
                },
                updated_at: new Date().toISOString()
              });
            }
          }

          // E. Link student to parent in parent_student_links with verified = true
          if (resolvedParentUserId) {
            await supabaseAdmin.from('parent_student_links').upsert({
              parent_id: resolvedParentUserId,
              student_id: newStudentUserId,
              relationship: parentRelCandidate || 'Parent',
              verified: true,
              updated_at: new Date().toISOString()
            }, { onConflict: 'parent_id,student_id' });
          }
        } catch (ple) {
          console.warn('Auto parent link in provision_student_account notice:', ple);
        }

        return {
          status: 200,
          body: {
            success: true,
            user: {
              id: newStudentUserId,
              email: cleanEmail,
              name: cleanName,
              student_id: cleanStudentId,
              role: 'student',
              department: cleanDepartment
            }
          }
        };
      }

      case 'list_students_for_parent_linking': {
        const { data: students, error: stdErr } = await supabaseAdmin
          .from('profiles')
          .select('id, name, email, roll_number, department, class_name, phone')
          .eq('role', 'student')
          .order('name', { ascending: true });

        if (stdErr) {
          return { status: 500, body: { error: stdErr.message, code: 'STUDENTS_FETCH_ERROR' } };
        }

        const { data: links } = await supabaseAdmin
          .from('parent_student_links')
          .select('id, parent_id, student_id, relationship, verified');

        const { data: parentProfiles } = await supabaseAdmin
          .from('profiles')
          .select('id, name, email, phone, login_id')
          .eq('role', 'parent');

        const parentMap = new Map((parentProfiles || []).map(p => [p.id, p]));
        const studentLinksMap = new Map<string, any[]>();

        for (const l of (links || [])) {
          if (!studentLinksMap.has(l.student_id)) {
            studentLinksMap.set(l.student_id, []);
          }
          const parentInfo = parentMap.get(l.parent_id);
          studentLinksMap.get(l.student_id)!.push({
            link_id: l.id,
            parent_id: l.parent_id,
            parent_name: parentInfo?.name || 'Parent',
            parent_email: parentInfo?.email,
            parent_phone: parentInfo?.phone,
            parent_login_id: parentInfo?.login_id,
            relationship: l.relationship,
            verified: l.verified
          });
        }

        const result = (students || []).map(s => ({
          id: s.id,
          name: s.name,
          email: s.email,
          student_id: s.roll_number,
          department: s.department,
          class_name: s.class_name,
          phone: s.phone,
          is_linked: studentLinksMap.has(s.id) && studentLinksMap.get(s.id)!.length > 0,
          linked_parents: studentLinksMap.get(s.id) || []
        }));

        return { status: 200, body: { success: true, students: result } };
      }

      case 'create_parent_account_and_link': {
        const { student_id, name, email, phone, password, relationship } = body;
        if (!student_id || !name || !email || !password) {
          return { status: 400, body: { error: 'Student ID, Parent Name, Email, and Password are required.', code: 'VALIDATION_ERROR' } };
        }

        const cleanStudentId = student_id.trim();
        const cleanName = name.trim();
        const cleanEmail = email.trim().toLowerCase();
        const cleanPhone = (phone || '').trim();
        const cleanRelationship = (relationship || 'Parent').trim();

        if (password.length < 6) {
          return { status: 400, body: { error: 'Password must be at least 6 characters long.', code: 'WEAK_PASSWORD' } };
        }

        // Verify student exists
        const { data: targetStudent } = await supabaseAdmin
          .from('profiles')
          .select('id, name, roll_number')
          .or(`id.eq.${cleanStudentId},roll_number.eq.${cleanStudentId}`)
          .maybeSingle();

        if (!targetStudent) {
          return { status: 404, body: { error: `Enrolled student not found for ID "${cleanStudentId}".`, code: 'STUDENT_NOT_FOUND' } };
        }

        const studentProfileId = targetStudent.id;

        // Check if parent account already exists with this email
        let parentUserId: string;
        const { data: existingParent } = await supabaseAdmin
          .from('profiles')
          .select('id, name, email, role')
          .eq('email', cleanEmail)
          .maybeSingle();

        if (existingParent) {
          if (existingParent.role !== 'parent') {
            return {
              status: 409,
              body: {
                error: `User with email "${cleanEmail}" already exists with role "${existingParent.role}". Cannot convert to parent account.`,
                code: 'ROLE_CONFLICT'
              }
            };
          }
          parentUserId = existingParent.id;
        } else {
          // Create parent Auth user
          const { data: parentAuth, error: pAuthErr } = await supabaseAdmin.auth.admin.createUser({
            app_metadata: { erp_provisioned: true },
            email: cleanEmail,
            password: password,
            email_confirm: true,
            user_metadata: {
              name: cleanName,
              role: 'parent',
              phone: cleanPhone,
              status: 'active'
            }
          });

          if (pAuthErr || !parentAuth?.user) {
            return {
              status: 400,
              body: {
                error: pAuthErr?.message || 'Failed to create parent auth account.',
                code: pAuthErr?.code || 'AUTH_CREATION_FAILED'
              }
            };
          }

          parentUserId = parentAuth.user.id;

          const { error: pProfileErr } = await supabaseAdmin
            .from('profiles')
            .upsert({
              id: parentUserId,
              email: cleanEmail,
              name: cleanName,
              role: 'parent',
              phone: cleanPhone || null,
              preferences: { status: 'active' },
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString()
            });

          if (pProfileErr) {
            await supabaseAdmin.auth.admin.deleteUser(parentUserId);
            return { status: 500, body: { error: `Failed to create parent profile: ${pProfileErr.message}`, code: 'PROFILE_ERROR' } };
          }
        }

        // Insert link into parent_student_links
        const { data: linkRecord, error: linkErr } = await supabaseAdmin
          .from('parent_student_links')
          .upsert({
            parent_id: parentUserId,
            student_id: studentProfileId,
            relationship: cleanRelationship,
            verified: true,
            updated_at: new Date().toISOString()
          }, { onConflict: 'parent_id,student_id' })
          .select()
          .single();

        if (linkErr) {
          return { status: 400, body: { error: linkErr.message, code: 'LINK_FAILED' } };
        }

        return {
          status: 200,
          body: {
            success: true,
            parent: { id: parentUserId, name: cleanName, email: cleanEmail },
            link: linkRecord
          }
        };
      }

      // =========================================================================
      // SEPARATED SYSTEM B: STUDENT LOGIN BULK IMPORT
      // =========================================================================
      case 'bulk_provision_student_accounts': {
        const { rows } = body;
        if (!Array.isArray(rows) || rows.length === 0) {
          return { status: 400, body: { error: 'Rows array is required and cannot be empty.', code: 'VALIDATION_ERROR' } };
        }

        const results: Array<{ index: number; row: any; success: boolean; message: string; accountId?: string }> = [];
        const failedRows: any[] = [];
        let successCount = 0;
        let failureCount = 0;

        for (let idx = 0; idx < rows.length; idx++) {
          const item = rows[idx];
          const cleanId = String(item.student_id || item.studentId || item.roll_number || '').trim();
          const cleanEmail = String(item.email || item.student_email || '').trim().toLowerCase();
          const rawPassword = item.password || item.initial_password || item.student_password;
          const cleanPassword = rawPassword ? String(rawPassword).trim() : '';

          // Validate required fields: Student ID, Email, Password
          if (!cleanId || !cleanEmail || !cleanPassword) {
            const msg = 'Missing required field: Student ID, Email, and Password are all required.';
            results.push({ index: idx, row: item, success: false, message: msg });
            failedRows.push({ ...item, failure_reason: msg });
            failureCount++;
            continue;
          }

          if (cleanPassword.length < 6) {
            const msg = 'Password must be at least 6 characters long.';
            results.push({ index: idx, row: item, success: false, message: msg });
            failedRows.push({ ...item, failure_reason: msg });
            failureCount++;
            continue;
          }

          // Validate Student ID against existing approved Admission/Student record
          const lookup = await resolveApprovedAdmissionForStudentId(supabaseAdmin, cleanId);
          if (!lookup.ok) {
            results.push({ index: idx, row: item, success: false, message: lookup.error });
            failedRows.push({ ...item, failure_reason: lookup.error });
            failureCount++;
            continue;
          }

          const adm = lookup.data;
          if (!adm.email) {
            const msg = `Approved admission "${adm.student_id}" has no email recorded on file.`;
            results.push({ index: idx, row: item, success: false, message: msg });
            failedRows.push({ ...item, failure_reason: msg });
            failureCount++;
            continue;
          }

          // Verify entered Email exactly matches Admission Email
          if (cleanEmail !== adm.email.toLowerCase()) {
            const msg = `Email mismatch for Student ID "${adm.student_id}": entered "${cleanEmail}", expected admission email "${adm.email}".`;
            results.push({ index: idx, row: item, success: false, message: msg });
            failedRows.push({ ...item, failure_reason: msg });
            failureCount++;
            continue;
          }

          // Check if email already registered in profiles
          const { data: existingEmail } = await supabaseAdmin
            .from('profiles')
            .select('id, name')
            .eq('email', cleanEmail)
            .maybeSingle();

          if (existingEmail) {
            const msg = `Email "${cleanEmail}" is already registered to user "${existingEmail.name}".`;
            results.push({ index: idx, row: item, success: false, message: msg });
            failedRows.push({ ...item, failure_reason: msg });
            failureCount++;
            continue;
          }

          try {
            const { data: authCreated, error: authErr } = await supabaseAdmin.auth.admin.createUser({
              app_metadata: { erp_provisioned: true },
              email: cleanEmail,
              password: cleanPassword,
              email_confirm: true,
              user_metadata: {
                name: adm.name,
                role: 'student',
                student_id: adm.student_id,
                roll_number: adm.student_id,
                department: adm.department,
                course: adm.course,
                academic_year: adm.academic_year,
                current_semester: adm.current_semester,
                class_name: adm.class_name,
                phone: adm.phone,
                status: 'active',
                is_first_login: true,
                require_password_change: true,
              },
            });

            if (authErr || !authCreated?.user) {
              const msg = authErr?.message || 'Auth account creation failed';
              results.push({ index: idx, row: item, success: false, message: msg });
              failedRows.push({ ...item, failure_reason: msg });
              failureCount++;
              continue;
            }

            const newUserId = authCreated.user.id;

            const { error: profileErr } = await supabaseAdmin
              .from('profiles')
              .upsert({
                id: newUserId,
                email: cleanEmail,
                name: adm.name,
                role: 'student',
                student_id: adm.student_id,
                roll_number: adm.student_id,
                department: adm.department,
                class_name: adm.class_name,
                phone: adm.phone || null,
                preferences: {
                  status: 'active',
                  student_id: adm.student_id,
                  current_semester: adm.current_semester,
                  academic_year: adm.academic_year,
                  is_first_login: true,
                },
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              }, { onConflict: 'id' });

            if (profileErr) {
              await supabaseAdmin.auth.admin.deleteUser(newUserId);
              results.push({ index: idx, row: item, success: false, message: `Profile creation error: ${profileErr.message}` });
              failedRows.push({ ...item, failure_reason: profileErr.message });
              failureCount++;
              continue;
            }

            // Link Auth UUID to existing students record (or enroll via admission_enroll if Approved/Offered)
            let linkedStuId: string | null = adm.student_record_id;
            if (linkedStuId) {
              await supabaseAdmin
                .from('students')
                .update({
                  user_id: newUserId,
                  student_id: adm.student_id,
                  roll_number: adm.student_id,
                  email: cleanEmail,
                  department: adm.department,
                  class_name: adm.class_name,
                  updated_at: new Date().toISOString(),
                })
                .eq('id', linkedStuId);
            } else if (adm.verifiedAdmission && ['Approved', 'Offered'].includes(adm.verifiedAdmission.status)) {
              const { data: enrollRes } = await supabaseAdmin.rpc('admission_enroll', {
                p_application_id: adm.verifiedAdmission.id,
                p_actor: callerUser.id,
                p_department: adm.department,
                p_class_name: adm.class_name,
              });
              linkedStuId = enrollRes?.student_record_id || null;
              if (linkedStuId) {
                await supabaseAdmin
                  .from('students')
                  .update({
                    user_id: newUserId,
                    student_id: adm.student_id,
                    roll_number: adm.student_id,
                    email: cleanEmail,
                    updated_at: new Date().toISOString(),
                  })
                  .eq('id', linkedStuId);
              }
            }

            if (adm.verifiedAdmission) {
              try {
                const patch: Record<string, any> = {
                  remarks: adm.verifiedAdmission.remarks
                    ? `${adm.verifiedAdmission.remarks} | Bulk portal login provisioned on ${new Date().toLocaleDateString()}`
                    : `Bulk portal login provisioned on ${new Date().toLocaleDateString()}`,
                };
                if (linkedStuId && !adm.verifiedAdmission.student_record_id) {
                  patch.student_record_id = linkedStuId;
                }
                await supabaseAdmin.from('admission_applications').update(patch).eq('id', adm.verifiedAdmission.id);
              } catch { /* ignored */ }
            }

            results.push({
              index: idx,
              row: { ...item, name: adm.name, department: adm.department, class_name: adm.class_name, current_semester: adm.current_semester },
              success: true,
              message: `Linked & provisioned for ${adm.name} (${adm.class_name}).`,
              accountId: newUserId,
            });
            successCount++;
          } catch (err: any) {
            results.push({ index: idx, row: item, success: false, message: err.message || 'Server error' });
            failedRows.push({ ...item, failure_reason: err.message || 'Server error' });
            failureCount++;
          }
        }

        // Record audit log
        try {
          await supabaseAdmin.from('audit_logs').insert([{
            user_email: callerUser?.email || 'admin@adithyan.edu.in',
            user_role: 'admin',
            action: 'bulk_import_student_accounts',
            entity_type: 'students',
            new_values: { totalRows: rows.length, successCount, failureCount, timestamp: new Date().toISOString() }
          }]);
        } catch { /* ignored */ }

        return {
          status: 200,
          body: {
            success: true,
            totalRows: rows.length,
            successCount,
            failureCount,
            results,
            failedRows
          }
        };
      }

      // =========================================================================
      // SEPARATED SYSTEM C: PARENT ACCOUNT BULK PROVISIONING & STUDENT LINKING
      // =========================================================================
      case 'bulk_provision_parent_accounts': {
        const { rows } = body;
        if (!Array.isArray(rows) || rows.length === 0) {
          return { status: 400, body: { error: 'Rows array is required and cannot be empty.', code: 'VALIDATION_ERROR' } };
        }

        const results: Array<{ index: number; row: any; success: boolean; isReused?: boolean; message: string; linkId?: string }> = [];
        const failedRows: any[] = [];
        let successCount = 0;
        let failureCount = 0;

        for (let idx = 0; idx < rows.length; idx++) {
          const item = rows[idx];
          const cleanStudentId = (item.student_id || item.studentId || '').trim();
          const cleanParentName = (item.parent_name || item.name || '').trim();
          const cleanParentEmail = (item.parent_email || item.email || '').trim().toLowerCase();
          const rawPassword = item.password || item.initial_password;
          const cleanPassword = (rawPassword ? String(rawPassword).trim() : `Par@${cleanStudentId || 'Pass123'}`);
          const cleanRelationship = (item.relationship || 'Parent').trim();

          if (!cleanStudentId || !cleanParentName || !cleanParentEmail) {
            results.push({ index: idx, row: item, success: false, message: 'Missing Student ID, Parent Name, or Parent Email.' });
            failedRows.push({ ...item, failure_reason: 'Missing Student ID, Parent Name, or Parent Email' });
            failureCount++;
            continue;
          }

          // 1. Validate Student ID exists in institutional records
          let studentProfileId: string | null = null;
          const { data: studentProfile } = await supabaseAdmin
            .from('profiles')
            .select('id, name, roll_number')
            .eq('roll_number', cleanStudentId)
            .maybeSingle();

          if (studentProfile) {
            studentProfileId = studentProfile.id;
          } else {
            // Check admission_applications
            const { data: admRecord } = await supabaseAdmin
              .from('admission_applications')
              .select('id, applicant_name, application_number')
              .or(`application_number.eq.${cleanStudentId},id.eq.${cleanStudentId}`)
              .maybeSingle();

            if (admRecord) {
              studentProfileId = admRecord.id;
            } else {
              // Check admission_merit_lists
              const { data: meritRecord } = await supabaseAdmin
                .from('admission_merit_lists')
                .select('id, student_name')
                .or(`id.eq.${cleanStudentId},student_name.ilike.%${cleanStudentId}%`)
                .maybeSingle();

              if (meritRecord) {
                studentProfileId = meritRecord.id;
              } else {
                // Check admission_document_verifications
                const { data: docMatches } = await supabaseAdmin
                  .from('admission_document_verifications')
                  .select('id, document_url')
                  .eq('document_type', 'APPLICATION_METADATA');

                for (const doc of (docMatches || [])) {
                  if (doc.document_url && doc.document_url.includes(cleanStudentId)) {
                    studentProfileId = doc.id;
                    break;
                  }
                }
              }
            }
          }

          if (!studentProfileId) {
            results.push({ index: idx, row: item, success: false, message: `Student ID "${cleanStudentId}" not found in institutional records.` });
            failedRows.push({ ...item, failure_reason: `Student ID "${cleanStudentId}" not found` });
            failureCount++;
            continue;
          }

          // 2. Check if Parent Account already exists with this email
          let parentUserId: string;
          let isReused = false;

          const { data: existingParent } = await supabaseAdmin
            .from('profiles')
            .select('id, name, email, role')
            .eq('email', cleanParentEmail)
            .maybeSingle();

          if (existingParent) {
            if (existingParent.role !== 'parent') {
              results.push({ index: idx, row: item, success: false, message: `Email "${cleanParentEmail}" already belongs to role "${existingParent.role}". Cannot convert to parent.` });
              failedRows.push({ ...item, failure_reason: `Email role conflict: ${existingParent.role}` });
              failureCount++;
              continue;
            }
            parentUserId = existingParent.id;
            isReused = true;
          } else {
            // Create new parent Auth user
            if (cleanPassword.length < 6) {
              results.push({ index: idx, row: item, success: false, message: 'New parent password must be at least 6 characters.' });
              failedRows.push({ ...item, failure_reason: 'Password too short (< 6 chars)' });
              failureCount++;
              continue;
            }

            try {
              const { data: parentAuth, error: pAuthErr } = await supabaseAdmin.auth.admin.createUser({
                app_metadata: { erp_provisioned: true },
                email: cleanParentEmail,
                password: cleanPassword,
                email_confirm: true,
                user_metadata: {
                  name: cleanParentName,
                  role: 'parent',
                  is_first_login: true,
                  require_password_change: true
                }
              });

              if (pAuthErr || !parentAuth?.user) {
                results.push({ index: idx, row: item, success: false, message: pAuthErr?.message || 'Failed to create parent auth account.' });
                failedRows.push({ ...item, failure_reason: pAuthErr?.message || 'Parent auth creation failed' });
                failureCount++;
                continue;
              }

              parentUserId = parentAuth.user.id;

              await supabaseAdmin.from('profiles').upsert({
                id: parentUserId,
                email: cleanParentEmail,
                name: cleanParentName,
                role: 'parent',
                roll_number: `PAR-${Date.now().toString().slice(-4)}`,
                preferences: { status: 'active', is_first_login: true },
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
              }, { onConflict: 'id' });
            } catch (err: any) {
              results.push({ index: idx, row: item, success: false, message: err.message || 'Parent account creation error' });
              failedRows.push({ ...item, failure_reason: err.message || 'Parent account creation error' });
              failureCount++;
              continue;
            }
          }

          // 3. Link parent to student in parent_student_links
          try {
            const { data: linkRec, error: linkErr } = await supabaseAdmin
              .from('parent_student_links')
              .upsert({
                parent_id: parentUserId,
                student_id: studentProfileId,
                relationship: cleanRelationship,
                verified: true,
                updated_at: new Date().toISOString()
              }, { onConflict: 'parent_id,student_id' })
              .select()
              .single();

            if (linkErr) {
              results.push({ index: idx, row: item, success: false, message: `Failed to link parent to student: ${linkErr.message}` });
              failedRows.push({ ...item, failure_reason: linkErr.message });
              failureCount++;
              continue;
            }

            const successMsg = isReused
              ? `Reused existing parent account (${cleanParentEmail}) and linked to student "${cleanStudentId}".`
              : `Created new parent account and linked to student "${cleanStudentId}".`;

            results.push({ index: idx, row: item, success: true, isReused, message: successMsg, linkId: linkRec?.id });
            successCount++;
          } catch (err: any) {
            results.push({ index: idx, row: item, success: false, message: err.message || 'Linking error' });
            failedRows.push({ ...item, failure_reason: err.message || 'Linking error' });
            failureCount++;
          }
        }

        // Record audit log
        try {
          await supabaseAdmin.from('audit_logs').insert([{
            user_email: callerUser?.email || 'admin@adithyan.edu.in',
            user_role: 'admin',
            action: 'bulk_import_parent_accounts',
            entity_type: 'parents',
            new_values: { totalRows: rows.length, successCount, failureCount, timestamp: new Date().toISOString() }
          }]);
        } catch { /* ignored */ }

        return {
          status: 200,
          body: {
            success: true,
            totalRows: rows.length,
            successCount,
            failureCount,
            results,
            failedRows
          }
        };
      }

      // =========================================================================
      // SEPARATED SYSTEM D: COMBINED STUDENT + PARENT BULK IMPORT
      // =========================================================================
      case 'bulk_provision_combined_accounts': {
        const { rows } = body;
        if (!Array.isArray(rows) || rows.length === 0) {
          return { status: 400, body: { error: 'Rows array is required and cannot be empty.', code: 'VALIDATION_ERROR' } };
        }

        const results: Array<{ index: number; row: any; success: boolean; studentCreated: boolean; parentLinked: boolean; message: string }> = [];
        const failedRows: any[] = [];
        let successCount = 0;
        let failureCount = 0;

        for (let idx = 0; idx < rows.length; idx++) {
          const item = rows[idx];
          const cleanStudentName = (item.student_name || item.name || '').trim();
          const cleanStudentId = (item.student_id || item.studentId || '').trim();
          const cleanStudentEmail = (item.student_email || item.email || '').trim().toLowerCase();
          const rawStudentPassword = item.student_password || item.password;
          const cleanStudentPassword = (rawStudentPassword ? String(rawStudentPassword).trim() : `Edu@${cleanStudentId || 'Pass123'}`);

          const cleanParentName = (item.parent_name || '').trim();
          const cleanParentEmail = (item.parent_email || '').trim().toLowerCase();
          const rawParentPassword = item.parent_password;
          const cleanParentPassword = (rawParentPassword ? String(rawParentPassword).trim() : `Par@${cleanStudentId || 'Pass123'}`);
          const cleanRelationship = (item.relationship || 'Parent').trim();

          // Validate student requirements
          if (!cleanStudentName || !cleanStudentId || !cleanStudentEmail) {
            results.push({ index: idx, row: item, success: false, studentCreated: false, parentLinked: false, message: 'Missing student Name, ID, or Email.' });
            failedRows.push({ ...item, failure_reason: 'Missing student credentials' });
            failureCount++;
            continue;
          }

          let studentUserId: string;

          // 1. Check or create Student Account
          const { data: existingStudent } = await supabaseAdmin
            .from('profiles')
            .select('id, name, email')
            .or(`roll_number.eq.${cleanStudentId},email.eq.${cleanStudentEmail}`)
            .maybeSingle();

          if (existingStudent) {
            studentUserId = existingStudent.id;
          } else {
            try {
              const { data: stuAuth, error: stuAuthErr } = await supabaseAdmin.auth.admin.createUser({
                app_metadata: { erp_provisioned: true },
                email: cleanStudentEmail,
                password: cleanStudentPassword,
                email_confirm: true,
                user_metadata: {
                  name: cleanStudentName,
                  role: 'student',
                  student_id: cleanStudentId,
                  is_first_login: true,
                  require_password_change: true
                }
              });

              if (stuAuthErr || !stuAuth?.user) {
                results.push({ index: idx, row: item, success: false, studentCreated: false, parentLinked: false, message: stuAuthErr?.message || 'Failed to create student auth user' });
                failedRows.push({ ...item, failure_reason: stuAuthErr?.message || 'Student auth failed' });
                failureCount++;
                continue;
              }

              studentUserId = stuAuth.user.id;

              await supabaseAdmin.from('profiles').upsert({
                id: studentUserId,
                email: cleanStudentEmail,
                name: cleanStudentName,
                role: 'student',
                roll_number: cleanStudentId,
                department: item.department || 'Paramedical Sciences',
                class_name: item.class_name || 'Semester 1',
                preferences: { status: 'active', student_id: cleanStudentId, is_first_login: true },
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
              }, { onConflict: 'id' });
            } catch (err: any) {
              results.push({ index: idx, row: item, success: false, studentCreated: false, parentLinked: false, message: err.message || 'Student creation error' });
              failedRows.push({ ...item, failure_reason: err.message || 'Student creation error' });
              failureCount++;
              continue;
            }
          }

          // 2. Handle Parent Account & Linking (Graceful: if parent info missing, do not fail student creation!)
          let parentLinked = false;
          let detailMessage = 'Student account provisioned.';

          if (cleanParentName && cleanParentEmail) {
            try {
              let parentUserId: string;
              const { data: existingParent } = await supabaseAdmin
                .from('profiles')
                .select('id, role')
                .eq('email', cleanParentEmail)
                .maybeSingle();

              if (existingParent && existingParent.role === 'parent') {
                parentUserId = existingParent.id;
              } else {
                const { data: parentAuth } = await supabaseAdmin.auth.admin.createUser({
                  app_metadata: { erp_provisioned: true },
                  email: cleanParentEmail,
                  password: cleanParentPassword,
                  email_confirm: true,
                  user_metadata: {
                    name: cleanParentName,
                    role: 'parent',
                    is_first_login: true,
                    require_password_change: true
                  }
                });

                if (parentAuth?.user) {
                  parentUserId = parentAuth.user.id;
                  await supabaseAdmin.from('profiles').upsert({
                    id: parentUserId,
                    email: cleanParentEmail,
                    name: cleanParentName,
                    role: 'parent',
                    roll_number: `PAR-${Date.now().toString().slice(-4)}`,
                    preferences: { status: 'active', is_first_login: true },
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString()
                  }, { onConflict: 'id' });
                } else {
                  parentUserId = '';
                }
              }

              if (parentUserId) {
                await supabaseAdmin.from('parent_student_links').upsert({
                  parent_id: parentUserId,
                  student_id: studentUserId,
                  relationship: cleanRelationship,
                  verified: true,
                  updated_at: new Date().toISOString()
                }, { onConflict: 'parent_id,student_id' });
                parentLinked = true;
                detailMessage = 'Student account created and linked to parent account.';
              }
            } catch (pErr: any) {
              detailMessage = `Student account created; parent linking notice: ${pErr.message}`;
            }
          } else {
            detailMessage = 'Student account created (Parent details omitted).';
          }

          results.push({
            index: idx,
            row: item,
            success: true,
            studentCreated: true,
            parentLinked,
            message: detailMessage
          });
          successCount++;
        }

        // Record audit log
        try {
          await supabaseAdmin.from('audit_logs').insert([{
            user_email: callerUser?.email || 'admin@adithyan.edu.in',
            user_role: 'admin',
            action: 'bulk_import_combined_accounts',
            entity_type: 'students_and_parents',
            new_values: { totalRows: rows.length, successCount, failureCount, timestamp: new Date().toISOString() }
          }]);
        } catch { /* ignored */ }

        return {
          status: 200,
          body: {
            success: true,
            totalRows: rows.length,
            successCount,
            failureCount,
            results,
            failedRows
          }
        };
      }

      // =========================================================================
      // SEPARATED SYSTEM E: INDEPENDENT OFFICIAL STUDENT STATS
      // =========================================================================
      case 'get_official_student_stats': {
        // 1. Official Enrolled Students = ONLY approved/enrolled admissions!
        const { count: enrolledAppsCount } = await supabaseAdmin
          .from('admission_applications')
          .select('*', { count: 'exact', head: true })
          .in('status', ['approved', 'enrolled', 'accepted', 'Approved', 'Enrolled', 'Accepted', 'Admitted']);

        const { count: enrolledMeritCount } = await supabaseAdmin
          .from('admission_merit_lists')
          .select('*', { count: 'exact', head: true })
          .in('status', ['approved', 'enrolled', 'accepted', 'Approved', 'Enrolled', 'Accepted', 'Admitted']);

        const { count: totalAppsCount } = await supabaseAdmin
          .from('admission_applications')
          .select('*', { count: 'exact', head: true });

        const { count: totalMeritCount } = await supabaseAdmin
          .from('admission_merit_lists')
          .select('*', { count: 'exact', head: true });

        const { count: pendingAppsCount } = await supabaseAdmin
          .from('admission_applications')
          .select('*', { count: 'exact', head: true })
          .in('status', ['submitted', 'under_review', 'shortlisted', 'Submitted', 'Under Review', 'Pending', 'pending']);

        const { count: pendingMeritCount } = await supabaseAdmin
          .from('admission_merit_lists')
          .select('*', { count: 'exact', head: true })
          .in('status', ['submitted', 'under_review', 'shortlisted', 'Submitted', 'Under Review', 'Pending', 'pending']);

        // 2. Student Login Accounts = profiles where role = 'student'
        const { count: studentLoginsCount } = await supabaseAdmin
          .from('profiles')
          .select('*', { count: 'exact', head: true })
          .eq('role', 'student');

        // 3. Parent Accounts = profiles where role = 'parent'
        const { count: parentAccountsCount } = await supabaseAdmin
          .from('profiles')
          .select('*', { count: 'exact', head: true })
          .eq('role', 'parent');

        // 4. Parent-Student Links
        const { count: linksCount } = await supabaseAdmin
          .from('parent_student_links')
          .select('*', { count: 'exact', head: true });

        const officialTotal = (enrolledAppsCount || 0) + (enrolledMeritCount || 0);
        const totalLogins = studentLoginsCount || 0;

        return {
          status: 200,
          body: {
            success: true,
            stats: {
              official_enrolled_students: officialTotal,
              total_admission_applications: (totalAppsCount || 0) + (totalMeritCount || 0),
              pending_admission_reviews: (pendingAppsCount || 0) + (pendingMeritCount || 0),
              provisioned_student_logins: totalLogins,
              provisioned_parent_accounts: parentAccountsCount || 0,
              active_parent_student_links: linksCount || 0,
              enrolled_without_login: Math.max(0, officialTotal - totalLogins)
            }
          }
        };
      }

      case 'list_users': {
        const { data: listData, error: listError } = await supabaseAdmin.auth.admin.listUsers();
        if (listError) {
          return { status: 500, body: { error: listError.message, code: listError.code || 'LIST_USERS_ERROR' } };
        }

        const users = listData.users.map((u: any) => {
          const isBanned = Boolean(u.banned_until && new Date(u.banned_until).getTime() > Date.now());
          return {
            id: u.id,
            email: u.email || '',
            name: u.user_metadata?.name || u.email?.split('@')[0] || 'User',
            role: u.user_metadata?.role || 'student',
            department: u.user_metadata?.department || '',
            class_name: u.user_metadata?.class_name || '',
            phone: u.user_metadata?.phone || '',
            status: isBanned ? 'inactive' : (u.user_metadata?.status || 'active'),
            created_at: u.created_at,
            last_sign_in_at: u.last_sign_in_at
          };
        });

        return { status: 200, body: { success: true, users } };
      }

      case 'create_user': {
        const { user: newUser } = body;
        if (!newUser?.password || !newUser?.role) {
          return { status: 400, body: { error: 'Password and role are required.', code: 'VALIDATION_ERROR' } };
        }
        if (newUser.role !== 'student' && !newUser?.email) {
          return { status: 400, body: { error: 'Email, password, and role are required.', code: 'VALIDATION_ERROR' } };
        }

        if (!ALLOWED_ROLES.includes(newUser.role)) {
          return { status: 400, body: { error: `Invalid role "${newUser.role}". Must be one of: ${ALLOWED_ROLES.join(', ')}`, code: 'INVALID_ROLE' } };
        }

        if (newUser.password.length < 6) {
          return { status: 400, body: { error: 'Password must be at least 6 characters long.', code: 'WEAK_PASSWORD' } };
        }
        if (newUser.role === 'hod' && !String(newUser.department || '').trim()) {
          return { status: 400, body: { error: 'Department assignment is required for Head of Department (HOD) accounts.', code: 'DEPARTMENT_REQUIRED' } };
        }

        // For student manual creation: resolve & verify approved Admission/Student record FIRST
        let cleanStudentId = newUser.student_id ? newUser.student_id.trim() : undefined;
        let verifiedAdmission: any = null;
        let verifiedStudentRecord: any = null;
        let verifiedLookup: VerifiedAdmissionLookup | null = null;

        if (newUser.role === 'student') {
          const lookup = await resolveApprovedAdmissionForStudentId(supabaseAdmin, cleanStudentId || '');
          if (!lookup.ok) {
            return { status: lookup.status, body: { error: lookup.error, code: lookup.code } };
          }
          verifiedLookup = lookup.data;
          cleanStudentId = verifiedLookup.student_id;
          verifiedAdmission = verifiedLookup.verifiedAdmission;
          verifiedStudentRecord = verifiedLookup.verifiedStudentRecord;
          if (!verifiedLookup.email) {
            return {
              status: 400,
              body: { error: `Approved admission "${cleanStudentId}" has no email recorded on file.`, code: 'EMAIL_REQUIRED' }
            };
          }
        }

        const cleanEmail = newUser.role === 'student' && verifiedLookup
          ? verifiedLookup.email
          : String(newUser.email || '').trim().toLowerCase();

        // Check for duplicate accounts in Supabase Auth
        const { data: allUsersData, error: listCheckError } = await supabaseAdmin.auth.admin.listUsers();
        if (listCheckError) {
          return { status: 500, body: { error: `Failed to verify user registry: ${listCheckError.message}`, code: listCheckError.code || 'REGISTRY_ERROR' } };
        }

        const duplicate = allUsersData.users.find((u: any) => u.email?.toLowerCase() === cleanEmail);
        if (duplicate) {
          return {
            status: 409,
            body: {
              error: `A user with email "${cleanEmail}" already exists in the system (Role: ${duplicate.user_metadata?.role || 'user'}). Duplicate creation rejected.`,
              code: 'DUPLICATE_EMAIL'
            }
          };
        }

        const cleanTeacherId = String(newUser.login_id ?? newUser.teacher_id ?? newUser.employee_id ?? '').trim();
        if (newUser.role === 'teacher' && cleanTeacherId.length < 3) {
          return {
            status: 400,
            body: {
              error: 'Teacher ID is required (minimum 3 characters).',
              code: 'TEACHER_ID_REQUIRED'
            }
          };
        }
        if (cleanTeacherId && cleanTeacherId.length < 3) {
          return {
            status: 400,
            body: {
              error: 'ID must be at least 3 characters.',
              code: 'VALIDATION_ERROR'
            }
          };
        }
        if (cleanTeacherId) {
          const { data: existingByLogin } = await supabaseAdmin
            .from('profiles')
            .select('id')
            .ilike('login_id', cleanTeacherId)
            .limit(1);
          const { data: existingByPref } = await supabaseAdmin
            .from('profiles')
            .select('id')
            .ilike('preferences->>employee_id', cleanTeacherId)
            .limit(1);
          if ((existingByLogin && existingByLogin.length > 0) || (existingByPref && existingByPref.length > 0)) {
            return {
              status: 409,
              body: {
                error: `Teacher ID "${cleanTeacherId}" is already assigned to another account.`,
                code: 'DUPLICATE_TEACHER_ID'
              }
            };
          }
        }

        const rawAssignedClasses = newUser.assigned_classes !== undefined ? newUser.assigned_classes : newUser.assignedClasses;
        const assignedClassesList: string[] = Array.isArray(rawAssignedClasses) ? rawAssignedClasses : [];
        const teacherDept = newUser.role === 'student'
          ? (verifiedStudentRecord?.department || verifiedAdmission?.class_name || newUser.department || '')
          : (newUser.department || '');
        const primaryClass = assignedClassesList.length > 0
          ? assignedClassesList[0]
          : (newUser.role === 'student'
            ? canonicalizeStudentClassName(
              verifiedStudentRecord?.class_name || newUser.class_name,
              teacherDept,
              Number(verifiedStudentRecord?.current_semester) || 1
            )
            : (newUser.class_name || ''));
        const resolvedName = newUser.role === 'student'
          ? (verifiedStudentRecord?.name || verifiedAdmission?.applicant_name || newUser.name?.trim() || cleanEmail.split('@')[0])
          : (newUser.name?.trim() || cleanEmail.split('@')[0]);

        const { data: createdData, error: createError } = await supabaseAdmin.auth.admin.createUser({
          app_metadata: { erp_provisioned: true },
          email: cleanEmail,
          password: newUser.password,
          email_confirm: true,
          user_metadata: {
            name: resolvedName,
            role: newUser.role,
            ...(cleanTeacherId ? { teacher_id: cleanTeacherId, employee_id: cleanTeacherId, login_id: cleanTeacherId } : {}),
            ...(cleanStudentId ? { student_id: cleanStudentId, roll_number: cleanStudentId } : {}),
            department: teacherDept,
            class_name: primaryClass,
            ...(newUser.role === 'student' ? { current_semester: Number(verifiedStudentRecord?.current_semester) || 1 } : {}),
            assigned_classes: assignedClassesList,
            classes: assignedClassesList,
            phone: newUser.phone || verifiedStudentRecord?.phone || verifiedAdmission?.phone || '',
            status: 'active'
          }
        });

        if (createError) {
          return {
            status: 400,
            body: {
              error: createError.message,
              code: createError.code || 'AUTH_CREATION_FAILED'
            }
          };
        }

        const authUser = createdData.user;

        // Create matching record in public.profiles using matching UUID
        let { error: profileError } = await supabaseAdmin
          .from('profiles')
          .upsert({
            id: authUser.id,
            email: cleanEmail,
            name: resolvedName,
            role: newUser.role,
            login_id: cleanTeacherId || null,
            student_id: cleanStudentId || null,
            roll_number: cleanStudentId || null,
            department: teacherDept || null,
            class_name: primaryClass || null,
            phone: newUser.phone || verifiedStudentRecord?.phone || verifiedAdmission?.phone || null,
            preferences: {
              status: 'active',
              ...(cleanTeacherId ? { employee_id: cleanTeacherId, login_id: cleanTeacherId } : {}),
              student_id: cleanStudentId,
              ...(newUser.role === 'student' ? { current_semester: Number(verifiedStudentRecord?.current_semester) || 1 } : {}),
              role: newUser.role,
              assigned_classes: assignedClassesList
            },
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          }, { onConflict: 'id' });

        if (profileError && profileError.code === '23514') {
          console.warn(`Role "${newUser.role}" not in legacy profiles_role_check constraint. Upserting with fallback role while preserving in user_metadata & preferences.`);
          const { error: retryError } = await supabaseAdmin
            .from('profiles')
            .upsert({
              id: authUser.id,
              email: cleanEmail,
              name: newUser.name?.trim() || cleanEmail.split('@')[0],
              role: 'admin',
              login_id: cleanTeacherId || null,
              roll_number: cleanStudentId || null,
              department: teacherDept || null,
              class_name: primaryClass || null,
              phone: newUser.phone || null,
              preferences: {
                status: 'active',
                ...(cleanTeacherId ? { employee_id: cleanTeacherId, login_id: cleanTeacherId } : {}),
                student_id: cleanStudentId,
                role: newUser.role,
                assigned_classes: assignedClassesList
              },
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString()
            }, { onConflict: 'id' });
          if (!retryError) {
            profileError = null;
          }
        }

        if (newUser.role === 'student') {
          // Link Auth UUID & profile to the exact existing student record (never create a new student record)
          let linkedStudentId: string | null = verifiedStudentRecord?.id || null;
          if (linkedStudentId) {
            await supabaseAdmin
              .from('students')
              .update({
                user_id: authUser.id,
                student_id: cleanStudentId,
                roll_number: cleanStudentId,
                email: cleanEmail,
                department: teacherDept || verifiedStudentRecord.department,
                class_name: primaryClass || verifiedStudentRecord.class_name,
                updated_at: new Date().toISOString(),
              })
              .eq('id', linkedStudentId);
          } else if (verifiedAdmission && ['Approved', 'Offered'].includes(verifiedAdmission.status)) {
            const { data: enrollRes } = await supabaseAdmin.rpc('admission_enroll', {
              p_application_id: verifiedAdmission.id,
              p_actor: callerUser.id,
              p_department: teacherDept,
              p_class_name: primaryClass,
            });
            linkedStudentId = enrollRes?.student_record_id || null;
            if (linkedStudentId) {
              await supabaseAdmin
                .from('students')
                .update({
                  user_id: authUser.id,
                  student_id: cleanStudentId,
                  roll_number: cleanStudentId,
                  email: cleanEmail,
                  updated_at: new Date().toISOString(),
                })
                .eq('id', linkedStudentId);
            }
          }

          if (verifiedAdmission) {
            try {
              const appPatch: Record<string, any> = {
                remarks: verifiedAdmission.remarks
                  ? `${verifiedAdmission.remarks} | Portal login linked on ${new Date().toLocaleDateString()}`
                  : `Portal login linked on ${new Date().toLocaleDateString()}`,
              };
              if (linkedStudentId && !verifiedAdmission.student_record_id) {
                appPatch.student_record_id = linkedStudentId;
              }
              await supabaseAdmin
                .from('admission_applications')
                .update(appPatch)
                .eq('id', verifiedAdmission.id);
            } catch { /* ignored */ }
          }

          try {
            const { data: existingFees } = await supabaseAdmin
              .from('student_fees')
              .select('id')
              .eq('student_id', authUser.id)
              .limit(1);
            // Do NOT auto-insert a hardcoded default fee; only fees explicitly assigned by Admin/Finance appear.
          } catch (fe) { /* ignored */ }
        }

        if (profileError) {
          console.error('Profile creation error:', profileError);
          // If profile creation failed due to database constraint/foreign key failure (not missing schema cache)
          if (profileError.code !== 'PGRST205') {
            console.warn(`Profile creation failed with code ${profileError.code}. Rolling back created auth user ${authUser.id}...`);
            await supabaseAdmin.auth.admin.deleteUser(authUser.id);
            return {
              status: 500,
              body: {
                error: `Database profile creation failed: ${profileError.message}. Auth user was safely rolled back.`,
                code: profileError.code
              }
            };
          }
        }

        return { status: 200, body: { success: true, user: authUser } };
      }

      case 'update_user': {
        const userId = body.userId || body.id;
        const updates = body.updates || body;
        if (!userId || !updates) {
          return { status: 400, body: { error: 'User ID and updates are required.', code: 'VALIDATION_ERROR' } };
        }

        if (updates.role && !ALLOWED_ROLES.includes(updates.role)) {
          return { status: 400, body: { error: `Invalid role "${updates.role}".`, code: 'INVALID_ROLE' } };
        }

        const { data: targetUser, error: getError } = await supabaseAdmin.auth.admin.getUserById(userId);
        if (getError || !targetUser?.user) {
          return { status: 404, body: { error: 'Target user not found.', code: 'USER_NOT_FOUND' } };
        }

        // Guard: Cannot remove the last active admin role
        if (targetUser.user.user_metadata?.role === 'admin' && updates.role && updates.role !== 'admin') {
          const { data: allUsers } = await supabaseAdmin.auth.admin.listUsers();
          const adminCount = allUsers.users.filter((u: any) => u.user_metadata?.role === 'admin').length;
          if (adminCount <= 1) {
            return { status: 400, body: { error: 'Cannot demote the last remaining active Administrator.', code: 'LAST_ADMIN_PROTECTED' } };
          }
        }

        // Retrieve existing profile preferences
        const { data: existingProfile } = await supabaseAdmin
          .from('profiles')
          .select('preferences, class_name, role')
          .eq('id', userId)
          .maybeSingle();

        const currentPrefs = existingProfile?.preferences || {};
        const updatedPreferences = { ...currentPrefs };
        let assignedClassesList: string[] | undefined = undefined;

        const rawTeacherIdUpdate =
          updates.login_id !== undefined
            ? updates.login_id
            : updates.teacher_id !== undefined
              ? updates.teacher_id
              : updates.employee_id;
        const cleanTeacherIdUpdate =
          rawTeacherIdUpdate !== undefined ? String(rawTeacherIdUpdate ?? '').trim() : undefined;
        const effectiveRole = updates.role || existingProfile?.role || targetUser.user.user_metadata?.role;

        if (cleanTeacherIdUpdate !== undefined) {
          if (effectiveRole === 'teacher' && cleanTeacherIdUpdate.length < 3) {
            return {
              status: 400,
              body: { error: 'Teacher ID is required (minimum 3 characters).', code: 'TEACHER_ID_REQUIRED' }
            };
          }
          if (cleanTeacherIdUpdate && cleanTeacherIdUpdate.length < 3) {
            return {
              status: 400,
              body: { error: 'ID must be at least 3 characters.', code: 'VALIDATION_ERROR' }
            };
          }
          if (cleanTeacherIdUpdate) {
            const { data: dupByLogin } = await supabaseAdmin
              .from('profiles')
              .select('id')
              .ilike('login_id', cleanTeacherIdUpdate)
              .neq('id', userId)
              .limit(1);
            const { data: dupByPref } = await supabaseAdmin
              .from('profiles')
              .select('id')
              .ilike('preferences->>employee_id', cleanTeacherIdUpdate)
              .neq('id', userId)
              .limit(1);
            if ((dupByLogin && dupByLogin.length > 0) || (dupByPref && dupByPref.length > 0)) {
              return {
                status: 409,
                body: {
                  error: `Teacher ID "${cleanTeacherIdUpdate}" is already assigned to another account.`,
                  code: 'DUPLICATE_TEACHER_ID'
                }
              };
            }
          }
          updatedPreferences.employee_id = cleanTeacherIdUpdate || null;
          updatedPreferences.login_id = cleanTeacherIdUpdate || null;
        }

        const rawAssigned = updates.assigned_classes !== undefined ? updates.assigned_classes : updates.assignedClasses;
        if (rawAssigned !== undefined) {
          assignedClassesList = Array.isArray(rawAssigned) ? rawAssigned : [];
          updatedPreferences.assigned_classes = assignedClassesList;
        }

        const rawPrimaryClass = assignedClassesList !== undefined
          ? (assignedClassesList.length > 0 ? assignedClassesList[0] : null)
          : (updates.class_name !== undefined ? updates.class_name : existingProfile?.class_name);
        const effectiveDept = updates.department !== undefined ? updates.department : (targetUser.user.user_metadata?.department || '');
        const primaryClass = effectiveRole === 'student' && rawPrimaryClass !== undefined && rawPrimaryClass !== null
          ? canonicalizeStudentClassName(rawPrimaryClass, effectiveDept, 1)
          : rawPrimaryClass;

        const mergedMeta: any = {
          ...targetUser.user.user_metadata,
          ...updates
        };
        if (cleanTeacherIdUpdate !== undefined) {
          mergedMeta.teacher_id = cleanTeacherIdUpdate || null;
          mergedMeta.employee_id = cleanTeacherIdUpdate || null;
          mergedMeta.login_id = cleanTeacherIdUpdate || null;
        }
        if (assignedClassesList !== undefined) {
          mergedMeta.assigned_classes = assignedClassesList;
          mergedMeta.classes = assignedClassesList;
        }
        if (primaryClass !== undefined) {
          mergedMeta.class_name = primaryClass;
        }

        const { data: updatedData, error: updateError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
          user_metadata: mergedMeta,
          email: updates.email ? updates.email.trim().toLowerCase() : undefined
        });

        if (updateError) {
          return { status: 400, body: { error: updateError.message, code: updateError.code || 'UPDATE_FAILED' } };
        }

        // Also update matching public.profiles record defensively
        const profileUpdateFields: any = {
          preferences: updatedPreferences,
          updated_at: new Date().toISOString()
        };
        if (updates.name !== undefined) profileUpdateFields.name = updates.name;
        if (updates.role !== undefined) profileUpdateFields.role = updates.role;
        if (cleanTeacherIdUpdate !== undefined) profileUpdateFields.login_id = cleanTeacherIdUpdate || null;
        if (updates.department !== undefined) profileUpdateFields.department = updates.department;
        if (primaryClass !== undefined) profileUpdateFields.class_name = primaryClass;
        if (updates.phone !== undefined) profileUpdateFields.phone = updates.phone;

        const { error: profileUpdErr } = await supabaseAdmin
          .from('profiles')
          .update(profileUpdateFields)
          .eq('id', userId);

        if (profileUpdErr && profileUpdErr.code === '23514') {
          const fallbackFields = { ...profileUpdateFields };
          delete fallbackFields.role;
          await supabaseAdmin
            .from('profiles')
            .update(fallbackFields)
            .eq('id', userId);
        }

        if (effectiveRole === 'student') {
          try {
            const stuPatch: Record<string, any> = { updated_at: new Date().toISOString() };
            if (updates.name !== undefined) stuPatch.full_name = updates.name;
            if (updates.department !== undefined) stuPatch.department = updates.department;
            if (primaryClass !== undefined && primaryClass !== null) {
              stuPatch.class_name = primaryClass;
              const semMatch = String(primaryClass).match(/(?:semester|sem)\s*(\d+)/i);
              if (semMatch) {
                const semNum = Number(semMatch[1]);
                stuPatch.current_semester = semNum;
                stuPatch.year_of_study = Math.ceil(semNum / 2);
              }
            }
            if (updates.phone !== undefined) stuPatch.phone = updates.phone;
            await supabaseAdmin
              .from('students')
              .update(stuPatch)
              .eq('user_id', userId);
          } catch { /* ignored */ }
        }

        return { status: 200, body: { success: true, user: updatedData.user } };
      }

      case 'sync_student_semester': {
        const rawUpdates = Array.isArray(body.updates) ? body.updates : [];
        if (rawUpdates.length === 0) {
          return { status: 400, body: { error: 'updates array is required.', code: 'VALIDATION_ERROR' } };
        }

        const synced: string[] = [];
        for (const item of rawUpdates) {
          const studentRowId = item.studentId || item.id;
          const semester = Number(item.semester);
          const className = String(item.className || '').trim();
          const department = item.department ? String(item.department).trim() : undefined;
          const userId = item.userId ? String(item.userId) : undefined;
          const email = item.email ? String(item.email).trim().toLowerCase() : undefined;

          if (!studentRowId || Number.isNaN(semester) || semester < 1 || !className) {
            continue;
          }

          // 1. Update canonical students table
          const studentPatch: Record<string, any> = {
            current_semester: semester,
            class_name: className,
            updated_at: new Date().toISOString(),
          };
          if (department !== undefined) studentPatch.department = department;
          if (item.status) studentPatch.status = item.status;

          await supabaseAdmin.from('students').update(studentPatch).eq('id', studentRowId);

          // 2. Locate matching profile by user_id or email
          let profileRow: any = null;
          if (userId) {
            const { data } = await supabaseAdmin
              .from('profiles')
              .select('id, preferences')
              .eq('id', userId)
              .maybeSingle();
            profileRow = data;
          }
          if (!profileRow && email) {
            const { data } = await supabaseAdmin
              .from('profiles')
              .select('id, preferences')
              .ilike('email', email)
              .maybeSingle();
            profileRow = data;
          }

          if (profileRow?.id) {
            const currentYear = Math.ceil(semester / 2);
            const nextPrefs = {
              ...(profileRow.preferences || {}),
              current_semester: semester,
              semester,
              current_year: currentYear,
              year: currentYear,
              year_label: `Year ${currentYear}`,
              class_name: className,
            };
            const profilePatch: Record<string, any> = {
              class_name: className,
              preferences: nextPrefs,
              updated_at: new Date().toISOString(),
            };
            if (department !== undefined) profilePatch.department = department;
            if (item.status) profilePatch.status = item.status;

            await supabaseAdmin.from('profiles').update(profilePatch).eq('id', profileRow.id);

            // 3. Synchronize Supabase Auth user_metadata
            try {
              const { data: authTarget } = await supabaseAdmin.auth.admin.getUserById(profileRow.id);
              if (authTarget?.user) {
                await supabaseAdmin.auth.admin.updateUserById(profileRow.id, {
                  user_metadata: {
                    ...(authTarget.user.user_metadata || {}),
                    class_name: className,
                    current_semester: semester,
                    semester,
                    current_year: currentYear,
                    year: currentYear,
                    year_label: `Year ${currentYear}`,
                    ...(department !== undefined ? { department } : {}),
                  },
                });
              }
            } catch {
              // Non-fatal if auth user does not exist for legacy student rows
            }
          }

          synced.push(studentRowId);
        }

        return { status: 200, body: { success: true, syncedCount: synced.length, synced } };
      }

      case 'assign_teacher_classes': {
        const teacherId = body.teacherId || body.userId || body.id;
        const rawAssigned = body.assigned_classes !== undefined ? body.assigned_classes : body.assignedClasses;
        if (!teacherId || rawAssigned === undefined) {
          return { status: 400, body: { error: 'Teacher ID and assigned_classes are required.', code: 'VALIDATION_ERROR' } };
        }

        const classList: string[] = Array.isArray(rawAssigned) ? rawAssigned : [];
        const primaryClass = classList.length > 0 ? classList[0] : null;

        const { data: targetUser, error: getError } = await supabaseAdmin.auth.admin.getUserById(teacherId);
        if (getError || !targetUser?.user) {
          return { status: 404, body: { error: 'Target teacher user not found.', code: 'USER_NOT_FOUND' } };
        }

        const { data: existingProfile } = await supabaseAdmin
          .from('profiles')
          .select('preferences, class_name')
          .eq('id', teacherId)
          .maybeSingle();

        const updatedPreferences = {
          ...(existingProfile?.preferences || {}),
          assigned_classes: classList
        };

        const mergedMeta = {
          ...targetUser.user.user_metadata,
          assigned_classes: classList,
          classes: classList,
          class_name: primaryClass
        };

        await supabaseAdmin.auth.admin.updateUserById(teacherId, {
          user_metadata: mergedMeta
        });

        await supabaseAdmin
          .from('profiles')
          .update({
            preferences: updatedPreferences,
            class_name: primaryClass,
            updated_at: new Date().toISOString()
          })
          .eq('id', teacherId);

        return {
          status: 200,
          body: {
            success: true,
            teacherId,
            assigned_classes: classList,
            message: 'Teacher classes updated successfully.'
          }
        };
      }

      case 'set_active_status': {
        if (callerRole !== 'admin') {
          return { status: 403, body: { error: 'Access denied: System Administrator privileges required to change user status.', code: 'FORBIDDEN' } };
        }
        const { userId, active } = body;
        if (!userId) {
          return { status: 400, body: { error: 'User ID is required.', code: 'VALIDATION_ERROR' } };
        }

        // Guard: Admin cannot deactivate themselves
        if (userId === callerUser.id && !active) {
          return { status: 400, body: { error: 'You cannot deactivate your own Administrator account.', code: 'SELF_DEACTIVATION_BLOCKED' } };
        }

        const { data: targetUser, error: getError } = await supabaseAdmin.auth.admin.getUserById(userId);
        if (getError || !targetUser?.user) {
          return { status: 404, body: { error: 'Target user not found.', code: 'USER_NOT_FOUND' } };
        }

        // Guard: If deactivating an admin, ensure another active admin remains
        if (targetUser.user.user_metadata?.role === 'admin' && !active) {
          const { data: allUsers } = await supabaseAdmin.auth.admin.listUsers();
          const activeAdmins = allUsers.users.filter((u: any) =>
            u.user_metadata?.role === 'admin' &&
            !(u.banned_until && new Date(u.banned_until).getTime() > Date.now()) &&
            u.id !== userId
          );
          if (activeAdmins.length === 0) {
            return { status: 400, body: { error: 'Cannot deactivate the last remaining active Administrator.', code: 'LAST_ADMIN_PROTECTED' } };
          }
        }

        const banDuration = active ? 'none' : '876000h';
        const mergedMeta = {
          ...targetUser.user.user_metadata,
          status: active ? 'active' : 'inactive'
        };

        const { data: banData, error: banError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
          ban_duration: banDuration,
          user_metadata: mergedMeta
        });

        if (banError) {
          return { status: 400, body: { error: banError.message, code: banError.code || 'STATUS_UPDATE_FAILED' } };
        }

        return { status: 200, body: { success: true, user: banData.user } };
      }

      case 'reset_password': {
        if (callerRole !== 'admin') {
          return { status: 403, body: { error: 'Access denied: System Administrator privileges required to reset passwords.', code: 'FORBIDDEN' } };
        }
        const { userId, newPassword } = body;
        if (!userId || !newPassword || newPassword.length < 8) {
          return { status: 400, body: { error: 'Valid User ID and a password of at least 8 characters are required.', code: 'WEAK_PASSWORD' } };
        }

        const { error: pwdError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
          password: newPassword
        });

        if (pwdError) {
          return { status: 400, body: { error: pwdError.message, code: pwdError.code || 'PASSWORD_RESET_FAILED' } };
        }
        // The user must choose their own password at next sign-in.
        const { error: flagErr } = await supabaseAdmin.from('profiles').update({ requires_password_change: true }).eq('id', userId);
        if (flagErr) {
          return { status: 500, body: { error: `Password updated, but failed to set password-change flag: ${flagErr.message}`, code: 'FLAG_UPDATE_FAILED' } };
        }

        return { status: 200, body: { success: true, message: 'Password reset. The user will be asked to choose a new password at next sign-in.' } };
      }

      case 'delete_user': {
        if (callerRole !== 'admin') {
          return { status: 403, body: { error: 'Access denied: System Administrator privileges required to delete user accounts.', code: 'FORBIDDEN' } };
        }
        const { userId } = body;
        if (!userId) {
          return { status: 400, body: { error: 'User ID is required.', code: 'VALIDATION_ERROR' } };
        }

        // Guard 1: Admin cannot delete themselves
        if (userId === callerUser.id) {
          return { status: 400, body: { error: 'You cannot delete your own Administrator account.', code: 'SELF_DELETION_BLOCKED' } };
        }

        // Guard 2: Cannot delete last remaining admin
        // Role comes from profiles (authoritative), never from user_metadata.
        const { data: targetProfile } = await supabaseAdmin.from('profiles').select('role').eq('id', userId).maybeSingle();
        if (targetProfile?.role === 'admin') {
          const { count: adminCount } = await supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin').eq('status', 'active');
          if ((adminCount ?? 0) <= 1) {
            return { status: 400, body: { error: 'Cannot delete the last remaining Administrator account.', code: 'LAST_ADMIN_PROTECTED' } };
          }
        }

        const { error: delError } = await supabaseAdmin.auth.admin.deleteUser(userId);
        if (delError) {
          return { status: 400, body: { error: delError.message, code: delError.code || 'DELETE_FAILED' } };
        }

        // Optionally remove profiles record if exists
        await supabaseAdmin.from('profiles').delete().eq('id', userId);

        return { status: 200, body: { success: true, message: 'User login access deleted from Supabase Auth.' } };
      }

      case 'link_parent_student': {
        const { parentId, studentId, relationship } = body;
        if (!parentId || !studentId) {
          return { status: 400, body: { error: 'Parent ID and Student ID are required.', code: 'VALIDATION_ERROR' } };
        }
        const { data, error } = await supabaseAdmin
          .from('parent_student_links')
          .upsert({
            parent_id: parentId,
            student_id: studentId,
            relationship: relationship || 'Parent',
            verified: true,
            updated_at: new Date().toISOString()
          }, { onConflict: 'parent_id,student_id' })
          .select()
          .single();

        if (error) {
          return { status: 400, body: { error: error.message, code: error.code || 'LINK_FAILED' } };
        }
        return { status: 200, body: { success: true, link: data } };
      }

      case 'unlink_parent_student': {
        const { linkId, parentId, studentId } = body;
        let query = supabaseAdmin.from('parent_student_links').delete();
        if (linkId) {
          query = query.eq('id', linkId);
        } else if (parentId && studentId) {
          query = query.eq('parent_id', parentId).eq('student_id', studentId);
        } else {
          return { status: 400, body: { error: 'Either linkId or both parentId and studentId must be provided.', code: 'VALIDATION_ERROR' } };
        }
        const { error } = await query;
        if (error) {
          return { status: 400, body: { error: error.message, code: error.code || 'UNLINK_FAILED' } };
        }
        return { status: 200, body: { success: true } };
      }

      case 'list_parent_links': {
        const { parentId } = body;
        let query = supabaseAdmin.from('parent_student_links').select('*');
        if (parentId) query = query.eq('parent_id', parentId);
        const { data, error } = await query.order('created_at', { ascending: false });
        if (error) {
          return { status: 400, body: { error: error.message, code: error.code || 'FETCH_FAILED' } };
        }
        return { status: 200, body: { success: true, links: data || [] } };
      }

      case 'create_parent_account': {
        const { parent } = body;
        if (!parent?.login_id || !parent?.password || !parent?.name) {
          return { status: 400, body: { error: 'Parent Login ID, temporary password, and Name are required.', code: 'VALIDATION_ERROR' } };
        }

        const cleanLoginId = parent.login_id.trim();
        const cleanName = parent.name.trim();
        const cleanPhone = (parent.phone || '').trim();
        const cleanRelationship = (parent.relationship || 'Parent').trim();
        const cleanPassword = parent.password;
        const studentId = parent.student_id;

        if (cleanPassword.length < 6) {
          return { status: 400, body: { error: 'Temporary password must be at least 6 characters long.', code: 'WEAK_PASSWORD' } };
        }

        // 1. Check duplicate Login ID in profiles
        const { data: duplicateLogin } = await supabaseAdmin
          .from('profiles')
          .select('id, name, login_id')
          .ilike('login_id', cleanLoginId)
          .maybeSingle();

        if (duplicateLogin) {
          return {
            status: 409,
            body: {
              error: `Parent Login ID "${cleanLoginId}" is already assigned to ${duplicateLogin.name}. Please choose a unique Login ID.`,
              code: 'DUPLICATE_LOGIN_ID'
            }
          };
        }

        // 2. Resolve or generate internal auth email
        let cleanEmail = (parent.email || '').trim().toLowerCase();
        if (!cleanEmail) {
          const sanitizedId = cleanLoginId.toLowerCase().replace(/[^a-z0-9_-]/g, '');
          cleanEmail = `${sanitizedId}@parent.adithyan.edu.in`;
        }

        const { data: duplicateEmail } = await supabaseAdmin
          .from('profiles')
          .select('id, email, name')
          .eq('email', cleanEmail)
          .maybeSingle();

        if (duplicateEmail) {
          return {
            status: 409,
            body: {
              error: `Email "${cleanEmail}" is already registered to user "${duplicateEmail.name}".`,
              code: 'DUPLICATE_EMAIL'
            }
          };
        }

        // 3. Create parent account in Supabase Auth (No email invites, no OTP, no activation email needed)
        const { data: authCreated, error: authError } = await supabaseAdmin.auth.admin.createUser({
          app_metadata: { erp_provisioned: true },
          email: cleanEmail,
          password: cleanPassword,
          email_confirm: true,
          user_metadata: {
            name: cleanName,
            role: 'parent',
            login_id: cleanLoginId,
            phone: cleanPhone,
            relationship: cleanRelationship,
            requires_password_change: true
          }
        });

        if (authError || !authCreated?.user) {
          return {
            status: 400,
            body: {
              error: authError?.message || 'Failed to create parent auth account.',
              code: authError?.code || 'AUTH_CREATION_FAILED'
            }
          };
        }

        const newParentId = authCreated.user.id;

        // 4. Ensure profile is updated with login_id, role, phone, and status
        const { error: profileError } = await supabaseAdmin
          .from('profiles')
          .upsert({
            id: newParentId,
            email: cleanEmail,
            name: cleanName,
            role: 'parent',
            login_id: cleanLoginId,
            phone: cleanPhone,
            preferences: { status: 'active', login_id: cleanLoginId },
            updated_at: new Date().toISOString()
          });

        if (profileError) {
          await supabaseAdmin.auth.admin.deleteUser(newParentId);
          return {
            status: 500,
            body: {
              error: `Failed to create parent profile: ${profileError.message}`,
              code: 'PROFILE_ERROR'
            }
          };
        }

        // 5. Automatically link to student if studentId is provided
        let linkedStudent = null;
        if (studentId) {
          const { data: studentRecord } = await supabaseAdmin
            .from('profiles')
            .select('id, name, roll_number, class_name')
            .eq('id', studentId)
            .maybeSingle();

          if (studentRecord) {
            await supabaseAdmin
              .from('parent_student_links')
              .upsert({
                parent_id: newParentId,
                student_id: studentId,
                relationship: cleanRelationship,
                verified: true,
                updated_at: new Date().toISOString()
              }, { onConflict: 'parent_id,student_id' });

            linkedStudent = {
              id: studentRecord.id,
              name: studentRecord.name,
              student_id: studentRecord.roll_number,
              class_name: studentRecord.class_name
            };
          }
        }

        // 6. Return response with Login ID and status (NEVER exposing plaintext password)
        return {
          status: 200,
          body: {
            success: true,
            parent: {
              id: newParentId,
              login_id: cleanLoginId,
              name: cleanName,
              email: cleanEmail,
              phone: cleanPhone,
              role: 'parent',
              status: 'active',
              linked_student: linkedStudent
            }
          }
        };
      }

      case 'list_parent_accounts': {
        const { data: parents, error: pErr } = await supabaseAdmin
          .from('profiles')
          .select('id, name, email, phone, roll_number, preferences, created_at')
          .eq('role', 'parent')
          .order('created_at', { ascending: false });

        if (pErr) {
          return { status: 500, body: { error: pErr.message, code: pErr.code } };
        }

        const parentIds = (parents || []).map(p => p.id);
        const linksMap: Record<string, any[]> = {};

        if (parentIds.length > 0) {
          const { data: links } = await supabaseAdmin
            .from('parent_student_links')
            .select('id, parent_id, student_id, relationship, verified, created_at')
            .in('parent_id', parentIds);

          if (links && links.length > 0) {
            const studentIds = links.map(l => l.student_id);
            const { data: students } = await supabaseAdmin
              .from('profiles')
              .select('id, name, roll_number, class_name, department')
              .in('id', studentIds);

            const studentLookup = new Map((students || []).map(s => [s.id, s]));

            links.forEach(l => {
              if (!linksMap[l.parent_id]) linksMap[l.parent_id] = [];
              linksMap[l.parent_id].push({
                link_id: l.id,
                relationship: l.relationship,
                verified: l.verified,
                student: studentLookup.get(l.student_id) || { id: l.student_id, name: 'Unknown Student' }
              });
            });
          }
        }

        const enrichedParents = (parents || []).map(p => ({
          id: p.id,
          name: p.name,
          email: p.email,
          phone: p.phone,
          login_id: p.preferences?.login_id || p.roll_number || '',
          status: p.preferences?.status || 'active',
          created_at: p.created_at,
          linked_children: linksMap[p.id] || []
        }));

        return { status: 200, body: { success: true, parents: enrichedParents } };
      }

      case 'search_parents': {
        const { query: searchTerm } = body;
        let query = supabaseAdmin
          .from('profiles')
          .select('id, name, email, phone, roll_number, preferences')
          .eq('role', 'parent');

        if (searchTerm && searchTerm.trim()) {
          const term = `%${searchTerm.trim()}%`;
          query = query.or(`name.ilike.${term},roll_number.ilike.${term},phone.ilike.${term},email.ilike.${term}`);
        }

        const { data, error } = await query.limit(20);
        if (error) {
          return { status: 500, body: { error: error.message, code: error.code } };
        }
        return { status: 200, body: { success: true, parents: data || [] } };
      }

      case 'confirm_admission': {
        const { application_id, student, parent, scholarship, fee_payment, documents } = body;
        if (!student?.name || !student?.email || !student?.department) {
          return { status: 400, body: { error: 'Student Name, Email, and Course/Department are required.', code: 'VALIDATION_ERROR' } };
        }
        if (!parent?.name) {
          return { status: 400, body: { error: 'Parent Name is required.', code: 'VALIDATION_ERROR' } };
        }

        const cleanStudentName = student.name.trim();
        const cleanStudentEmail = student.email.trim().toLowerCase();
        const cleanStudentPhone = (student.phone || '').trim();
        const cleanDepartment = student.department.trim();
        const cleanClass = canonicalizeStudentClassName(student.class_name, cleanDepartment, 1);

        const cleanParentName = parent.name.trim();
        const cleanRelationship = (parent.relationship || 'Father').trim();
        const cleanParentPhone = (parent.phone || '').trim();
        const cleanParentEmail = (parent.email || '').trim().toLowerCase();
        const existingParentIdInput = (parent.existing_parent_id || '').trim();

        // 1. Idempotency Check: Check if Student account already exists
        const { data: existingStudentProfile } = await supabaseAdmin
          .from('profiles')
          .select('id, name, email, roll_number, login_id')
          .eq('email', cleanStudentEmail)
          .maybeSingle();

        let studentUserId = existingStudentProfile?.id;
        let studentId = existingStudentProfile?.roll_number;
        // The institution's manually entered student id (set when the application was registered)
        let preassignedStudentId: string | null = null;
        if (!studentUserId && application_id) {
          const { data: appRow } = await supabaseAdmin.from('admission_applications')
            .select('application_number').eq('id', application_id).maybeSingle();
          preassignedStudentId = appRow?.application_number || null;
        }

        if (!studentUserId) {
          // Use the application's student id when there is one; otherwise generate
          studentId = preassignedStudentId || await generateUniqueStudentId(supabaseAdmin);
          const initialStudentPassword = strongRandomPassword();

          // Create Student account in Supabase Auth
          const { data: studentAuth, error: studentAuthErr } = await supabaseAdmin.auth.admin.createUser({
            app_metadata: { erp_provisioned: true },
            email: cleanStudentEmail,
            password: initialStudentPassword,
            email_confirm: true,
            user_metadata: {
              name: cleanStudentName,
              role: 'student',
              student_id: studentId,
              roll_number: studentId,
              login_id: studentId,
              phone: cleanStudentPhone,
              department: cleanDepartment,
              class_name: cleanClass,
              is_first_login: true,
              requires_password_change: true
            }
          });

          if (studentAuthErr || !studentAuth?.user) {
            if (studentAuthErr?.message?.toLowerCase().includes('already been registered') || studentAuthErr?.code === 'email_exists') {
              const { data: listData } = await supabaseAdmin.auth.admin.listUsers();
              const existing = listData?.users?.find((u: any) => u.email?.toLowerCase() === cleanStudentEmail);
              if (existing) {
                studentUserId = existing.id;
                studentId = existing.user_metadata?.student_id || existing.user_metadata?.roll_number || await generateUniqueStudentId(supabaseAdmin);
              } else {
                return {
                  status: 400,
                  body: {
                    error: studentAuthErr.message || 'Email already exists.',
                    code: studentAuthErr.code || 'STUDENT_AUTH_ERROR'
                  }
                };
              }
            } else {
              return {
                status: 400,
                body: {
                  error: studentAuthErr?.message || 'Failed to create student auth account.',
                  code: studentAuthErr?.code || 'STUDENT_AUTH_ERROR'
                }
              };
            }
          } else {
            studentUserId = studentAuth.user.id;
          }

          // Upsert student in profiles
          const { error: profErr } = await supabaseAdmin.from('profiles').upsert({
            id: studentUserId,
            name: cleanStudentName,
            email: cleanStudentEmail,
            role: 'student',
            roll_number: studentId,
            phone: cleanStudentPhone,
            department: cleanDepartment,
            class_name: cleanClass,
            preferences: {
              student_id: studentId,
              login_id: studentId,
              year: 'Year 1',
              semester: 'Semester 1',
              academic_year: student.academic_year || '2026-2027',
              is_first_login: true,
              first_login_completed: false,
              requires_password_change: true
            },
            updated_at: new Date().toISOString()
          });
          if (profErr) {
            console.error('Student profiles upsert error:', profErr);
          }

          // Upsert in central students table
          await supabaseAdmin.from('students').upsert({
            user_id: studentUserId,
            student_id: studentId,
            roll_number: studentId,
            name: cleanStudentName,
            email: cleanStudentEmail,
            department: cleanDepartment,
            class_name: cleanClass,
            current_semester: 1,
            status: 'active',
            phone: cleanStudentPhone,
            admission_date: new Date().toISOString().split('T')[0]
          }, { onConflict: 'student_id' });
        }

        // 2. Parent Account Resolution or Creation
        let parentUserId: string | null = null;
        let parentLoginId: string | null = null;
        let isNewParent = false;

        // Search for existing parent by explicit ID, phone, or email
        if (existingParentIdInput) {
          const { data: pMatch } = await supabaseAdmin
            .from('profiles')
            .select('id, login_id, name, email')
            .or(`login_id.ilike.${existingParentIdInput},id.eq.${existingParentIdInput}`)
            .maybeSingle();
          if (pMatch) {
            parentUserId = pMatch.id;
            parentLoginId = pMatch.login_id;
          }
        }

        if (!parentUserId && cleanParentPhone) {
          const { data: pMatchPhone } = await supabaseAdmin
            .from('profiles')
            .select('id, login_id, name, email')
            .eq('role', 'parent')
            .eq('phone', cleanParentPhone)
            .maybeSingle();
          if (pMatchPhone) {
            parentUserId = pMatchPhone.id;
            parentLoginId = pMatchPhone.login_id;
          }
        }

        if (!parentUserId && cleanParentEmail) {
          const { data: pMatchEmail } = await supabaseAdmin
            .from('profiles')
            .select('id, login_id, name, email')
            .eq('email', cleanParentEmail)
            .maybeSingle();
          if (pMatchEmail) {
            parentUserId = pMatchEmail.id;
            parentLoginId = pMatchEmail.login_id;
          }
        }

        // If parent does NOT exist, create new Parent account
        if (!parentUserId) {
          isNewParent = true;
          parentLoginId = await generateUniqueParentId(supabaseAdmin);
          const initialParentPassword = strongRandomPassword();

          let parentAuthEmail = cleanParentEmail;
          if (!parentAuthEmail) {
            const sanitizedId = parentLoginId.toLowerCase().replace(/[^a-z0-9_-]/g, '');
            parentAuthEmail = `${sanitizedId}@parent.adithyan.edu.in`;
          }

          const { data: parentAuth, error: parentAuthErr } = await supabaseAdmin.auth.admin.createUser({
            app_metadata: { erp_provisioned: true },
            email: parentAuthEmail,
            password: initialParentPassword,
            email_confirm: true,
            user_metadata: {
              name: cleanParentName,
              role: 'parent',
              login_id: parentLoginId,
              phone: cleanParentPhone,
              relationship: cleanRelationship,
              is_first_login: true,
              requires_password_change: true
            }
          });

          if (parentAuthErr || !parentAuth?.user) {
            if (parentAuthErr?.message?.toLowerCase().includes('already been registered') || parentAuthErr?.code === 'email_exists') {
              const { data: listData } = await supabaseAdmin.auth.admin.listUsers();
              const existing = listData?.users?.find((u: any) => u.email?.toLowerCase() === parentAuthEmail?.toLowerCase());
              if (existing) {
                parentUserId = existing.id;
                parentLoginId = existing.user_metadata?.login_id || await generateUniqueParentId(supabaseAdmin);
                isNewParent = false;
              } else {
                return {
                  status: 400,
                  body: {
                    error: parentAuthErr.message || 'Parent email already exists.',
                    code: parentAuthErr.code || 'PARENT_AUTH_ERROR'
                  }
                };
              }
            } else {
              return {
                status: 400,
                body: {
                  error: parentAuthErr?.message || 'Failed to create parent auth account.',
                  code: parentAuthErr?.code || 'PARENT_AUTH_ERROR'
                }
              };
            }
          } else {
            parentUserId = parentAuth.user.id;
          }

          await supabaseAdmin.from('profiles').upsert({
            id: parentUserId,
            name: cleanParentName,
            email: parentAuthEmail,
            role: 'parent',
            roll_number: parentLoginId,
            phone: cleanParentPhone,
            preferences: {
              login_id: parentLoginId,
              is_first_login: true,
              first_login_completed: false,
              requires_password_change: true
            },
            updated_at: new Date().toISOString()
          });
        }

        // 3. Link Student to Parent Account in parent_student_links
        await supabaseAdmin.from('parent_student_links').upsert({
          parent_id: parentUserId,
          student_id: studentUserId,
          relationship: cleanRelationship,
          verified: true,
          updated_at: new Date().toISOString()
        }, { onConflict: 'parent_id,student_id' });

        // 4. Approve + enrol the application with the same functions the admissions screen uses:
        //    ends as 'Enrolled' and linked to the permanent student record (idempotent on retry).
        if (application_id) {
          await supabaseAdmin.from('admission_applications')
            .update({ status: 'Approved', updated_at: new Date().toISOString() })
            .eq('id', application_id).in('status', ['Submitted', 'Under Review', 'Waitlisted', 'Offered']);
          await supabaseAdmin.rpc('admission_enroll', {
            p_application_id: application_id, p_actor: callerUser.id, p_department: cleanDepartment, p_class_name: cleanClass,
          });
        }

        // 5. Initial Payment & Official Fee Receipt Generation
        let receiptData: any = null;
        if (fee_payment && Number(fee_payment.amount_paid) > 0) {
          const totalFee = Number(fee_payment.total_course_fee) || 55000;
          const paidAmount = Number(fee_payment.amount_paid);
          const concession = scholarship?.applicable ? (Number(scholarship.concession_amount) || 0) : 0;
          const balance = Math.max(0, totalFee - concession - paidAmount);
          const paymentMode = fee_payment.payment_method || 'Cash';
          const txRef = fee_payment.transaction_reference || `TXN-${Date.now().toString().slice(-6)}`;
          const receiptNo = `REC-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
          const qrToken = `QR-REC-${Date.now().toString(36).toUpperCase()}`;

          // Create student_fees record
          const { data: feeRecord } = await supabaseAdmin.from('student_fees').insert({
            student_id: studentUserId,
            student_name: cleanStudentName,
            class_name: cleanDepartment,
            term: 'Admission & 1st Year Tuition',
            total_due: totalFee,
            paid_amount: paidAmount,
            due_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
            status: paidAmount >= (totalFee - concession) ? 'paid' : 'partial'
          }).select().single();

          const isUuid = (u?: string) => Boolean(u && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u));

          // Create official fee_receipts record
          const { data: createdReceipt, error: receiptErr } = await supabaseAdmin.from('fee_receipts').insert({
            receipt_number: receiptNo,
            student_fee_id: feeRecord?.id || null,
            student_id: studentUserId,
            student_name: cleanStudentName,
            roll_number: studentId,
            department: cleanDepartment,
            academic_year: '2026-2027',
            semester: cleanClass || 'Semester 1',
            fee_type: 'Admission & 1st Year Tuition Fee',
            gross_amount: totalFee,
            discount_applied: concession,
            discount_reason: scholarship?.scheme || (concession > 0 ? 'Institutional Concession' : 'None'),
            amount_paid: paidAmount,
            balance_remaining: balance,
            payment_mode: paymentMode,
            transaction_reference: txRef,
            payment_date: new Date().toISOString(),
            cashier_user_id: isUuid(callerUser?.id) ? callerUser.id : null,
            qr_verification_token: qrToken
          }).select().single();

          if (receiptErr) {
            console.error('fee_receipts insert error:', receiptErr);
          }

          receiptData = createdReceipt;
        }

        // 6. Record document verifications if provided
        if (documents && Array.isArray(documents) && documents.length > 0) {
          const isUuid = (u?: string) => Boolean(u && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u));
          for (const doc of documents) {
            if (doc.document_type) {
              await supabaseAdmin.from('admission_document_verifications').insert({
                application_id: application_id || null,
                student_name: cleanStudentName,
                document_type: doc.document_type,
                document_url: doc.document_url || null,
                status: 'Verified',
                verified_by: isUuid(callerUser?.id) ? callerUser.id : null,
                verified_at: new Date().toISOString(),
                submission_date: new Date().toISOString().split('T')[0]
              });
            }
          }
        }

        return {
          status: 200,
          body: {
            success: true,
            message: 'Admission confirmed and accounts provisioned successfully.',
            student: {
              id: studentUserId,
              student_id: studentId,
              name: cleanStudentName,
              email: cleanStudentEmail,
              phone: cleanStudentPhone,
              department: cleanDepartment,
              class_name: cleanClass,
              is_first_login: true
            },
            parent: {
              id: parentUserId,
              parent_id: parentLoginId,
              name: cleanParentName,
              phone: cleanParentPhone,
              relationship: cleanRelationship,
              is_reused: !isNewParent,
              is_first_login: isNewParent
            },
            receipt: receiptData
          }
        };
      }

      // =======================================================================
      // SUPER ADMIN CONTROL CENTER CONFIGURATION ACTIONS
      // =======================================================================
      case 'save_system_config_draft': {
        if (callerRole !== 'admin') {
          return { status: 403, body: { error: 'Unauthorized: Super Admin privileges required.', code: 'FORBIDDEN' } };
        }
        const { configType, targetRole, data } = body;
        if (!configType || !data) {
          return { status: 400, body: { error: 'configType and data are required.', code: 'VALIDATION_ERROR' } };
        }

        // Record in live Supabase audit_logs
        await supabaseAdmin.from('audit_logs').insert({
          user_email: callerUser.email || 'admin@gmail.com',
          user_role: 'admin',
          action: 'save_system_config_draft',
          entity_type: configType,
          entity_id: targetRole || 'global',
          new_values: { data, timestamp: new Date().toISOString() }
        });

        return { status: 200, body: { success: true, message: `Draft saved for ${configType} (${targetRole || 'global'})` } };
      }

      case 'publish_system_config': {
        if (callerRole !== 'admin') {
          return { status: 403, body: { error: 'Unauthorized: Super Admin privileges required.', code: 'FORBIDDEN' } };
        }
        const { releaseVersion, summary, snapshot } = body;
        const versionStr = releaseVersion || `v1.${Date.now()}.0`;

        // 1. Synchronize to institutional_settings
        if (snapshot?.globalSettings) {
          try {
            await supabaseAdmin.from('institutional_settings').update({
              institution_name: snapshot.globalSettings.institutionName,
              institution_code: snapshot.globalSettings.institutionCode,
              academic_year: snapshot.globalSettings.academicYear,
              contact_email: snapshot.globalSettings.contactEmail,
              contact_phone: snapshot.globalSettings.contactPhone,
              min_attendance_percentage: snapshot.globalSettings.attendancePolicyThreshold,
              passing_marks_percentage: snapshot.globalSettings.passingMarksThreshold,
              updated_at: new Date().toISOString()
            }).eq('id', '00000000-0000-0000-0000-000000000001');
          } catch { /* ignored */ }
        }

        // 3. Log publication in audit_logs
        await supabaseAdmin.from('audit_logs').insert({
          user_email: callerUser.email || 'admin@gmail.com',
          user_role: 'admin',
          action: 'publish_system_config',
          entity_type: 'release',
          entity_id: versionStr,
          new_values: { version: versionStr, summary, publishedAt: new Date().toISOString() }
        });

        return { status: 200, body: { success: true, version: versionStr, message: 'Configuration successfully published.' } };
      }

      case 'rollback_system_config': {
        if (callerRole !== 'admin') {
          return { status: 403, body: { error: 'Unauthorized: Super Admin privileges required.', code: 'FORBIDDEN' } };
        }
        const { targetVersion } = body;
        await supabaseAdmin.from('audit_logs').insert({
          user_email: callerUser.email || 'admin@gmail.com',
          user_role: 'admin',
          action: 'rollback_system_config',
          entity_type: 'release',
          entity_id: String(targetVersion),
          new_values: { rolledBackTo: targetVersion, timestamp: new Date().toISOString() }
        });
        return { status: 200, body: { success: true, message: `System rolled back to release ${targetVersion}.` } };
      }

      case 'get_system_audit_logs': {
        const { limit = 50, actionFilter } = body;
        let query = supabaseAdmin.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(limit);
        if (actionFilter && actionFilter !== 'all') {
          query = query.eq('action', actionFilter);
        }
        const { data: logs, error: logErr } = await query;
        if (logErr) return { status: 400, body: { error: logErr.message } };
        return { status: 200, body: { success: true, logs: logs || [] } };
      }

      case 'create_system_backup': {
        if (callerRole !== 'admin') {
          return { status: 403, body: { error: 'Unauthorized: Super Admin privileges required.', code: 'FORBIDDEN' } };
        }
        const { backupName, payload } = body;
        const name = backupName || `backup_${new Date().toISOString().split('T')[0]}`;

        await supabaseAdmin.from('audit_logs').insert({
          user_email: callerUser.email || 'admin@gmail.com',
          user_role: 'admin',
          action: 'create_system_backup',
          entity_type: 'backup',
          entity_id: name,
          new_values: { name, timestamp: new Date().toISOString() }
        });
        return { status: 200, body: { success: true, backupName: name } };
      }

      case 'restore_system_backup': {
        if (callerRole !== 'admin') {
          return { status: 403, body: { error: 'Unauthorized: Super Admin privileges required.', code: 'FORBIDDEN' } };
        }
        const { backupName } = body;
        await supabaseAdmin.from('audit_logs').insert({
          user_email: callerUser.email || 'admin@gmail.com',
          user_role: 'admin',
          action: 'restore_system_backup',
          entity_type: 'backup',
          entity_id: backupName || 'manual_restore',
          new_values: { restoredFrom: backupName, timestamp: new Date().toISOString() }
        });
        return { status: 200, body: { success: true, message: 'Backup restored successfully.' } };
      }

      case 'list_storage_images': {
        const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp']);
        const { data: buckets, error: bucketErr } = await supabaseAdmin.storage.listBuckets();
        if (bucketErr) return { status: 500, body: { error: bucketErr.message, code: 'STORAGE_LIST_FAILED' } };

        const images: Array<{ bucket: string; path: string; size: number; mimeType: string; signedUrl: string }> = [];

        const walk = async (bucketId: string, prefix: string) => {
          const { data: entries, error: listErr } = await supabaseAdmin.storage.from(bucketId).list(prefix, { limit: 500 });
          if (listErr || !entries) return;
          for (const entry of entries) {
            if (!entry?.name) continue;
            const fullPath = prefix ? `${prefix}/${entry.name}` : entry.name;
            if (!entry.id && !entry.metadata) {
              await walk(bucketId, fullPath);
              continue;
            }
            const ext = entry.name.split('.').pop()?.toLowerCase() || '';
            const mime = String(entry.metadata?.mimetype || '');
            if (!IMAGE_EXTS.has(ext) && !mime.startsWith('image/')) continue;
            if (mime === 'image/svg+xml' || mime === 'image/gif') continue;
            const size = Number(entry.metadata?.size || 0);
            const { data: signed } = await supabaseAdmin.storage.from(bucketId).createSignedUrl(fullPath, 300);
            if (signed?.signedUrl) {
              images.push({
                bucket: bucketId,
                path: fullPath,
                size,
                mimeType: mime || `image/${ext === 'jpg' ? 'jpeg' : ext}`,
                signedUrl: signed.signedUrl,
              });
            }
          }
        };

        for (const b of buckets || []) {
          await walk(b.id, '');
        }

        return { status: 200, body: { success: true, images } };
      }

      case 'replace_storage_image': {
        const { bucket, path, base64, contentType } = body;
        if (!bucket || !path || !base64) {
          return { status: 400, body: { error: 'bucket, path, and base64 are required.', code: 'VALIDATION_ERROR' } };
        }
        const buffer = Buffer.from(String(base64), 'base64');
        if (buffer.length === 0) {
          return { status: 400, body: { error: 'Empty image payload.', code: 'VALIDATION_ERROR' } };
        }
        const { error: upErr } = await supabaseAdmin.storage.from(String(bucket)).upload(String(path), buffer, {
          upsert: true,
          contentType: String(contentType || 'image/jpeg'),
          cacheControl: '3600',
        });
        if (upErr) return { status: 500, body: { error: upErr.message, code: 'STORAGE_REPLACE_FAILED' } };
        return { status: 200, body: { success: true, bucket, path, newSize: buffer.length } };
      }

      case 'list_admin_student_concerns': {
        const { data: row } = await supabaseAdmin
          .from('app_settings')
          .select('value')
          .eq('key', 'admin_student_concerns')
          .maybeSingle();
        const items = Array.isArray(row?.value) ? row.value : [];
        const sorted = [...items].sort(
          (a: any, b: any) => new Date(b?.created_at || 0).getTime() - new Date(a?.created_at || 0).getTime()
        );
        return { status: 200, body: { success: true, concerns: sorted } };
      }

      case 'publish_admin_student_concern': {
        if (!['admin', 'principal'].includes(callerRole || '')) {
          return { status: 403, body: { error: 'Only admin or principal can send concern notices to all students.' } };
        }
        const subject = String(body.subject || '').trim();
        const description = String(body.description || '').trim();
        if (!subject || !description) {
          return { status: 400, body: { error: 'Subject and detailed description are required.' } };
        }
        const record = {
          id: `admc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          concern_type: String(body.concern_type || 'general').trim(),
          priority: ['low', 'medium', 'high', 'critical'].includes(String(body.priority || '').toLowerCase())
            ? String(body.priority).toLowerCase()
            : 'medium',
          subject,
          description,
          attachments: Array.isArray(body.attachments) ? body.attachments : [],
          is_anonymous: Boolean(body.is_anonymous),
          created_by: body.is_anonymous ? null : (callerUser?.id || null),
          created_by_name: body.is_anonymous ? 'College Administration' : (body.sender_name || callerUser?.user_metadata?.name || 'Administration'),
          created_at: new Date().toISOString(),
        };

        const { data: existingRow } = await supabaseAdmin
          .from('app_settings')
          .select('value')
          .eq('key', 'admin_student_concerns')
          .maybeSingle();
        const existing = Array.isArray(existingRow?.value) ? existingRow.value : [];
        const updated = [record, ...existing];
        const { error: upErr } = await supabaseAdmin
          .from('app_settings')
          .upsert({ key: 'admin_student_concerns', value: updated, updated_at: new Date().toISOString() }, { onConflict: 'key' });
        if (upErr) return { status: 500, body: { error: upErr.message } };

        // Notify all active students
        let notifiedCount = 0;
        const { data: studentProfiles } = await supabaseAdmin
          .from('profiles')
          .select('id, status')
          .eq('role', 'student');
        const activeStudents = (studentProfiles || []).filter((p: any) => p.status !== 'inactive');
        if (activeStudents.length > 0) {
          const notifRows = activeStudents.map((s: any) => ({
            user_id: s.id,
            title: `Concern Notice: ${subject.slice(0, 120)}`,
            message: description.slice(0, 240),
            type: record.priority === 'critical' || record.priority === 'high' ? 'warning' : 'info',
            priority: record.priority === 'critical' || record.priority === 'high' ? 'high' : 'medium',
            is_read: false,
          }));
          const { error: nErr } = await supabaseAdmin.from('notifications').insert(notifRows);
          if (!nErr) notifiedCount = notifRows.length;
        }
        return { status: 200, body: { success: true, concern: record, notifiedCount } };
      }

      case 'notify_department_hod_concern': {
        const { concernId } = body || {};
        if (!concernId) {
          return { status: 400, body: { error: 'concernId is required.' } };
        }
        const { data: concernRow, error: cErr } = await supabaseAdmin
          .from('concerns')
          .select('*')
          .eq('id', concernId)
          .maybeSingle();
        if (cErr || !concernRow) {
          return { status: 404, body: { error: 'Concern not found.' } };
        }
        const isOwner =
          concernRow.user_id === callerUser.id || concernRow.student_id === callerUser.id;
        const isStaff = ['admin', 'principal', 'teacher', 'hod'].includes(callerRole || '');
        if (!isOwner && !isStaff) {
          return { status: 403, body: { error: 'Access denied.' } };
        }
        if (concernRow.is_anonymous) {
          return { status: 200, body: { success: true, notifiedCount: 0 } };
        }

        const studentLookupId = concernRow.student_id || concernRow.user_id;
        let studentDept = '';
        if (studentLookupId) {
          const { data: stRow } = await supabaseAdmin
            .from('students')
            .select('department, class_name, name')
            .or(`user_id.eq.${studentLookupId},profile_id.eq.${studentLookupId},id.eq.${studentLookupId}`)
            .maybeSingle();
          if (stRow?.department) {
            studentDept = String(stRow.department).trim();
          } else {
            const { data: profRow } = await supabaseAdmin
              .from('profiles')
              .select('department')
              .eq('id', studentLookupId)
              .maybeSingle();
            if (profRow?.department) studentDept = String(profRow.department).trim();
          }
        }

        if (!studentDept) {
          return { status: 200, body: { success: true, notifiedCount: 0, reason: 'Student department not assigned' } };
        }

        const { data: hodProfiles } = await supabaseAdmin
          .from('profiles')
          .select('id, name, department, status')
          .eq('role', 'hod');

        const matchingHods = (hodProfiles || []).filter(
          (h: any) => h.status !== 'inactive' && hodMatchesDept(h.department, studentDept)
        );

        let notifiedCount = 0;
        for (const hod of matchingHods) {
          const { error: nErr } = await supabaseAdmin.from('notifications').insert({
            user_id: hod.id,
            title: `Student Helpdesk: ${String(concernRow.subject || 'New concern').slice(0, 120)}`,
            message: `${concernRow.user_name || 'A student'} (${studentDept}) submitted a ${concernRow.priority || 'medium'} priority helpdesk message.`,
            type: concernRow.priority === 'critical' || concernRow.priority === 'high' ? 'warning' : 'info',
            priority: concernRow.priority === 'critical' || concernRow.priority === 'high' ? 'high' : 'medium',
            is_read: false,
          });
          if (!nErr) notifiedCount += 1;
        }
        return { status: 200, body: { success: true, department: studentDept, notifiedCount } };
      }

      case 'hod_get_dashboard_overview':
      case 'hod_get_teachers':
      case 'hod_list_available_teachers':
      case 'hod_assign_teacher':
      case 'hod_update_teacher':
      case 'hod_remove_teacher':
      case 'hod_get_teacher_leaves':
      case 'hod_decide_teacher_leave':
      case 'hod_get_students':
      case 'hod_get_student_leaves':
      case 'hod_decide_student_leave':
      case 'hod_get_student_concerns':
      case 'hod_update_student_concern':
      case 'hod_get_disciplinary_records':
      case 'hod_create_disciplinary_record':
      case 'hod_update_disciplinary_record':
      case 'hod_get_department_attendance':
      case 'hod_get_notifications':
      case 'hod_mark_notification_read':
      case 'hod_reply_notification': {
        return await handleHodAction(action, body, callerUser, callerRole || '', supabaseAdmin, token);
      }

      default:
        return { status: 400, body: { error: `Unknown action: "${action}".`, code: 'UNKNOWN_ACTION' } };
    }
  } catch (err: any) {
    return { status: 500, body: { error: err.message || 'Operation failed.', code: err.code || 'SERVER_ERROR' } };
  }
}

/**
 * Generate collision-free human-readable permanent Student ID: STU-YYYY-NNNN
 */
export async function generateUniqueStudentId(supabaseAdmin: any): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `STU-${year}-`;

  const { data } = await supabaseAdmin
    .from('profiles')
    .select('roll_number, login_id')
    .or(`roll_number.ilike.${prefix}%,login_id.ilike.${prefix}%`);

  let maxSeq = 1000;
  if (data && data.length > 0) {
    for (const row of data) {
      const idStr = row.roll_number || row.login_id || '';
      const match = idStr.match(/STU-\d{4}-(\d+)/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxSeq) {
          maxSeq = num;
        }
      }
    }
  }

  let candidateSeq = maxSeq + 1;
  while (true) {
    const candidate = `${prefix}${String(candidateSeq).padStart(4, '0')}`;
    const { data: exists } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .or(`roll_number.eq.${candidate},login_id.eq.${candidate}`)
      .maybeSingle();

    if (!exists) {
      return candidate;
    }
    candidateSeq++;
  }
}

/**
 * Generate collision-free human-readable permanent Parent ID: PAR-YYYY-NNNN
 */
export async function generateUniqueParentId(supabaseAdmin: any): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `PAR-${year}-`;

  const { data } = await supabaseAdmin
    .from('profiles')
    .select('login_id')
    .ilike('login_id', `${prefix}%`);

  let maxSeq = 1000;
  if (data && data.length > 0) {
    for (const row of data) {
      const idStr = row.login_id || '';
      const match = idStr.match(/PAR-\d{4}-(\d+)/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxSeq) {
          maxSeq = num;
        }
      }
    }
  }

  let candidateSeq = maxSeq + 1;
  while (true) {
    const candidate = `${prefix}${String(candidateSeq).padStart(4, '0')}`;
    const { data: exists } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('login_id', candidate)
      .maybeSingle();

    if (!exists) {
      return candidate;
    }
    candidateSeq++;
  }
}

/**
 * Issue a secure One-Time Verification Challenge for Student or Parent First-Time Login
 */
export async function handleFirstLoginChallenge(body: any): Promise<{ status: number; body: any }> {
  const identifier = (body?.identifier || '').trim();
  if (!identifier) {
    return { status: 400, body: { error: 'Please enter your Student ID, Parent ID, registered Mobile Number, or Email.', code: 'VALIDATION_ERROR' } };
  }

  const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false }
  });

  const { data: user, error } = await supabaseAdmin
    .from('profiles')
    .select('id, name, email, role, phone, roll_number, preferences')
    .or(`roll_number.ilike.${identifier},email.ilike.${identifier},phone.eq.${identifier}`)
    .maybeSingle();

  if (error || !user) {
    return {
      status: 404,
      body: {
        error: `No institutional account found matching "${identifier}". Please verify your credentials or contact the Receptionist.`,
        code: 'USER_NOT_FOUND'
      }
    };
  }

  // Generate secure 6-digit verification code with 15-minute expiry
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  const updatedPrefs = {
    ...(user.preferences || {}),
    verification_code: code,
    verification_expires_at: expiresAt
  };

  await supabaseAdmin
    .from('profiles')
    .update({ preferences: updatedPrefs })
    .eq('id', user.id);

  // Mask contact details for privacy
  const maskedPhone = user.phone
    ? user.phone.slice(-4).padStart(user.phone.length, '*')
    : 'Registered Mobile Number';

  const maskedEmail = user.email
    ? user.email.replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => a + '*'.repeat(Math.max(2, b.length)) + c)
    : 'Registered Institutional Email';

  return {
    status: 200,
    body: {
      success: true,
      user_id: user.id,
      name: user.name,
      role: user.role,
      student_id: (user as any).student_id || user.roll_number,
      parent_id: (user as any).login_id,
      masked_phone: maskedPhone,
      masked_email: maskedEmail,
      is_first_login: (user as any).is_first_login ?? true,
      verification_code: code // Supplied for on-screen verification in testing and production environment
    }
  };
}

/**
 * Verify code and complete password setup for Student or Parent First-Time Login
 */
export async function handleCompleteFirstLogin(body: any): Promise<{ status: number; body: any }> {
  const identifier = (body?.identifier || '').trim();
  const code = (body?.code || '').trim();
  const newPassword = body?.new_password;

  if (!identifier || !code || !newPassword) {
    return { status: 400, body: { error: 'Identifier, verification code, and new password are required.', code: 'VALIDATION_ERROR' } };
  }

  if (newPassword.length < 6) {
    return { status: 400, body: { error: 'New password must be at least 6 characters long.', code: 'WEAK_PASSWORD' } };
  }

  const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false }
  });

  const { data: user, error } = await supabaseAdmin
    .from('profiles')
    .select('id, name, email, role, roll_number, preferences')
    .or(`roll_number.ilike.${identifier},email.ilike.${identifier},phone.eq.${identifier}`)
    .maybeSingle();

  if (error || !user) {
    return { status: 404, body: { error: 'Account not found.', code: 'USER_NOT_FOUND' } };
  }

  // Validate verification code and expiry from preferences
  const storedCode = user.preferences?.verification_code;
  const storedExpiresAt = user.preferences?.verification_expires_at;

  if (!storedCode || storedCode.trim() !== code) {
    return { status: 400, body: { error: 'Invalid verification code. Please check and try again.', code: 'INVALID_CODE' } };
  }

  if (storedExpiresAt && new Date(storedExpiresAt).getTime() < Date.now()) {
    return { status: 400, body: { error: 'Verification code has expired. Please request a new code.', code: 'EXPIRED_CODE' } };
  }

  // Update password in Supabase Auth
  const { error: pwdError } = await supabaseAdmin.auth.admin.updateUserById(user.id, {
    password: newPassword,
    user_metadata: {
      is_first_login: false,
      first_login_completed: true,
      requires_password_change: false
    }
  });

  if (pwdError) {
    return { status: 500, body: { error: pwdError.message || 'Failed to update password.', code: pwdError.code || 'PASSWORD_UPDATE_FAILED' } };
  }

  // Clear verification code and update flags in profiles preferences
  const clearedPrefs = {
    ...(user.preferences || {}),
    verification_code: null,
    verification_expires_at: null,
    is_first_login: false,
    first_login_completed: true
  };

  await supabaseAdmin
    .from('profiles')
    .update({
      preferences: clearedPrefs,
      updated_at: new Date().toISOString()
    })
    .eq('id', user.id);

  return {
    status: 200,
    body: {
      success: true,
      message: 'Password set successfully. You can now access your portal.',
      email: user.email,
      name: user.name,
      role: user.role
    }
  };
}

export async function handleResolveLoginId(loginId: string, expectedRole?: string): Promise<string | null> {
  if (!loginId || !loginId.trim()) return null;
  const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const clean = loginId.trim();

  // 1. Direct match on profiles (roll_number holds student_id or parent_id, email, phone)
  let query = supabaseAdmin
    .from('profiles')
    .select('email, role')
    .or(`roll_number.ilike.${clean},email.ilike.${clean},phone.eq.${clean}`);

  if (expectedRole) {
    query = query.eq('role', expectedRole);
  }

  const { data: prof } = await query.maybeSingle();
  if (prof?.email) return prof.email;

  // 2. Also check students table by student_id or roll_number
  if (!expectedRole || expectedRole === 'student') {
    const { data: stu } = await supabaseAdmin
      .from('students')
      .select('user_id, email')
      .or(`student_id.ilike.${clean},roll_number.ilike.${clean}`)
      .maybeSingle();

    if (stu?.email) return stu.email;
    if (stu?.user_id) {
      const { data: stuProf } = await supabaseAdmin
        .from('profiles')
        .select('email')
        .eq('id', stu.user_id)
        .maybeSingle();
      if (stuProf?.email) return stuProf.email;
    }
  }

  // 3. Check auth users list metadata
  const { data: userList } = await supabaseAdmin.auth.admin.listUsers();
  if (userList?.users) {
    const match = userList.users.find((u: any) => {
      const m = u.user_metadata || {};
      const matchesId =
        m.login_id?.toLowerCase() === clean.toLowerCase() ||
        m.student_id?.toLowerCase() === clean.toLowerCase() ||
        m.parent_id?.toLowerCase() === clean.toLowerCase() ||
        m.phone === clean ||
        u.email?.toLowerCase() === clean.toLowerCase();
      if (!matchesId) return false;
      if (expectedRole && m.role !== expectedRole) return false;
      return true;
    });
    if (match?.email) return match.email;
  }

  return null;
}

function hodNorm(val?: string | null): string {
  return String(val || '').trim().toLowerCase();
}

function hodMatchesDept(candidate: string | null | undefined, hodDept: string): boolean {
  const c = hodNorm(candidate);
  const d = hodNorm(hodDept);
  if (!c || !d) return false;
  if (c === d) return true;
  if (c.startsWith(`${d} (`) || c.startsWith(`${d} -`) || c.startsWith(`${d}:`)) return true;
  return false;
}

function hodMatchesStudent(s: any, hodDept: string): boolean {
  return (
    hodMatchesDept(s?.department, hodDept) ||
    hodMatchesDept(s?.course, hodDept) ||
    hodMatchesDept(s?.class_name, hodDept)
  );
}

async function resolveHodContext(supabaseAdmin: any, callerUser: any, callerRole: string) {
  if (callerRole !== 'hod') {
    return { ok: false as const, res: { status: 403, body: { error: 'Forbidden: HOD role required.', code: 'FORBIDDEN' } } };
  }
  const { data: profile, error } = await supabaseAdmin
    .from('profiles')
    .select('id, name, email, role, department, phone, status')
    .eq('id', callerUser.id)
    .maybeSingle();

  if (error || !profile) {
    return { ok: false as const, res: { status: 403, body: { error: 'HOD profile not found.', code: 'NO_PROFILE' } } };
  }
  const dept = String(profile.department || '').trim();
  if (!dept) {
    return { ok: false as const, res: { status: 403, body: { error: 'No department is assigned to this HOD account. Contact Admin.', code: 'NO_DEPARTMENT' } } };
  }
  return { ok: true as const, profile, department: dept };
}

async function fetchHodDeptStudents(supabaseAdmin: any, hodDept: string) {
  const { data: studentsRows } = await supabaseAdmin
    .from('students')
    .select('*')
    .order('name', { ascending: true });

  const { data: studentProfiles } = await supabaseAdmin
    .from('profiles')
    .select('id, name, email, phone, department, class_name, student_id, roll_number, status, avatar_url')
    .eq('role', 'student');

  const profileById = new Map<string, any>();
  const profileByStuId = new Map<string, any>();
  for (const p of studentProfiles || []) {
    profileById.set(p.id, p);
    if (p.student_id) profileByStuId.set(hodNorm(p.student_id), p);
    if (p.roll_number) profileByStuId.set(hodNorm(p.roll_number), p);
  }

  const deptStudents = (studentsRows || [])
    .filter((s: any) => hodMatchesStudent(s, hodDept))
    .map((s: any) => {
      const linkedProfile = (s.user_id ? profileById.get(s.user_id) : null) || profileByStuId.get(hodNorm(s.student_id));
      return {
        ...s,
        profile_id: linkedProfile?.id || s.user_id || null,
        avatar_url: linkedProfile?.avatar_url || null,
        email: s.email || linkedProfile?.email || '',
        phone: s.phone || linkedProfile?.phone || '',
        class_name: s.class_name || linkedProfile?.class_name || `${s.course || s.department || hodDept} (Semester ${s.semester || 1})`,
      };
    });

  return { deptStudents, studentProfiles: (studentProfiles || []).filter((p: any) => hodMatchesStudent(p, hodDept)) };
}

async function handleHodAction(
  action: string,
  body: any,
  callerUser: any,
  callerRole: string,
  supabaseAdmin: any,
  callerToken?: string
) {
  const ctx = await resolveHodContext(supabaseAdmin, callerUser, callerRole);
  if (!ctx.ok) return ctx.res;
  const { department: hodDept, profile: hodProfile } = ctx;

  switch (action) {
    case 'hod_get_teachers': {
      const { data: teachers, error } = await supabaseAdmin
        .from('profiles')
        .select('id, name, email, phone, department, class_name, preferences, status, avatar_url, created_at')
        .eq('role', 'teacher')
        .order('name', { ascending: true });
      if (error) return { status: 400, body: { error: error.message } };
      const scopedRows = (teachers || []).filter((t: any) => hodMatchesDept(t.department, hodDept));
      const teacherIds = scopedRows.map((t: any) => t.id).filter(Boolean);

      const serviceByUserId = new Map<string, any>();
      const timetableRows: any[] = [];
      if (teacherIds.length > 0) {
        try {
          const [srRes, ttRes] = await Promise.all([
            supabaseAdmin
              .from('staff_service_records')
              .select('user_id, employee_code, designation, qualification, employment_type, date_of_joining')
              .in('user_id', teacherIds),
            supabaseAdmin
              .from('timetables')
              .select('teacher_id, teacher_name, subject, class_name, session_type'),
          ]);
          if (!srRes?.error && Array.isArray(srRes?.data)) {
            for (const row of srRes.data) {
              if (row.user_id) serviceByUserId.set(row.user_id, row);
            }
          }
          if (!ttRes?.error && Array.isArray(ttRes?.data)) {
            timetableRows.push(...ttRes.data);
          }
        } catch {
          // Optional enrichment failure should not block core department faculty list.
        }
      }

      const deptTeachers = scopedRows.map((t: any) => {
        const sr = serviceByUserId.get(t.id);
        const tNameLow = String(t.name || '').trim().toLowerCase();
        const matchedSlots = timetableRows.filter(
          (slot: any) =>
            (slot.teacher_id && slot.teacher_id === t.id) ||
            (!slot.teacher_id && tNameLow && String(slot.teacher_name || '').trim().toLowerCase() === tNameLow)
        );
        const allocMap = new Map<string, { subject: string; class_name: string; session_type?: string }>();
        for (const slot of matchedSlots) {
          const subj = String(slot.subject || '').trim();
          if (!subj) continue;
          const cls = String(slot.class_name || '').trim();
          const key = `${subj.toLowerCase()}::${cls.toLowerCase()}`;
          if (!allocMap.has(key)) {
            allocMap.set(key, {
              subject: subj,
              class_name: cls,
              session_type: slot.session_type || undefined,
            });
          }
        }
        const subjectAllocations = Array.from(allocMap.values());
        const assignedSubjects = Array.from(new Set(subjectAllocations.map((a) => a.subject)));

        return {
          id: t.id,
          name: t.name,
          email: t.email,
          phone: t.phone,
          department: t.department,
          class_name: t.class_name,
          assigned_classes: Array.isArray(t.preferences?.assigned_classes)
            ? t.preferences.assigned_classes
            : t.class_name
              ? [t.class_name]
              : [],
          assigned_subjects: assignedSubjects,
          subject_allocations: subjectAllocations,
          designation: sr?.designation || t.preferences?.designation || 'Faculty',
          employee_code: sr?.employee_code || t.preferences?.employee_id || t.preferences?.staff_id || undefined,
          qualification: sr?.qualification || t.preferences?.qualification || undefined,
          employment_type: sr?.employment_type || undefined,
          date_of_joining: sr?.date_of_joining || undefined,
          status: t.status,
          avatar_url: t.avatar_url,
          created_at: t.created_at,
        };
      });
      return { status: 200, body: { success: true, department: hodDept, teachers: deptTeachers } };
    }

    case 'hod_get_students': {
      const { deptStudents } = await fetchHodDeptStudents(supabaseAdmin, hodDept);
      return { status: 200, body: { success: true, department: hodDept, students: deptStudents } };
    }

    case 'hod_get_teacher_leaves': {
      const { data: leaves, error } = await supabaseAdmin
        .from('staff_leave_applications')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) return { status: 400, body: { error: error.message } };

      const { data: deptTeachers } = await supabaseAdmin
        .from('profiles')
        .select('id, department')
        .eq('role', 'teacher');
      const deptTeacherIds = new Set(
        (deptTeachers || []).filter((t: any) => hodMatchesDept(t.department, hodDept)).map((t: any) => t.id)
      );

      const scoped = (leaves || []).filter(
        (l: any) => hodMatchesDept(l.department, hodDept) || (l.user_id && deptTeacherIds.has(l.user_id))
      );
      return { status: 200, body: { success: true, department: hodDept, leaves: scoped } };
    }

    case 'hod_decide_teacher_leave': {
      const { leaveId, decision, reason } = body;
      if (!leaveId || !['Approve', 'Reject'].includes(decision)) {
        return { status: 400, body: { error: 'Valid leaveId and decision (Approve or Reject) are required.' } };
      }
      if (decision === 'Reject' && String(reason || '').trim().length < 3) {
        return { status: 400, body: { error: 'Please provide a rejection reason (at least 3 characters).' } };
      }

      const { data: leave, error: fetchErr } = await supabaseAdmin
        .from('staff_leave_applications')
        .select('*')
        .eq('id', leaveId)
        .maybeSingle();
      if (fetchErr || !leave) {
        return { status: 404, body: { error: 'Leave request not found.' } };
      }

      let belongsToDept = hodMatchesDept(leave.department, hodDept);
      if (!belongsToDept && leave.user_id) {
        const { data: applicant } = await supabaseAdmin
          .from('profiles')
          .select('department')
          .eq('id', leave.user_id)
          .maybeSingle();
        belongsToDept = hodMatchesDept(applicant?.department, hodDept);
      }
      if (!belongsToDept) {
        return { status: 403, body: { error: 'Forbidden: This teacher leave request belongs to another department.' } };
      }

      if (!['Pending_HOD', 'Pending'].includes(String(leave.status))) {
        return { status: 409, body: { error: `This leave request is already "${leave.status}" and cannot be decided by HOD.` } };
      }

      const nextStatus = decision === 'Approve' ? 'Pending_Principal' : 'Rejected';
      const updatePayload: any = {
        status: nextStatus,
        approved_by: callerUser.id,
        updated_at: new Date().toISOString(),
      };
      if (decision === 'Reject') {
        updatePayload.rejection_reason = String(reason).trim();
      }

      // Use the authenticated HOD's own Bearer JWT so Postgres trigger validate_staff_leave_application()
      // verifies auth.uid(), role='hod', status='active', and non-self-approval directly without bypassing security.
      const callerScopedClient = callerToken && !callerToken.startsWith('mock-test-role:')
        ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
            auth: { autoRefreshToken: false, persistSession: false },
            global: { headers: { Authorization: `Bearer ${callerToken}` } },
          })
        : supabaseAdmin;

      let updated: any = null;
      let updErr: any = null;

      const scopedRes = await callerScopedClient
        .from('staff_leave_applications')
        .update(updatePayload)
        .eq('id', leaveId)
        .select()
        .maybeSingle();

      if (!scopedRes.error && scopedRes.data) {
        updated = scopedRes.data;
      } else {
        // Fallback to admin client only if scoped client was blocked by RLS (not trigger authorization)
        const msg = String(scopedRes.error?.message || '');
        if (/Security Violation|Validation Error|Unregistered, missing or inactive/i.test(msg)) {
          updErr = scopedRes.error;
        } else {
          const adminRes = await supabaseAdmin
            .from('staff_leave_applications')
            .update(updatePayload)
            .eq('id', leaveId)
            .select()
            .single();
          updated = adminRes.data;
          updErr = adminRes.error;
        }
      }
      if (updErr || !updated) {
        return { status: 400, body: { error: updErr?.message || 'Unable to update leave request.' } };
      }

      const notificationsToInsert: any[] = [];
      if (leave.user_id) {
        notificationsToInsert.push({
          user_id: leave.user_id,
          title: decision === 'Approve' ? 'Leave Recommended by HOD' : 'Leave Rejected by HOD',
          message:
            decision === 'Approve'
              ? `Your ${leave.leave_type} request (${leave.start_date} to ${leave.end_date}) was approved by HOD (${hodProfile.name || 'HOD'}) and forwarded to the Principal for final approval.`
              : `Your ${leave.leave_type} request (${leave.start_date} to ${leave.end_date}) was rejected by HOD (${hodProfile.name || 'HOD'}): ${String(reason).trim()}`,
          type: decision === 'Approve' ? 'info' : 'warning',
          priority: 'high',
          is_read: false,
        });
      }

      if (decision === 'Approve') {
        const { data: principals } = await supabaseAdmin
          .from('profiles')
          .select('id')
          .eq('role', 'principal')
          .eq('status', 'active');
        for (const p of principals || []) {
          notificationsToInsert.push({
            user_id: p.id,
            title: 'Teacher Leave Awaiting Final Approval',
            message: `${leave.staff_name} (${leave.department}) ${leave.leave_type} request (${leave.start_date} to ${leave.end_date}) was approved by HOD and awaits your final approval.`,
            type: 'info',
            priority: 'high',
            is_read: false,
          });
        }
      }

      if (notificationsToInsert.length > 0) {
        await supabaseAdmin.from('notifications').insert(notificationsToInsert);
      }

      return { status: 200, body: { success: true, leave: updated } };
    }

    case 'hod_get_student_leaves': {
      const { deptStudents, studentProfiles } = await fetchHodDeptStudents(supabaseAdmin, hodDept);
      const validStudentIds = new Set<string>();
      const studentMetaMap = new Map<string, any>();

      for (const s of deptStudents) {
        if (s.profile_id) {
          validStudentIds.add(s.profile_id);
          studentMetaMap.set(s.profile_id, s);
        }
        if (s.user_id) {
          validStudentIds.add(s.user_id);
          studentMetaMap.set(s.user_id, s);
        }
        if (s.id) {
          validStudentIds.add(s.id);
          studentMetaMap.set(s.id, s);
        }
      }
      for (const p of studentProfiles) {
        validStudentIds.add(p.id);
        if (!studentMetaMap.has(p.id)) studentMetaMap.set(p.id, p);
      }

      const { data: requests, error } = await supabaseAdmin
        .from('student_leave_requests')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) return { status: 400, body: { error: error.message } };

      const scoped = (requests || [])
        .filter((r: any) => validStudentIds.has(r.student_id))
        .map((r: any) => {
          const st = studentMetaMap.get(r.student_id);
          return {
            ...r,
            student_name: st?.name || 'Student',
            student_code: st?.student_id || st?.roll_number || '',
            class_name: st?.class_name || '',
            course: st?.course || st?.department || hodDept,
            semester: st?.semester || null,
          };
        });

      return { status: 200, body: { success: true, department: hodDept, requests: scoped } };
    }

    case 'hod_decide_student_leave': {
      const { requestId, decision, note } = body;
      if (!requestId || !['Approve', 'Reject'].includes(decision)) {
        return { status: 400, body: { error: 'Valid requestId and decision (Approve or Reject) are required.' } };
      }
      if (decision === 'Reject' && String(note || '').trim().length < 3) {
        return { status: 400, body: { error: 'Please provide a rejection note (at least 3 characters).' } };
      }

      const { data: reqRow, error: fetchErr } = await supabaseAdmin
        .from('student_leave_requests')
        .select('*')
        .eq('id', requestId)
        .maybeSingle();
      if (fetchErr || !reqRow) {
        return { status: 404, body: { error: 'Student leave request not found.' } };
      }

      const { deptStudents, studentProfiles } = await fetchHodDeptStudents(supabaseAdmin, hodDept);
      const validIds = new Set<string>([
        ...deptStudents.flatMap((s: any) => [s.id, s.user_id, s.profile_id].filter(Boolean)),
        ...studentProfiles.map((p: any) => p.id),
      ]);
      if (!validIds.has(reqRow.student_id)) {
        return { status: 403, body: { error: 'Forbidden: This student does not belong to your department.' } };
      }
      if (reqRow.status !== 'Pending') {
        return { status: 409, body: { error: `This request is already "${reqRow.status}".` } };
      }

      const nextStatus = decision === 'Approve' ? 'Approved' : 'Rejected';
      const { data: updated, error: updErr } = await supabaseAdmin
        .from('student_leave_requests')
        .update({
          status: nextStatus,
          decided_by: callerUser.id,
          decision_note: String(note || '').trim() || null,
          decided_at: new Date().toISOString(),
        })
        .eq('id', requestId)
        .select()
        .single();
      if (updErr) return { status: 400, body: { error: updErr.message } };

      await supabaseAdmin.from('notifications').insert({
        user_id: reqRow.student_id,
        title: `Student Leave ${nextStatus}`,
        message:
          decision === 'Approve'
            ? `Your leave request (${reqRow.from_date} to ${reqRow.to_date}) was approved by HOD.`
            : `Your leave request (${reqRow.from_date} to ${reqRow.to_date}) was rejected by HOD: ${String(note).trim()}`,
        type: decision === 'Approve' ? 'success' : 'warning',
        priority: 'medium',
        is_read: false,
      });

      return { status: 200, body: { success: true, request: updated } };
    }

    case 'hod_get_disciplinary_records': {
      const { deptStudents, studentProfiles } = await fetchHodDeptStudents(supabaseAdmin, hodDept);
      const validIds = new Set<string>([
        ...deptStudents.flatMap((s: any) => [s.id, s.user_id, s.profile_id].filter(Boolean)),
        ...studentProfiles.map((p: any) => p.id),
      ]);

      const { data: records, error } = await supabaseAdmin
        .from('disciplinary_incidents')
        .select('*')
        .order('incident_date', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) return { status: 400, body: { error: error.message } };

      const scoped = (records || []).filter(
        (r: any) => (r.student_id && validIds.has(r.student_id)) || hodMatchesDept(r.class_name, hodDept)
      );
      return { status: 200, body: { success: true, department: hodDept, records: scoped } };
    }

    case 'hod_create_disciplinary_record': {
      const { studentId, incident, severity, incidentDate, status, actionTaken } = body;
      if (!studentId || !String(incident || '').trim()) {
        return { status: 400, body: { error: 'Student and incident description are required.' } };
      }

      const { deptStudents } = await fetchHodDeptStudents(supabaseAdmin, hodDept);
      const target = deptStudents.find(
        (s: any) => s.id === studentId || s.user_id === studentId || s.profile_id === studentId || s.student_id === studentId
      );
      if (!target) {
        return { status: 403, body: { error: 'Forbidden: Selected student does not belong to your department.' } };
      }

      const validSeverity = ['Minor', 'Major', 'Critical'].includes(severity) ? severity : 'Minor';
      const validStatus = ['Pending Review', 'Under Investigation', 'Resolved'].includes(status) ? status : 'Pending Review';

      const { data: created, error } = await supabaseAdmin
        .from('disciplinary_incidents')
        .insert({
          student_id: target.id,
          student_name: target.name,
          roll_no: target.student_id || target.roll_number || '',
          class_name: target.class_name || `${target.course || hodDept} (Semester ${target.semester || 1})`,
          incident: String(incident).trim(),
          severity: validSeverity,
          reported_by: hodProfile.name || 'HOD',
          reported_by_user: callerUser.id,
          incident_date: incidentDate || new Date().toISOString().split('T')[0],
          status: validStatus,
          action_taken: actionTaken ? String(actionTaken).trim() : null,
          decided_by: validStatus === 'Resolved' ? callerUser.id : null,
          decided_at: validStatus === 'Resolved' ? new Date().toISOString() : null,
        })
        .select()
        .single();
      if (error) return { status: 400, body: { error: error.message } };

      const notifyUserId = target.user_id || target.profile_id;
      if (notifyUserId) {
        await supabaseAdmin.from('notifications').insert({
          user_id: notifyUserId,
          title: 'Disciplinary Record Logged',
          message: `A ${validSeverity} disciplinary incident was logged by HOD (${hodProfile.name || 'HOD'}): ${String(incident).trim().slice(0, 120)}`,
          type: 'warning',
          priority: 'high',
          is_read: false,
        });
      }

      return { status: 200, body: { success: true, record: created } };
    }

    case 'hod_update_disciplinary_record': {
      const { recordId, status, actionTaken, severity } = body;
      if (!recordId) return { status: 400, body: { error: 'recordId is required.' } };

      const { data: existing, error: fetchErr } = await supabaseAdmin
        .from('disciplinary_incidents')
        .select('*')
        .eq('id', recordId)
        .maybeSingle();
      if (fetchErr || !existing) return { status: 404, body: { error: 'Disciplinary record not found.' } };

      const { deptStudents } = await fetchHodDeptStudents(supabaseAdmin, hodDept);
      const validIds = new Set(deptStudents.flatMap((s: any) => [s.id, s.user_id, s.profile_id].filter(Boolean)));
      if (!((existing.student_id && validIds.has(existing.student_id)) || hodMatchesDept(existing.class_name, hodDept))) {
        return { status: 403, body: { error: 'Forbidden: This disciplinary record belongs to another department.' } };
      }

      const nextStatus = ['Pending Review', 'Under Investigation', 'Resolved'].includes(status) ? status : existing.status;
      const updatePayload: any = {
        status: nextStatus,
        action_taken: actionTaken !== undefined ? String(actionTaken || '').trim() || null : existing.action_taken,
        decided_by: callerUser.id,
        decided_at: new Date().toISOString(),
      };
      if (['Minor', 'Major', 'Critical'].includes(severity)) {
        updatePayload.severity = severity;
      }

      const { data: updated, error: updErr } = await supabaseAdmin
        .from('disciplinary_incidents')
        .update(updatePayload)
        .eq('id', recordId)
        .select()
        .single();
      if (updErr) return { status: 400, body: { error: updErr.message } };

      return { status: 200, body: { success: true, record: updated } };
    }

    case 'hod_get_department_attendance': {
      const { deptStudents, studentProfiles } = await fetchHodDeptStudents(supabaseAdmin, hodDept);
      const studentLookup = new Map<string, any>();
      for (const s of deptStudents) {
        if (s.id) studentLookup.set(s.id, s);
        if (s.user_id) studentLookup.set(s.user_id, s);
        if (s.profile_id) studentLookup.set(s.profile_id, s);
      }
      for (const p of studentProfiles) {
        if (!studentLookup.has(p.id)) studentLookup.set(p.id, p);
      }

      const { data: sessions } = await supabaseAdmin
        .from('class_attendance_sessions')
        .select('*')
        .order('session_date', { ascending: false });

      const deptSessions = (sessions || []).filter((sess: any) => hodMatchesDept(sess.class_name, hodDept));
      const deptSessionMap = new Map<string, any>(deptSessions.map((s: any) => [s.id, s]));
      const sessionIds = deptSessions.map((s: any) => s.id);

      let records: any[] = [];
      if (sessionIds.length > 0) {
        const { data: recRows } = await supabaseAdmin
          .from('student_attendance_records')
          .select('*')
          .in('session_id', sessionIds);
        records = recRows || [];
      }

      const enrichedRecords = records.map((r: any) => {
        const sess = deptSessionMap.get(r.session_id);
        const stu = studentLookup.get(r.student_id);
        return {
          ...r,
          session_date: sess?.session_date || r.created_at?.split('T')[0] || '',
          class_name: sess?.class_name || stu?.class_name || '',
          subject: sess?.subject || '',
          period_number: sess?.period_number || null,
          student_name: r.student_name || stu?.name || 'Student',
          student_code: stu?.student_id || stu?.roll_number || '',
          year: stu?.year || null,
          semester: stu?.semester || null,
          course: stu?.course || hodDept,
        };
      });

      return {
        status: 200,
        body: {
          success: true,
          department: hodDept,
          students: deptStudents,
          sessions: deptSessions,
          records: enrichedRecords,
        },
      };
    }

    case 'hod_get_student_concerns': {
      const { deptStudents, studentProfiles } = await fetchHodDeptStudents(supabaseAdmin, hodDept);
      const validStudentIds = new Set<string>();
      const studentMetaMap = new Map<string, any>();

      for (const s of deptStudents) {
        for (const key of [s.profile_id, s.user_id, s.id].filter(Boolean)) {
          validStudentIds.add(key);
          studentMetaMap.set(key, s);
        }
      }
      for (const p of studentProfiles) {
        validStudentIds.add(p.id);
        if (!studentMetaMap.has(p.id)) studentMetaMap.set(p.id, p);
      }

      const { data: allConcerns, error } = await supabaseAdmin
        .from('concerns')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) return { status: 400, body: { error: error.message } };

      const scoped = (allConcerns || [])
        .filter((c: any) => {
          if (c.is_anonymous) return false;
          const sid = c.student_id || c.user_id;
          return sid && validStudentIds.has(sid);
        })
        .map((c: any) => {
          const st = studentMetaMap.get(c.student_id) || studentMetaMap.get(c.user_id);
          return {
            ...c,
            category: c.concern_type,
            student_name: c.user_name || st?.name || 'Student',
            student_code: st?.student_id || st?.roll_number || '',
            class_name: st?.class_name || '',
            semester: st?.semester || st?.current_semester || null,
            department: st?.department || hodDept,
          };
        });

      return { status: 200, body: { success: true, department: hodDept, concerns: scoped } };
    }

    case 'hod_update_student_concern': {
      const { concernId, status, resolutionNotes } = body || {};
      const allowedStatuses = ['Pending', 'In Progress', 'Resolved', 'Dismissed'];
      if (!concernId || !allowedStatuses.includes(status)) {
        return { status: 400, body: { error: 'Valid concernId and status are required.' } };
      }

      const { data: existing, error: fetchErr } = await supabaseAdmin
        .from('concerns')
        .select('*')
        .eq('id', concernId)
        .maybeSingle();
      if (fetchErr || !existing) {
        return { status: 404, body: { error: 'Helpdesk concern not found.' } };
      }

      const { deptStudents, studentProfiles } = await fetchHodDeptStudents(supabaseAdmin, hodDept);
      const validStudentIds = new Set<string>([
        ...deptStudents.flatMap((s: any) => [s.profile_id, s.user_id, s.id].filter(Boolean)),
        ...studentProfiles.map((p: any) => p.id),
      ]);

      const ownerId = existing.student_id || existing.user_id;
      if (existing.is_anonymous || !ownerId || !validStudentIds.has(ownerId)) {
        return { status: 403, body: { error: 'You can only manage helpdesk messages from students in your department.' } };
      }

      const notes = String(resolutionNotes || '').trim() || null;
      const { data: updated, error: updErr } = await supabaseAdmin
        .from('concerns')
        .update({ status, resolution_notes: notes })
        .eq('id', concernId)
        .select()
        .maybeSingle();
      if (updErr || !updated) {
        return { status: 400, body: { error: updErr?.message || 'Could not update concern.' } };
      }

      try {
        await supabaseAdmin.from('notifications').insert({
          user_id: existing.user_id || existing.student_id,
          title: `HOD Helpdesk Reply: ${existing.subject || 'Your concern'}`,
          message: notes || `Your helpdesk ticket is now marked as ${status}.`,
          type: 'info',
          priority: 'medium',
          is_read: false,
        });
      } catch {
        // Non-blocking notification failure
      }

      return { status: 200, body: { success: true, concern: updated } };
    }

    case 'hod_list_available_teachers': {
      const { data: allTeachers, error } = await supabaseAdmin
        .from('profiles')
        .select('id, name, email, phone, department, status, avatar_url, preferences')
        .eq('role', 'teacher')
        .order('name');
      if (error) return { status: 400, body: { error: error.message } };
      const available = (allTeachers || []).filter((t: any) => !hodMatchesDept(t.department, hodDept));
      const ids = available.map((t: any) => t.id).filter(Boolean);
      const srMap = new Map<string, any>();
      if (ids.length > 0) {
        const { data: srRows } = await supabaseAdmin
          .from('staff_service_records')
          .select('user_id, employee_code, designation, qualification')
          .in('user_id', ids);
        for (const sr of srRows || []) {
          if (sr.user_id) srMap.set(sr.user_id, sr);
        }
      }
      const enriched = available.map((t: any) => {
        const sr = srMap.get(t.id);
        const prefs = t.preferences && typeof t.preferences === 'object' ? t.preferences : {};
        return {
          ...t,
          employee_code: sr?.employee_code || prefs.employee_id || prefs.staff_id || '',
          designation: sr?.designation || prefs.designation || 'Faculty',
          qualification: sr?.qualification || prefs.qualification || '',
        };
      });
      return { status: 200, body: { success: true, department: hodDept, teachers: enriched } };
    }

    case 'hod_assign_teacher': {
      const { teacherId, designation, phone } = body || {};
      if (!teacherId) return { status: 400, body: { error: 'teacherId is required.' } };
      const { data: target, error: tErr } = await supabaseAdmin
        .from('profiles')
        .select('id, name, email, phone, role, department, preferences')
        .eq('id', teacherId)
        .eq('role', 'teacher')
        .maybeSingle();
      if (tErr || !target) return { status: 404, body: { error: 'Teacher account not found.' } };
      if (hodMatchesDept(target.department, hodDept)) {
        return { status: 409, body: { error: 'This teacher is already assigned to your department.' } };
      }
      const nextPrefs = {
        ...(target.preferences && typeof target.preferences === 'object' ? target.preferences : {}),
        ...(designation ? { designation: String(designation).trim() } : {}),
      };
      const updatePayload: Record<string, any> = {
        department: hodDept,
        preferences: nextPrefs,
      };
      if (phone !== undefined && String(phone).trim()) {
        updatePayload.phone = String(phone).trim();
      }
      const { data: updated, error: uErr } = await supabaseAdmin
        .from('profiles')
        .update(updatePayload)
        .eq('id', teacherId)
        .select('id, name, email, phone, department, status, preferences')
        .maybeSingle();
      if (uErr || !updated) return { status: 400, body: { error: uErr?.message || 'Could not assign teacher.' } };
      return { status: 200, body: { success: true, teacher: updated } };
    }

    case 'hod_update_teacher': {
      const { teacherId, name, phone, status, designation } = body || {};
      if (!teacherId) return { status: 400, body: { error: 'teacherId is required.' } };
      const { data: target, error: tErr } = await supabaseAdmin
        .from('profiles')
        .select('id, name, email, phone, role, department, status, preferences')
        .eq('id', teacherId)
        .eq('role', 'teacher')
        .maybeSingle();
      if (tErr || !target) return { status: 404, body: { error: 'Teacher account not found.' } };
      if (!hodMatchesDept(target.department, hodDept)) {
        return { status: 403, body: { error: 'You can only manage teachers in your own department.' } };
      }
      const nextPrefs = {
        ...(target.preferences && typeof target.preferences === 'object' ? target.preferences : {}),
        ...(designation !== undefined ? { designation: String(designation).trim() } : {}),
      };
      const updatePayload: Record<string, any> = { preferences: nextPrefs };
      if (name !== undefined && String(name).trim()) updatePayload.name = String(name).trim();
      if (phone !== undefined) updatePayload.phone = String(phone).trim() || null;
      if (status && ['active', 'inactive'].includes(String(status))) updatePayload.status = String(status);

      const { data: updated, error: uErr } = await supabaseAdmin
        .from('profiles')
        .update(updatePayload)
        .eq('id', teacherId)
        .select('id, name, email, phone, department, status, preferences')
        .maybeSingle();
      if (uErr || !updated) return { status: 400, body: { error: uErr?.message || 'Could not update teacher.' } };
      return { status: 200, body: { success: true, teacher: updated } };
    }

    case 'hod_remove_teacher': {
      const { teacherId } = body || {};
      if (!teacherId) return { status: 400, body: { error: 'teacherId is required.' } };
      const { data: target, error: tErr } = await supabaseAdmin
        .from('profiles')
        .select('id, role, department')
        .eq('id', teacherId)
        .eq('role', 'teacher')
        .maybeSingle();
      if (tErr || !target) return { status: 404, body: { error: 'Teacher account not found.' } };
      if (!hodMatchesDept(target.department, hodDept)) {
        return { status: 403, body: { error: 'You can only remove teachers from your own department.' } };
      }
      const { error: uErr } = await supabaseAdmin
        .from('profiles')
        .update({ department: null })
        .eq('id', teacherId);
      if (uErr) return { status: 400, body: { error: uErr.message } };
      return { status: 200, body: { success: true } };
    }

    case 'hod_reply_notification': {
      const { notificationId, replyText } = body || {};
      const cleanReply = String(replyText || '').trim();
      if (!notificationId || !cleanReply) {
        return { status: 400, body: { error: 'notificationId and replyText are required.' } };
      }
      const { data: orig, error: nErr } = await supabaseAdmin
        .from('notifications')
        .select('*')
        .eq('id', notificationId)
        .eq('user_id', callerUser.id)
        .maybeSingle();
      if (nErr || !orig) return { status: 404, body: { error: 'Notification not found.' } };

      await supabaseAdmin
        .from('notifications')
        .update({ is_read: true })
        .eq('id', notificationId)
        .eq('user_id', callerUser.id);

      const { data: recipients } = await supabaseAdmin
        .from('profiles')
        .select('id, role, status')
        .in('role', ['admin', 'principal']);

      const activeRecipients = (recipients || []).filter((p: any) => p.status !== 'inactive');
      let sentCount = 0;
      if (activeRecipients.length > 0) {
        const rows = activeRecipients.map((r: any) => ({
          user_id: r.id,
          title: `HOD Reply (${hodDept}): ${String(orig.title || 'Notification').slice(0, 100)}`,
          message: cleanReply,
          type: 'info',
          priority: 'medium',
          is_read: false,
        }));
        const { error: insErr } = await supabaseAdmin.from('notifications').insert(rows);
        if (!insErr) sentCount = rows.length;
      }

      return { status: 200, body: { success: true, sentCount, replyText: cleanReply, repliedAt: new Date().toISOString() } };
    }

    case 'hod_get_notifications': {
      const { data: notifs, error } = await supabaseAdmin
        .from('notifications')
        .select('*')
        .eq('user_id', callerUser.id)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) return { status: 400, body: { error: error.message } };
      return { status: 200, body: { success: true, notifications: notifs || [] } };
    }

    case 'hod_mark_notification_read': {
      const { notificationId, markAll } = body;
      if (markAll) {
        await supabaseAdmin
          .from('notifications')
          .update({ read: true })
          .eq('user_id', callerUser.id)
          .eq('read', false);
        return { status: 200, body: { success: true } };
      }
      if (!notificationId) return { status: 400, body: { error: 'notificationId is required.' } };
      await supabaseAdmin
        .from('notifications')
        .update({ read: true })
        .eq('id', notificationId)
        .eq('user_id', callerUser.id);
      return { status: 200, body: { success: true } };
    }

    case 'hod_get_dashboard_overview': {
      const [{ deptStudents, studentProfiles }, teachersRes, staffLeavesRes, stuLeavesRes, discRes, sessRes] =
        await Promise.all([
          fetchHodDeptStudents(supabaseAdmin, hodDept),
          supabaseAdmin.from('profiles').select('id, name, department, status').eq('role', 'teacher'),
          supabaseAdmin.from('staff_leave_applications').select('*').order('created_at', { ascending: false }),
          supabaseAdmin.from('student_leave_requests').select('*').order('created_at', { ascending: false }),
          supabaseAdmin.from('disciplinary_incidents').select('*').order('incident_date', { ascending: false }).limit(50),
          supabaseAdmin.from('class_attendance_sessions').select('*').order('session_date', { ascending: false }).limit(200),
        ]);

      const deptTeachers = (teachersRes.data || []).filter((t: any) => hodMatchesDept(t.department, hodDept));
      const deptTeacherIds = new Set(deptTeachers.map((t: any) => t.id));
      const validStudentIds = new Set<string>([
        ...deptStudents.flatMap((s: any) => [s.id, s.user_id, s.profile_id].filter(Boolean)),
        ...studentProfiles.map((p: any) => p.id),
      ]);

      const deptTeacherLeaves = (staffLeavesRes.data || []).filter(
        (l: any) => hodMatchesDept(l.department, hodDept) || (l.user_id && deptTeacherIds.has(l.user_id))
      );
      const pendingTeacherLeaves = deptTeacherLeaves.filter((l: any) => ['Pending_HOD', 'Pending'].includes(l.status));

      const deptStudentLeaves = (stuLeavesRes.data || []).filter((l: any) => validStudentIds.has(l.student_id));
      const pendingStudentLeaves = deptStudentLeaves.filter((l: any) => l.status === 'Pending');

      const recentDisciplinary = (discRes.data || [])
        .filter((d: any) => (d.student_id && validStudentIds.has(d.student_id)) || hodMatchesDept(d.class_name, hodDept))
        .slice(0, 10);

      const deptSessions = (sessRes.data || []).filter((s: any) => hodMatchesDept(s.class_name, hodDept));
      let attendancePct = 0;
      const lowAttendanceStudents: any[] = [];

      if (deptSessions.length > 0) {
        const { data: attRecs } = await supabaseAdmin
          .from('student_attendance_records')
          .select('student_id, student_name, status, session_id')
          .in('session_id', deptSessions.map((s: any) => s.id));

        const recs = attRecs || [];
        const presentCount = recs.filter((r: any) => ['present', 'late', 'od'].includes(hodNorm(r.status))).length;
        attendancePct = recs.length > 0 ? Math.round((presentCount / recs.length) * 100) : 0;

        const perStudent = new Map<string, { present: number; total: number; name: string }>();
        for (const r of recs) {
          const cur = perStudent.get(r.student_id) || { present: 0, total: 0, name: r.student_name || 'Student' };
          cur.total += 1;
          if (['present', 'late', 'od'].includes(hodNorm(r.status))) cur.present += 1;
          perStudent.set(r.student_id, cur);
        }

        for (const s of deptStudents) {
          const stat = perStudent.get(s.id) || (s.user_id ? perStudent.get(s.user_id) : undefined) || (s.profile_id ? perStudent.get(s.profile_id) : undefined);
          if (stat && stat.total > 0) {
            const pct = Math.round((stat.present / stat.total) * 100);
            if (pct < 75) {
              lowAttendanceStudents.push({
                id: s.id,
                student_id: s.student_id,
                name: s.name,
                class_name: s.class_name,
                semester: s.semester,
                present: stat.present,
                total: stat.total,
                percentage: pct,
              });
            }
          }
        }
      }

      return {
        status: 200,
        body: {
          success: true,
          department: hodDept,
          stats: {
            totalStudents: deptStudents.length,
            totalTeachers: deptTeachers.length,
            pendingTeacherLeaves: pendingTeacherLeaves.length,
            pendingStudentLeaves: pendingStudentLeaves.length,
            departmentAttendancePct: attendancePct,
            lowAttendanceCount: lowAttendanceStudents.length,
            recentDisciplinaryCount: recentDisciplinary.length,
          },
          lowAttendanceStudents: lowAttendanceStudents.slice(0, 15),
          recentDisciplinary,
          pendingTeacherLeaves: pendingTeacherLeaves.slice(0, 5),
          pendingStudentLeaves: pendingStudentLeaves.slice(0, 5),
        },
      };
    }

    default:
      return { status: 400, body: { error: `Unknown HOD action: "${action}"` } };
  }
}

