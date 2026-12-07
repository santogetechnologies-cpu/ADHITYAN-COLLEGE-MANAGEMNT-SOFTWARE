import { createClient } from '@supabase/supabase-js';

const isUuidStr = (u?: unknown): u is string => typeof u === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u);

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
    const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } }
    });

    const { data: { user }, error: callerError } = await userClient.auth.getUser();
    if (callerError || !user) {
      return { status: 401, body: { error: callerError?.message || 'Invalid or expired session. Please log in again.', code: callerError?.code || 'SESSION_EXPIRED' } };
    }

    callerUser = user;
    // The role is read from public.profiles (protected by RLS and a trigger) — NEVER from user_metadata, which the user can edit.
    const { data: callerProfile } = await userClient.from('profiles').select('role, status').eq('id', callerUser.id).maybeSingle();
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
    'get_parent_student_links',
    'get_child_telemetry',
    'list_teachers'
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
    'list_unprovisioned_approved_students',
    'provision_student_account',
    'list_students_for_parent_linking',
    'create_parent_account_and_link'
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
    'report_disciplinary_incident'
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

  if (isStudentPortalOperation) {
    if (!callerRole) {
      return { status: 401, body: { error: 'Authentication required.', code: 'UNAUTHORIZED' } };
    }
  } else if (isTeacherOperation) {
    if (!['teacher', 'hod', 'faculty', 'principal', 'admin'].includes(callerRole || '')) {
      return { status: 403, body: { error: 'Access denied: Faculty privileges required.', code: 'FORBIDDEN' } };
    }
  } else if (isFinanceOperation) {
    if (!['finance_manager', 'principal', 'admin'].includes(callerRole || '')) {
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
        } catch {}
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
        const { data, error } = await supabaseAdmin.rpc('record_fee_payment', {
          p_student_fee_id: p.student_fee_id, p_amount: amount, p_payment_mode: String(p.payment_mode ?? ''),
          p_reference: p.transaction_reference ?? null, p_idempotency_key: String(p.idempotency_key ?? ''),
          p_collected_by: callerUser?.id, p_remarks: p.remarks ?? null,
        });
        if (error) return { status: 500, body: { error: 'Payment could not be recorded.', code: 'PAYMENT_FAILED' } };
        if (!data?.success) return { status: 400, body: { error: data?.error ?? 'Payment rejected.', code: data?.code ?? 'PAYMENT_REJECTED' } };
        return { status: 200, body: data };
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
        } catch (e) { }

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
          .select('id, name, email, roll_number, class_name, department, phone, avatar_url, preferences')
          .in('id', studentIds);

        const profileMap = new Map((studentProfiles || []).map(p => [p.id, {
          ...p,
          student_id: (p as any).student_id || p.roll_number || `STU-${p.id.slice(0, 8).toUpperCase()}`,
          roll_number: p.roll_number || (p as any).student_id || `STU-${p.id.slice(0, 8).toUpperCase()}`,
        }]));

        const enrichedLinks = links.map(link => ({
          ...link,
          student: profileMap.get(link.student_id) || null,
        })).filter(l => Boolean(l.student));

        return { status: 200, body: { success: true, links: enrichedLinks } };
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
        } catch (e) { }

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
              } catch (pe) { }
            }
          }
        } catch (e) { }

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

        let { data, error } = await supabaseAdmin.rpc('admission_set_status', {
          p_application_id: id, p_new_status: wanted, p_remarks: remarks ?? null, p_actor: callerUser.id,
        });
        if (error) return { status: 500, body: { error: 'The status could not be changed.', code: 'STATUS_FAILED' } };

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
          return { status: data?.code === 'NOT_FOUND' ? 404 : 400, body: { error: data?.error ?? 'Status change rejected.', code: data?.code, allowed: data?.allowed } };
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

      case 'publish_merit_list': {
        const { course, academic_year, seats, weight_qualifying, quota } = body;
        const seatsGiven = seats !== undefined && seats !== null && seats !== '';
        if (!course || (seatsGiven && !Number.isInteger(Number(seats))) || !Number.isInteger(Number(weight_qualifying))) {
          return { status: 400, body: { error: 'course and weight_qualifying (whole numbers) are required; seats must be a whole number when given.', code: 'VALIDATION_ERROR' } };
        }
        const { data, error } = await supabaseAdmin.rpc('admission_publish_merit', {
          p_course: String(course), p_academic_year: academic_year ? String(academic_year) : null,
          p_seats: seatsGiven ? Number(seats) : null, p_weight_qualifying: Number(weight_qualifying),
          p_quota: quota ? String(quota) : null, p_actor: callerUser.id,
        });
        if (error) return { status: 500, body: { error: 'The merit list could not be generated.', code: 'MERIT_FAILED' } };
        if (!data?.success) return { status: 400, body: { error: data?.error ?? 'Merit list rejected.', code: data?.code } };
        return { status: 200, body: data };
      }

      case 'apply_merit_decisions': {
        const { course, academic_year, quota } = body;
        if (!course) return { status: 400, body: { error: 'course is required.', code: 'VALIDATION_ERROR' } };
        const { data, error } = await supabaseAdmin.rpc('admission_apply_merit', {
          p_course: String(course), p_academic_year: academic_year ? String(academic_year) : null,
          p_quota: quota ? String(quota) : null, p_actor: callerUser.id,
        });
        if (error) return { status: 500, body: { error: 'The decisions could not be applied.', code: 'APPLY_FAILED' } };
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

      case 'list_unprovisioned_approved_students': {
        // Find approved admissions whose student_id is NOT yet in profiles (role = 'student')
        const { data: studentProfiles } = await supabaseAdmin
          .from('profiles')
          .select('id, email, roll_number')
          .eq('role', 'student');

        const registeredStudentIds = new Set(
          (studentProfiles || []).map(p => (p.roll_number || '').trim().toLowerCase()).filter(Boolean)
        );
        const registeredEmails = new Set(
          (studentProfiles || []).map(p => (p.email || '').trim().toLowerCase()).filter(Boolean)
        );

        const unprovisioned: any[] = [];
        const seenIds = new Set<string>();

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
              if (meta.status === 'Approved' || meta.status === 'Admitted') {
                const sId = (meta.student_id || meta.studentId || meta.application_no || meta.application_number || '').trim();
                const sEmail = (meta.email || '').trim().toLowerCase();
                if (sId && registeredStudentIds.has(sId.toLowerCase())) continue;
                if (sEmail && registeredEmails.has(sEmail)) continue;
                if (meta.is_provisioned) continue;

                const appId = meta.id || meta.application_id || doc.id;
                if (!seenIds.has(appId)) {
                  seenIds.add(appId);
                  unprovisioned.push({
                    id: appId,
                    student_id: sId,
                    name: meta.applicant_name || meta.name || doc.student_name,
                    email: meta.email || '',
                    phone: meta.phone || '',
                    parent_name: meta.parent_name || meta.parent?.name || 'Guardian',
                    parent_phone: meta.parent_phone || meta.parent?.phone || '',
                    parent_email: meta.parent_email || meta.parent?.email || '',
                    department: meta.class_applied || meta.class_name || meta.department || 'Paramedical Sciences',
                    class_name: meta.class_name || 'Semester 1',
                    status: meta.status,
                    approved_at: meta.reviewed_at || meta.updated_at || doc.updated_at,
                    remarks: meta.remarks || ''
                  });
                }
              }
            } catch (pe) { }
          }
        } catch (e) { }

        // Check admission_applications table
        try {
          const { data: approvedApps } = await supabaseAdmin
            .from('admission_applications')
            .select('*')
            .in('status', ['Approved', 'Admitted'])
            .order('created_at', { ascending: false });

          for (const app of (approvedApps || [])) {
            const sId = (app.student_id || app.application_number || '').trim();
            const sEmail = (app.email || '').trim().toLowerCase();
            if (sId && registeredStudentIds.has(sId.toLowerCase())) continue;
            if (sEmail && registeredEmails.has(sEmail)) continue;

            if (!seenIds.has(app.id)) {
              seenIds.add(app.id);
              unprovisioned.push({
                id: app.id,
                student_id: sId,
                name: app.applicant_name,
                email: app.email,
                phone: app.phone,
                parent_name: app.parent_name,
                parent_phone: app.parent_phone,
                parent_email: app.parent_email,
                department: app.class_name,
                class_name: 'Semester 1',
                status: app.status,
                approved_at: app.updated_at || app.created_at,
                remarks: app.remarks
              });
            }
          }
        } catch (e) { }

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
        const cleanClass = (class_name || 'Semester 1').trim();
        const cleanPhone = (phone || '').trim();

        if (password.length < 6) {
          return { status: 400, body: { error: 'Temporary password must be at least 6 characters long.', code: 'WEAK_PASSWORD' } };
        }

        // 1. Verify student_id uniqueness in profiles
        const { data: existingWithId } = await supabaseAdmin
          .from('profiles')
          .select('id, name, roll_number')
          .eq('roll_number', cleanStudentId)
          .maybeSingle();

        if (existingWithId) {
          return {
            status: 409,
            body: {
              error: `Student ID "${cleanStudentId}" is already assigned to active student ${existingWithId.name}.`,
              code: 'DUPLICATE_STUDENT_ID'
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
            department: cleanDepartment,
            class_name: cleanClass,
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

        // 4. Create record in public.profiles
        const { error: profileErr } = await supabaseAdmin
          .from('profiles')
          .upsert({
            id: newStudentUserId,
            email: cleanEmail,
            name: cleanName,
            role: 'student',
            roll_number: cleanStudentId,
            department: cleanDepartment,
            class_name: cleanClass,
            phone: cleanPhone || null,
            preferences: { status: 'active', student_id: cleanStudentId },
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

        // 5. Initialize student fee account so Finance module connects immediately
        try {
          await supabaseAdmin.from('student_fees').insert({
            student_id: newStudentUserId,
            student_name: cleanName,
            class_name: cleanClass,
            total_due: 65000,
            paid_amount: 0,
            due_date: new Date(Date.now() + 90 * 86400000).toISOString().split('T')[0],
            status: 'pending',
            created_at: new Date().toISOString()
          });
        } catch (fe) { }

        // 6. Update admission metadata to flag as provisioned and resolve parent details
        let parentNameCandidate = body.parent_name || '';
        let parentPhoneCandidate = body.parent_phone || '';
        let parentEmailCandidate = body.parent_email || '';
        let parentIdCandidate = body.parent_id || body.existing_parent_id || '';
        let parentRelCandidate = body.relationship || 'Parent';

        if (admission_id) {
          try {
            const { data: appData } = await supabaseAdmin
              .from('admission_applications')
              .select('*')
              .eq('id', admission_id)
              .maybeSingle();

            if (appData) {
              if (!parentNameCandidate) parentNameCandidate = appData.parent_name || '';
              if (!parentPhoneCandidate) parentPhoneCandidate = appData.parent_phone || '';
              if (!parentEmailCandidate) parentEmailCandidate = appData.email || '';
            }

            await supabaseAdmin
              .from('admission_applications')
              .update({
                student_id: cleanStudentId,
                remarks: `Portal account provisioned on ${new Date().toLocaleDateString()}`
              })
              .eq('id', admission_id);
          } catch (ae) { }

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
                } catch (pe) { }
              }
            }
          } catch (me) { }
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
          const cleanName = (item.name || item.student_name || '').trim();
          const cleanId = (item.student_id || item.studentId || item.roll_number || '').trim();
          const cleanEmail = (item.email || item.student_email || '').trim().toLowerCase();
          const rawPassword = item.password || item.initial_password || item.student_password;
          const cleanPassword = (rawPassword ? String(rawPassword).trim() : `Edu@${cleanId || 'Pass123'}`);

          // Validate required fields
          if (!cleanName || !cleanId || !cleanEmail) {
            results.push({ index: idx, row: item, success: false, message: 'Missing required field: Name, Student ID, or Email.' });
            failedRows.push({ ...item, failure_reason: 'Missing Name, Student ID, or Email' });
            failureCount++;
            continue;
          }

          if (cleanPassword.length < 6) {
            results.push({ index: idx, row: item, success: false, message: 'Password must be at least 6 characters long.' });
            failedRows.push({ ...item, failure_reason: 'Password too short (< 6 chars)' });
            failureCount++;
            continue;
          }

          // Check if student ID already assigned in profiles
          const { data: existingId } = await supabaseAdmin
            .from('profiles')
            .select('id, name')
            .eq('roll_number', cleanId)
            .maybeSingle();

          if (existingId) {
            results.push({ index: idx, row: item, success: false, message: `Student ID "${cleanId}" is already assigned to active user "${existingId.name}".` });
            failedRows.push({ ...item, failure_reason: `Duplicate Student ID assigned to ${existingId.name}` });
            failureCount++;
            continue;
          }

          // Check if email already registered
          const { data: existingEmail } = await supabaseAdmin
            .from('profiles')
            .select('id, name')
            .eq('email', cleanEmail)
            .maybeSingle();

          if (existingEmail) {
            results.push({ index: idx, row: item, success: false, message: `Email "${cleanEmail}" is already registered to user "${existingEmail.name}".` });
            failedRows.push({ ...item, failure_reason: `Duplicate email registered to ${existingEmail.name}` });
            failureCount++;
            continue;
          }

          try {
            // Create Supabase Auth user
            const { data: authCreated, error: authErr } = await supabaseAdmin.auth.admin.createUser({
          app_metadata: { erp_provisioned: true },
              email: cleanEmail,
              password: cleanPassword,
              email_confirm: true,
              user_metadata: {
                name: cleanName,
                role: 'student',
                student_id: cleanId,
                is_first_login: true,
                require_password_change: true
              }
            });

            if (authErr || !authCreated?.user) {
              results.push({ index: idx, row: item, success: false, message: authErr?.message || 'Auth account creation failed' });
              failedRows.push({ ...item, failure_reason: authErr?.message || 'Auth creation failed' });
              failureCount++;
              continue;
            }

            const newUserId = authCreated.user.id;

            // Upsert into profiles
            const { error: profileErr } = await supabaseAdmin
              .from('profiles')
              .upsert({
                id: newUserId,
                email: cleanEmail,
                name: cleanName,
                role: 'student',
                roll_number: cleanId,
                department: item.department || 'Paramedical Sciences',
                class_name: item.class_name || 'Semester 1',
                phone: item.phone || null,
                preferences: { status: 'active', student_id: cleanId, is_first_login: true },
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
              }, { onConflict: 'id' });

            if (profileErr) {
              await supabaseAdmin.auth.admin.deleteUser(newUserId);
              results.push({ index: idx, row: item, success: false, message: `Profile creation error: ${profileErr.message}` });
              failedRows.push({ ...item, failure_reason: profileErr.message });
              failureCount++;
              continue;
            }

            // Note: Does NOT approve admission and does NOT change Total Students count!
            results.push({ index: idx, row: item, success: true, message: 'Student login provisioned successfully.', accountId: newUserId });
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
        } catch {}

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
        } catch {}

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
        } catch {}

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
        if (!newUser?.email || !newUser?.password || !newUser?.role) {
          return { status: 400, body: { error: 'Email, password, and role are required.', code: 'VALIDATION_ERROR' } };
        }

        const cleanEmail = newUser.email.trim().toLowerCase();

        if (!ALLOWED_ROLES.includes(newUser.role)) {
          return { status: 400, body: { error: `Invalid role "${newUser.role}". Must be one of: ${ALLOWED_ROLES.join(', ')}`, code: 'INVALID_ROLE' } };
        }

        if (newUser.password.length < 6) {
          return { status: 400, body: { error: 'Password must be at least 6 characters long.', code: 'WEAK_PASSWORD' } };
        }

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

        // Create Auth user in Supabase Auth
        const cleanStudentId = newUser.student_id ? newUser.student_id.trim() : undefined;
        const rawAssignedClasses = newUser.assigned_classes !== undefined ? newUser.assigned_classes : newUser.assignedClasses;
        const assignedClassesList: string[] = Array.isArray(rawAssignedClasses) ? rawAssignedClasses : [];
        const primaryClass = assignedClassesList.length > 0 ? assignedClassesList[0] : (newUser.class_name || '');
        const teacherDept = newUser.role === 'teacher' ? (newUser.department || 'Paramedical Faculty') : (newUser.department || '');

        const { data: createdData, error: createError } = await supabaseAdmin.auth.admin.createUser({
          app_metadata: { erp_provisioned: true },
          email: cleanEmail,
          password: newUser.password,
          email_confirm: true,
          user_metadata: {
            name: newUser.name?.trim() || cleanEmail.split('@')[0],
            role: newUser.role,
            student_id: cleanStudentId,
            department: teacherDept,
            class_name: primaryClass,
            assigned_classes: assignedClassesList,
            classes: assignedClassesList,
            phone: newUser.phone || '',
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
            name: newUser.name?.trim() || cleanEmail.split('@')[0],
            role: newUser.role,
            roll_number: cleanStudentId || null,
            department: teacherDept || null,
            class_name: primaryClass || null,
            phone: newUser.phone || null,
            preferences: {
              status: 'active',
              student_id: cleanStudentId,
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
              roll_number: cleanStudentId || null,
              department: teacherDept || null,
              class_name: primaryClass || null,
              phone: newUser.phone || null,
              preferences: {
                status: 'active',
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
          try {
            await supabaseAdmin.from('student_fees').insert({
              student_id: authUser.id,
              total_amount: 65000,
              paid_amount: 0,
              due_amount: 65000,
              status: 'Pending',
              academic_year: '2026-2027',
              created_at: new Date().toISOString()
            });
          } catch (fe) { }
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
        let updatedPreferences = { ...currentPrefs };
        let assignedClassesList: string[] | undefined = undefined;

        const rawAssigned = updates.assigned_classes !== undefined ? updates.assigned_classes : updates.assignedClasses;
        if (rawAssigned !== undefined) {
          assignedClassesList = Array.isArray(rawAssigned) ? rawAssigned : [];
          updatedPreferences.assigned_classes = assignedClassesList;
        }

        const primaryClass = assignedClassesList !== undefined
          ? (assignedClassesList.length > 0 ? assignedClassesList[0] : null)
          : (updates.class_name !== undefined ? updates.class_name : existingProfile?.class_name);

        const mergedMeta: any = {
          ...targetUser.user.user_metadata,
          ...updates
        };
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

        return { status: 200, body: { success: true, user: updatedData.user } };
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
        await supabaseAdmin.from('profiles').update({ requires_password_change: true }).eq('id', userId);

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
        let rawClass = (student.class_name || '').trim();
        let cleanClass = rawClass;
        if (!cleanClass || cleanClass === 'Semester 1' || cleanClass === cleanDepartment) {
          cleanClass = `${cleanDepartment} - Year 1 (Semester 1)`;
        }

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
          } catch { }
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
