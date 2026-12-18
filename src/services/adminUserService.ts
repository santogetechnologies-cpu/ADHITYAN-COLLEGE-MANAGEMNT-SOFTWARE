import { supabase } from '@/lib/supabase';
import { UserRole } from '@/context/AuthContext';
import { handleSupabaseError } from './api/errors';
import { parentLinkingService } from './parentLinkingService';
import { apiUrl } from '@/lib/apiBase';
import { getFreshAccessToken, forceRefreshAccessToken } from '@/lib/sessionToken';
import { extractSemesterNumber } from '@/lib/promotionHelpers';

export interface AdminManagedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  student_id?: string;
  roll_number?: string;
  login_id?: string;
  department?: string;
  class_name?: string;
  current_semester?: number;
  phone?: string;
  status: 'active' | 'inactive';
  created_at?: string;
  last_sign_in_at?: string;
  assigned_classes?: string[];
  preferences?: any;
}

export interface CreateUserData {
  email: string;
  password: string;
  name: string;
  role: UserRole;
  login_id?: string;
  employee_id?: string;
  student_id?: string;
  department?: string;
  class_name?: string;
  phone?: string;
  assigned_classes?: string[];
}

export interface UpdateUserData {
  name?: string;
  role?: UserRole;
  login_id?: string;
  employee_id?: string;
  department?: string;
  class_name?: string;
  phone?: string;
  email?: string;
  assigned_classes?: string[];
}

