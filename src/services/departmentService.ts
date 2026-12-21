import { supabase } from '@/lib/supabase';
import { handleSupabaseError } from './api/errors';
import { matchesStudentClass } from '@/config/academicClassRegistry';
import { invalidateRequestCache } from '@/lib/requestCache';
import type { Department, Section, Profile } from '@/types/database';

function notifyDepartmentChange(action: 'create' | 'update' | 'delete', data?: any): void {
  invalidateRequestCache('db:departments');
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('college_data_updated', {
        detail: { entity: 'departments', action, data, timestamp: Date.now() },
      })
    );
  }
}

export interface DepartmentWithSections {
  id: string;
  name: string;
  duration: number;
  code?: string | null;
  created_at?: string;
  updated_at?: string;
  semesterCounts?: Record<string, number>;
  sections: Array<{
    id: string;
    name: string;
    capacity: number;
    currentStudents: number;
    assignedTeacher?: string;
    assignedTeacherId?: string;
  }>;
}

async function fetchActiveEnrolledStudents(): Promise<any[]> {
  const byKey = new Map<string, any>();
  const isActiveStatus = (raw?: string | null) => {
    const s = String(raw || 'active').trim().toLowerCase();
    return !['withdrawn', 'discontinued', 'graduated', 'rejected', 'inactive'].includes(s);
  };

  try {
    const { data: studentRows } = await supabase
      .from('students')
      .select('id, user_id, student_id, department, class_name, current_semester, status')
      .order('name', { ascending: true });
    for (const st of Array.isArray(studentRows) ? studentRows : []) {
      if (!isActiveStatus(st.status)) continue;
      const key = st.user_id || st.student_id || st.id;
      if (key) byKey.set(String(key).toLowerCase(), st);
    }
  } catch {
    // Ignore if students lookup is unavailable in mocked tests
  }

  try {
    const { data: profileRows } = await supabase
      .from('profiles')
      .select('id, student_id, roll_number, department, class_name, status')
      .eq('role', 'student')
      .eq('status', 'active')
      .order('name', { ascending: true });
    for (const p of Array.isArray(profileRows) ? profileRows : []) {
      const keyByUid = p.id ? String(p.id).toLowerCase() : '';
      const keyByCode = (p.student_id || p.roll_number || '').trim().toLowerCase();
      if ((keyByUid && byKey.has(keyByUid)) || (keyByCode && byKey.has(keyByCode))) continue;
      const key = keyByUid || keyByCode;
      if (key) byKey.set(key, p);
    }
  } catch {
    // Ignore if profiles lookup is unavailable in mocked tests
  }

  return Array.from(byKey.values());
}

function computeSemesterCounts(deptName: string, durationYears: number, enrolledStudents: any[]): Record<string, number> {
  const counts: Record<string, number> = {};
  const totalSemesters = Math.max(1, durationYears || 3) * 2;
  for (let sem = 1; sem <= totalSemesters; sem += 1) {
    const semLabel = `Semester ${sem}`;
    const targetClass = `${deptName} (${semLabel})`;
    counts[semLabel] = enrolledStudents.filter((stu) => matchesStudentClass(targetClass, stu)).length;
  }
  return counts;
}

export interface CreateDepartmentInput {
  name: string;
  duration: number;
  code?: string;
  sectionsCount?: number;
}

export interface UpdateDepartmentInput {
  name?: string;
  duration?: number;
  code?: string;
}