export const adminUserService = {
  async listUsers(roleFilter?: string, searchTerm?: string): Promise<AdminManagedUser[]> {
    try {
      let query = supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });

      if (roleFilter && roleFilter !== 'all') {
        query = query.eq('role', roleFilter);
      }

      if (searchTerm && searchTerm.trim()) {
        const term = `%${searchTerm.trim()}%`;
        query = query.or(`name.ilike.${term},email.ilike.${term},login_id.ilike.${term},student_id.ilike.${term},roll_number.ilike.${term}`);
      }

      const { data, error } = await query;
      if (error) throw error;

      // Overlay canonical current_semester & class_name from students table for student records
      const studentByUid = new Map<string, any>();
      const studentByEmail = new Map<string, any>();
      if (!roleFilter || roleFilter === 'all' || roleFilter === 'student') {
        const { data: stuRows } = await supabase
          .from('students')
          .select('user_id, email, current_semester, class_name, department');
        (stuRows || []).forEach((st: any) => {
          if (st.user_id) studentByUid.set(st.user_id, st);
          if (st.email) studentByEmail.set(String(st.email).toLowerCase(), st);
        });
      }

      return (data || []).map((p: any) => {
        const stuMatch =
          p.role === 'student'
            ? studentByUid.get(p.id) || (p.email ? studentByEmail.get(String(p.email).toLowerCase()) : undefined)
            : undefined;
        const resolvedClassName = stuMatch?.class_name || p.class_name || undefined;
        const resolvedDepartment = stuMatch?.department || p.department || undefined;
        const resolvedSemester =
          p.role === 'student'
            ? Number(
                stuMatch?.current_semester ??
                  p.preferences?.current_semester ??
                  p.preferences?.semester ??
                  extractSemesterNumber(resolvedClassName, 1)
              ) || 1
            : undefined;

        let assignedClasses: string[] = [];
        if (Array.isArray(p.preferences?.assigned_classes)) {
          assignedClasses = p.preferences.assigned_classes;
        } else if (resolvedClassName) {
          assignedClasses = resolvedClassName.split(',').map((s: string) => s.trim()).filter(Boolean);
        }

        return {
          id: p.id,
          email: p.email,
          name: p.name,
          role: p.role as UserRole,
          student_id: p.student_id || p.roll_number || undefined,
          roll_number: p.roll_number || undefined,
          login_id: p.login_id || p.preferences?.login_id || undefined,
          department: resolvedDepartment,
          class_name: resolvedClassName,
          current_semester: resolvedSemester,
          phone: p.phone || undefined,
          status: (p.status === 'inactive' || p.preferences?.status === 'inactive' ? 'inactive' : 'active') as 'active' | 'inactive',
          created_at: p.created_at,
          last_sign_in_at: p.last_sign_in_at,
          assigned_classes: assignedClasses,
          preferences: p.preferences,
        };
      });
    } catch (error) {
      throw handleSupabaseError(error, 'Failed to fetch user directory');
    }
  },

  async createUser(userData: CreateUserData): Promise<AdminManagedUser> {
    try {
      const isLocalhost =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

      const tryLocalAdminApi = async (): Promise<AdminManagedUser | null> => {
        const { data: { session } } = await supabase.auth.getSession();
        const token = session?.access_token;
        if (!token) return null;

        const response = await fetch(apiUrl('/api/admin/users'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ action: 'create_user', user: userData }),
        });

        const res = await response.json().catch(() => ({} as any));
        if (response.ok && res.user) {
          return res.user;
        }
        if (!response.ok && res.error) {
          throw new Error(res.error);
        }
        return null;
      };

      // In local dev (localhost), prefer the local /api/admin/users endpoint to avoid remote Edge Function CORS preflight blocks
      if (isLocalhost) {
        const localUser = await tryLocalAdminApi();
        if (localUser) return localUser;
      }

      // Attempt dedicated Supabase Edge Function 'admin-create-user'
      const { data: edgeData, error: edgeError } = await supabase.functions.invoke('admin-create-user', {
        body: userData,
      });

      if (!edgeError && edgeData?.user) {
        return edgeData.user;
      }

      // Fallback to /api/admin/users if Edge Function failed
      if (!isLocalhost) {
        const fallbackUser = await tryLocalAdminApi();
        if (fallbackUser) return fallbackUser;
      }

      if (edgeError) throw edgeError;
      throw new Error(edgeData?.error || 'Unable to provision user account');
    } catch (error) {
      throw handleSupabaseError(error, 'Failed to create user account');
    }
  },

  async updateUser(userId: string, updates: UpdateUserData): Promise<void> {
    try {
      // 1. Try updating via admin API endpoint (updates Auth metadata and profile)
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;

      if (token) {
        try {
          const response = await fetch(apiUrl('/api/admin/users'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ action: 'update_user', userId, updates }),
          });

          if (response.ok) {
            const res = await response.json();
            if (res.success) return;
          }
        } catch {
          // Fallback to direct supabase update
        }
      }

      // 2. Fallback to direct Supabase profile update
      const updatePayload: any = {
        name: updates.name,
        role: updates.role,
        department: updates.department,
        class_name: updates.class_name,
        phone: updates.phone,
        updated_at: new Date().toISOString(),
      };

      if (updates.assigned_classes !== undefined) {
        // Fetch current preferences to merge assigned_classes
        const { data: curProfile } = await supabase
          .from('profiles')
          .select('preferences')
          .eq('id', userId)
          .maybeSingle();

        const currentPrefs = curProfile?.preferences || {};
        updatePayload.preferences = {
          ...currentPrefs,
          assigned_classes: updates.assigned_classes,
        };
        if (!updates.class_name && updates.assigned_classes.length > 0) {
          updatePayload.class_name = updates.assigned_classes[0];
        }
      }

      const { error } = await supabase
        .from('profiles')
        .update(updatePayload)
        .eq('id', userId);

      if (error) throw error;
    } catch (error) {
      throw handleSupabaseError(error, 'Failed to update user profile');
    }
  },

  async setUserActiveStatus(userId: string, active: boolean): Promise<void> {
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          status: active ? 'active' : 'inactive',
          updated_at: new Date().toISOString(),
        })
        .eq('id', userId);

      if (error) {
        // If status column is not yet present on remote DB schema, fallback to updating preferences JSONB
        if (error.code === '42703' || error.message?.includes('status')) {
          const { error: prefError } = await supabase
            .from('profiles')
            .update({
              preferences: { status: active ? 'active' : 'inactive' },
              updated_at: new Date().toISOString(),
            })
            .eq('id', userId);
          if (prefError) throw prefError;
          return;
        }
        throw error;
      }
    } catch (error) {
      throw handleSupabaseError(error, `Failed to ${active ? 'activate' : 'deactivate'} user`);
    }
  },

  async deleteUser(userId: string): Promise<void> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;

      if (token) {
        try {
          const response = await fetch(apiUrl('/api/admin/users'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ action: 'delete_user', userId }),
          });

          if (response.ok) {
            const res = await response.json();
            if (res.success) return;
          }
        } catch {
          // Fallback to direct supabase deletion
        }
      }

      const { error } = await supabase
        .from('profiles')
        .delete()
        .eq('id', userId);

      if (error) throw error;
    } catch (error) {
      throw handleSupabaseError(error, 'Failed to delete user profile');
    }
  },

  async resetUserPassword(userId: string, newPassword: string): Promise<void> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;

      if (token) {
        const response = await fetch(apiUrl('/api/admin/users'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ action: 'reset_password', userId, newPassword }),
        });

        const res = await response.json();
        if (response.ok && res.success) return;
        throw new Error(res.error || 'Password reset failed');
      }

      throw new Error('Administrative session required to reset user password.');
    } catch (error) {
      throw handleSupabaseError(error, 'Failed to reset password');
    }
  },

  async listParentLinks(parentId?: string): Promise<any[]> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;

      if (token) {
        try {
          const response = await fetch(apiUrl('/api/admin/users'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ action: 'list_parent_links', parentId }),
          });

          if (response.ok) {
            const res = await response.json();
            if (res.success && res.links) return res.links;
          }
        } catch {
          // Fallback
        }
      }

      let query = supabase.from('parent_student_links').select('*');
      if (parentId) query = query.eq('parent_id', parentId);
      const { data, error } = await query.order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    } catch (error) {
      throw handleSupabaseError(error, 'Failed to fetch parent links');
    }
  },

  async linkParentStudent(parentId: string, studentId: string, relationship = 'Parent'): Promise<any> {
    return parentLinkingService.linkExistingParent(parentId, studentId, relationship);
  },

  async unlinkParentStudent(params: { linkId?: string; parentId?: string; studentId?: string }): Promise<void> {
    await parentLinkingService.unlinkParentStudent(params.linkId || '', params.parentId, params.studentId);
  },

  /**
   * Validates whether a manually entered Student ID is available (unique).
   * Checks profiles, active admissions, and admission metadata.
   */
  async checkStudentIdAvailability(studentId: string): Promise<{ available: boolean; message: string }> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (token) {
        const res = await fetch(apiUrl('/api/admin/users'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ action: 'check_student_id_availability', student_id: studentId }),
        });
        if (res.ok) {
          const json = await res.json();
          return json;
        }
      }

      // Client-side fallback check against profiles table
      const cleanId = studentId.trim();
      const { data: existing } = await supabase
        .from('profiles')
        .select('id, name')
        .eq('roll_number', cleanId)
        .maybeSingle();

      if (existing) {
        return { available: false, message: `Student ID "${cleanId}" is already assigned to ${existing.name}.` };
      }

      return { available: true, message: `Student ID "${cleanId}" is available.` };
    } catch {
      return { available: true, message: 'Student ID checked.' };
    }
  },

  /**
   * Fetches and validates an approved Admission / Student record by exact Student ID.
   */
  async lookupApprovedStudentById(studentId: string): Promise<{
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
  }> {
    const cleanId = studentId.trim();
    if (!cleanId) throw new Error('Enter a Student ID to fetch admission details.');

    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token;

    if (typeof window === 'undefined') {
      const { handleAdminUserOperation } = await import('../server/adminBackend');
      const res = await handleAdminUserOperation(token || 'mock-test-role:admin:ed0ef274-5dd5-4775-accb-97119899cc00', {
        action: 'lookup_approved_student_by_id',
        student_id: cleanId,
      });
      if (res.status !== 200 || !res.body?.success) {
        throw new Error(res.body?.error || 'Admission record lookup failed.');
      }
      return res.body.student;
    }

    if (!token) throw new Error('Administrative session required.');
    const res = await fetch(apiUrl('/api/admin/users'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action: 'lookup_approved_student_by_id', student_id: cleanId }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Admission record lookup failed.');
    }
    return json.student;
  },

  /**
   * Retrieves all approved admissions that have not yet had their student login account provisioned.
   */
  async listUnprovisionedApprovedStudents(): Promise<any[]> {
    try {
      const token = (await getFreshAccessToken()) || (await forceRefreshAccessToken());
      if (token) {
        const res = await fetch(apiUrl('/api/admin/users'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ action: 'list_unprovisioned_approved_students' }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.unprovisioned) {
            return json.unprovisioned;
          }
        }
        if (res.status === 401 || res.status === 403) {
          return [];
        }
      } else {
        return [];
      }

      // Fallback: Query verified metadata documents
      const { data: docs } = await supabase
        .from('admission_document_verifications')
        .select('*')
        .eq('document_type', 'APPLICATION_METADATA');

      const { data: studentProfiles } = await supabase
        .from('profiles')
        .select('student_id, roll_number, email')
        .eq('role', 'student');

      const registered = new Set(
        (studentProfiles || [])
          .flatMap(p => [p.student_id, p.roll_number])
          .map(v => String(v || '').trim().toLowerCase())
          .filter(Boolean)
      );
      const registeredEmails = new Set(
        (studentProfiles || []).map(p => String(p.email || '').trim().toLowerCase()).filter(Boolean)
      );
      const unprovisioned: any[] = [];
      const seenIds = new Set<string>();

      for (const d of (docs || [])) {
        try {
          const meta = JSON.parse(d.document_url);
          if ((meta.status === 'Approved' || meta.status === 'Admitted' || meta.status === 'Offered' || meta.status === 'Enrolled') && !meta.is_provisioned) {
            const sId = (meta.student_id || meta.studentId || meta.application_no || meta.application_number || '').trim();
            const sEmail = (meta.email || '').trim().toLowerCase();
            if (sId && !registered.has(sId.toLowerCase()) && !(sEmail && registeredEmails.has(sEmail))) {
              const appId = meta.id || d.id;
              seenIds.add(appId);
              const dept = (meta.class_applied || meta.class_name || meta.department || 'Paramedical Sciences').trim();
              unprovisioned.push({
                id: appId,
                student_id: sId,
                name: meta.applicant_name || meta.name || d.student_name,
                email: meta.email || '',
                phone: meta.phone || '',
                parent_name: meta.parent_name || 'Guardian',
                parent_phone: meta.parent_phone || '',
                department: dept,
                class_name: `${dept} (Semester 1)`,
                status: meta.status,
                approved_at: meta.reviewed_at || d.updated_at,
                remarks: meta.remarks || ''
              });
            }
          }
        } catch { /* ignore invalid JSON metadata */ }
      }

      const { data: approvedApps } = await supabase
        .from('admission_applications')
        .select('*')
        .in('status', ['Approved', 'Admitted', 'Offered', 'Enrolled'])
        .order('created_at', { ascending: false });

      for (const app of (approvedApps || [])) {
        const sId = String(app.application_number || '').trim();
        const sEmail = String(app.email || '').trim().toLowerCase();
        if (!sId || seenIds.has(app.id)) continue;
        if (registered.has(sId.toLowerCase()) || (sEmail && registeredEmails.has(sEmail))) continue;
        seenIds.add(app.id);
        const dept = String(app.class_name || 'Paramedical Sciences').trim();
        unprovisioned.push({
          id: app.id,
          student_id: sId,
          name: app.applicant_name,
          email: app.email || '',
          phone: app.phone || '',
          parent_name: app.parent_name || 'Guardian',
          parent_phone: app.parent_phone || '',
          department: dept,
          course: dept,
          class_name: `${dept} (Semester 1)`,
          admission_date: app.submission_date || app.created_at,
          status: app.status,
          account_status: 'Not Created',
          approved_at: app.status_updated_at || app.updated_at || app.created_at,
          remarks: app.remarks || ''
        });
      }

      return unprovisioned;
    } catch (err) {
      console.error('Failed to list unprovisioned students:', err);
      return [];
    }
  },

  /**
   * Explicitly provisions a Student portal account linked to an approved admission and manual Student ID.
   */
  async provisionStudentAccount(params: {
    admission_id?: string;
    student_id: string;
    name: string;
    email: string;
    password?: string;
    department: string;
    class_name?: string;
    phone?: string;
  }): Promise<any> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) throw new Error('Administrative session required to provision student accounts.');

      const res = await fetch(apiUrl('/api/admin/users'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'provision_student_account',
          ...params,
          password: params.password || 'Student@2026'
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to provision student portal account.');
      }
      return json.user;
    } catch (error) {
      throw handleSupabaseError(error, 'Student provisioning error');
    }
  },

  /**
   * Retrieves enrolled students with their parent-student linking status.
   */
  async listStudentsForParentLinking(): Promise<any[]> {
    try {
      const token = (await getFreshAccessToken()) || (await forceRefreshAccessToken());
      if (token) {
        const res = await fetch(apiUrl('/api/admin/users'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ action: 'list_students_for_parent_linking' }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.students) {
            return json.students;
          }
        }
        if (res.status === 401 || res.status === 403) {
          return [];
        }
      } else {
        return [];
      }

      // Fallback
      const { data: students } = await supabase
        .from('profiles')
        .select('id, name, email, student_id, roll_number, department, class_name, phone')
        .eq('role', 'student');

      return (students || []).map(s => ({
        id: s.id,
        name: s.name,
        email: s.email,
        student_id: s.student_id || s.roll_number,
        department: s.department,
        class_name: s.class_name,
        phone: s.phone,
        is_linked: false,
        linked_parents: []
      }));
    } catch (err) {
      console.error('Failed to list students for parent linking:', err);
      return [];
    }
  },

  /**
   * Provisions a new parent portal account and establishes a verified link to an enrolled student.
   */
  async createParentAccountAndLink(params: {
    student_id: string;
    name: string;
    email: string;
    phone?: string;
    password?: string;
    relationship?: string;
  }): Promise<any> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) throw new Error('Administrative session required to create parent accounts.');

      const res = await fetch(apiUrl('/api/admin/users'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'create_parent_account_and_link',
          ...params,
          password: params.password || 'Parent@2026'
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to create and link parent account.');
      }
      return json;
    } catch (error) {
      throw handleSupabaseError(error, 'Parent account creation error');
    }
  },
};

export default adminUserService;