export const departmentService = {
  async listDepartments(search?: string): Promise<DepartmentWithSections[]> {
    try {
      let query = supabase
        .from('departments')
        .select('*')
        .order('name', { ascending: true });

      if (search && search.trim()) {
        query = query.ilike('name', `%${search.trim()}%`);
      }

      const { data: depts, error: deptError } = await query;
      if (deptError) throw deptError;

      const { data: sections, error: secError } = await supabase
        .from('sections')
        .select('*')
        .order('name', { ascending: true });
      if (secError) throw secError;

      const enrolledStudents = await fetchActiveEnrolledStudents();

      return (depts || []).map((d: Department) => {
        const deptSecsRaw = (sections || []).filter((s: Section) => s.department_id === d.id);
        const dedupedSecsMap = new Map<string, Section>();
        for (const s of deptSecsRaw) {
          const key = String(s.name || '').trim().toLowerCase();
          const prev = dedupedSecsMap.get(key);
          if (!prev || (!prev.assigned_teacher_id && !prev.assigned_teacher_name && (s.assigned_teacher_id || s.assigned_teacher_name))) {
            dedupedSecsMap.set(key, s);
          }
        }
        const deptSecs = Array.from(dedupedSecsMap.values());
        const duration = d.duration || 3;
        const semesterCounts = computeSemesterCounts(d.name, duration, enrolledStudents);

        return {
          id: d.id,
          name: d.name,
          duration,
          code: d.code,
          created_at: d.created_at,
          updated_at: d.updated_at,
          semesterCounts,
          sections: deptSecs.map((s: Section) => ({
            id: s.id,
            name: s.name,
            capacity: s.capacity || 50,
            currentStudents: semesterCounts[s.name] ?? 0,
            assignedTeacher: s.assigned_teacher_name || undefined,
            assignedTeacherId: s.assigned_teacher_id || undefined,
          })),
        };
      });
    } catch (error) {
      throw handleSupabaseError(error, 'Failed to fetch departments');
    }
  },

  async getDepartment(id: string): Promise<DepartmentWithSections> {
    try {
      const { data: dept, error: deptError } = await supabase
        .from('departments')
        .select('*')
        .eq('id', id)
        .single();
      if (deptError || !dept) throw deptError || new Error(`Department ${id} not found`);

      const { data: sections, error: secError } = await supabase
        .from('sections')
        .select('*')
        .eq('department_id', id);
      if (secError) throw secError;

      const enrolledStudents = await fetchActiveEnrolledStudents();
      const duration = dept.duration || 3;
      const semesterCounts = computeSemesterCounts(dept.name, duration, enrolledStudents);

      return {
        id: dept.id,
        name: dept.name,
        duration,
        code: dept.code,
        created_at: dept.created_at,
        updated_at: dept.updated_at,
        semesterCounts,
        sections: (sections || []).map((s: Section) => ({
          id: s.id,
          name: s.name,
          capacity: s.capacity || 50,
          currentStudents: semesterCounts[s.name] ?? 0,
          assignedTeacher: s.assigned_teacher_name || undefined,
          assignedTeacherId: s.assigned_teacher_id || undefined,
        })),
      };
    } catch (error) {
      throw handleSupabaseError(error, `Failed to load department ${id}`);
    }
  },

  async createDepartment(input: CreateDepartmentInput): Promise<DepartmentWithSections> {
    try {
      const trimmedName = input.name.trim();
      if (!trimmedName) {
        throw new Error('Department name is required.');
      }

      // Fetch existing departments from Supabase and prevent case-insensitive duplicates
      const { data: existingDepts, error: lookupError } = await supabase
        .from('departments')
        .select('id, name');
      if (lookupError) throw lookupError;

      const duplicate = (existingDepts || []).find(
        (d: any) => String(d.name || '').trim().toLowerCase() === trimmedName.toLowerCase()
      );
      if (duplicate) {
        throw new Error(`Department "${duplicate.name}" already exists.`);
      }

      const derivedCode = input.code?.trim() || trimmedName.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 8);

      const { data: created, error } = await (supabase
        .from('departments') as any)
        .insert({
          name: trimmedName,
          duration: input.duration,
          code: derivedCode,
        })
        .select()
        .single();

      if (error || !created) throw error || new Error('Failed to create department');

      // Automatically create sections if requested
      const count = input.sectionsCount || 1;
      const createdSections: any[] = [];

      for (let i = 0; i < count; i++) {
        const { data: sec, error: secError } = await (supabase
          .from('sections') as any)
          .insert({
            department_id: created.id,
            name: `Semester ${i + 1}`,
            capacity: 50,
            current_students: 0,
          })
          .select()
          .single();

        if (!secError && sec) {
          createdSections.push(sec);
        }
      }

      notifyDepartmentChange('create', created);

      return {
        id: created.id,
        name: created.name,
        duration: created.duration,
        code: created.code,
        created_at: created.created_at,
        updated_at: created.updated_at,
        sections: createdSections.map(s => ({
          id: s.id,
          name: s.name,
          capacity: s.capacity || 50,
          currentStudents: s.current_students || 0,
          assignedTeacher: s.assigned_teacher_name || undefined,
        })),
      };
    } catch (error) {
      throw handleSupabaseError(error, 'Failed to create department');
    }
  },

  async updateDepartment(id: string, input: UpdateDepartmentInput): Promise<Department> {
    try {
      const updatePayload: Partial<Department> = {};
      if (input.name !== undefined) {
        const trimmedName = input.name.trim();
        if (!trimmedName) {
          throw new Error('Department name is required.');
        }
        const { data: existingDepts, error: lookupError } = await supabase
          .from('departments')
          .select('id, name');
        if (lookupError) throw lookupError;
        const duplicate = (existingDepts || []).find(
          (d: any) => d.id !== id && String(d.name || '').trim().toLowerCase() === trimmedName.toLowerCase()
        );
        if (duplicate) {
          throw new Error(`Department "${duplicate.name}" already exists.`);
        }
        updatePayload.name = trimmedName;
      }
      if (input.duration !== undefined) updatePayload.duration = input.duration;
      if (input.code !== undefined) updatePayload.code = input.code.trim();

      const { data, error } = await (supabase
        .from('departments') as any)
        .update(updatePayload)
        .eq('id', id)
        .select()
        .single();

      if (error || !data) throw error || new Error('Failed to update department');
      notifyDepartmentChange('update', data);
      return data;
    } catch (error) {
      throw handleSupabaseError(error, 'Failed to update department');
    }
  },

  async deleteDepartment(id: string): Promise<void> {
    try {
      // First delete dependent sections
      await supabase.from('sections').delete().eq('department_id', id);

      const { error } = await supabase
        .from('departments')
        .delete()
        .eq('id', id);

      if (error) throw error;
      notifyDepartmentChange('delete', { id });
    } catch (error) {
      throw handleSupabaseError(error, 'Failed to delete department');
    }
  },

  async listTeachers(): Promise<Profile[]> {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('role', 'teacher')
        .eq('status', 'active')
        .order('name', { ascending: true });

      if (error) throw error;
      return data || [];
    } catch (error) {
      throw handleSupabaseError(error, 'Failed to load teachers');
    }
  },
};

export default departmentService;

