import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { 
  Search, 
  GraduationCap, 
  Users, 
  Phone, 
  Mail, 
  ShieldCheck, 
  Loader2, 
  UserCheck,
  AlertCircle,
  ExternalLink
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

export interface StudentSearchResult {
  id: string;
  name: string;
  student_id: string;
  admission_number?: string;
  email: string;
  phone?: string;
  department?: string;
  class_name?: string;
  status?: string;
  guardians: Array<{
    parent_id: string;
    parent_login_id?: string;
    name: string;
    relationship: string;
    phone?: string;
    email?: string;
    verified: boolean;
  }>;
}

interface ComprehensiveStudentSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectStudent?: (student: StudentSearchResult) => void;
}

export function ComprehensiveStudentSearchDialog({
  open,
  onOpenChange,
  onSelectStudent,
}: ComprehensiveStudentSearchDialogProps) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<StudentSearchResult[]>([]);
  const [searched, setSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const handleSearch = async () => {
    const clean = query.trim();
    if (!clean) return;

    setLoading(true);
    setSearched(true);
    setSearchError(null);
    try {
      const qLower = clean.toLowerCase();

      // Fetch authorized student/admission/profile sources using ONLY confirmed schema columns
      const [studentsRes, admissionsRes, profilesRes] = await Promise.all([
        supabase
          .from('students')
          .select('id, user_id, student_id, roll_number, name, email, phone, department, class_name, current_semester, status'),
        supabase
          .from('admission_applications')
          .select('id, application_number, applicant_name, email, phone, class_name, status, parent_name, parent_phone, student_record_id, extra'),
        supabase
          .from('profiles')
          .select('*')
          .in('role', ['student', 'parent']),
      ]);

      const hadStudentsErr = Boolean(studentsRes.error);
      const hadAdmissionsErr = Boolean(admissionsRes.error);
      const hadProfilesErr = Boolean(profilesRes.error);

      if (hadStudentsErr && hadAdmissionsErr && hadProfilesErr) {
        throw new Error(
          studentsRes.error?.message ||
            admissionsRes.error?.message ||
            profilesRes.error?.message ||
            'Unable to query student records.'
        );
      }

      if (hadStudentsErr) {
        console.warn('Student search students query warning:', studentsRes.error?.message);
      }
      if (hadAdmissionsErr) {
        console.warn('Student search admissions query warning:', admissionsRes.error?.message);
      }

      const studentRows = !studentsRes.error && Array.isArray(studentsRes.data) ? studentsRes.data : [];
      const admissionRows = !admissionsRes.error && Array.isArray(admissionsRes.data) ? admissionsRes.data : [];
      const allProfiles = !profilesRes.error && Array.isArray(profilesRes.data) ? profilesRes.data : [];

      const stdProfiles = allProfiles.filter((p: any) => p.role === 'student');
      const parentProfiles = allProfiles.filter((p: any) => p.role === 'parent');

      const matchedByKey = new Map<string, StudentSearchResult>();
      const profileById = new Map<string, any>(stdProfiles.map((p: any) => [p.id, p]));
      const studentByRecordId = new Map<string, any>(studentRows.map((s: any) => [s.id, s]));
      const studentByUserId = new Map<string, any>(
        studentRows.filter((s: any) => s.user_id).map((s: any) => [s.user_id, s])
      );
      const admissionByStudentRecordId = new Map<string, any>(
        admissionRows.filter((a: any) => a.student_record_id).map((a: any) => [a.student_record_id, a])
      );

      const matchesQuery = (...fields: Array<string | null | undefined>) =>
        fields.some((f) => String(f || '').trim().toLowerCase().includes(qLower));

      const dedupeGuardians = (guardians: StudentSearchResult['guardians']) => {
        const result: StudentSearchResult['guardians'] = [];
        for (const g of guardians) {
          const gId = String(g.parent_id || '').trim().toLowerCase();
          const gLogin = String(g.parent_login_id || '').trim().toLowerCase();
          const gEmail = String(g.email || '').trim().toLowerCase();
          const gPhone = String(g.phone || '').replace(/\D/g, '');
          const gName = String(g.name || '').trim().toLowerCase();

          const matchIdx = result.findIndex((eg) => {
            const eId = String(eg.parent_id || '').trim().toLowerCase();
            const eLogin = String(eg.parent_login_id || '').trim().toLowerCase();
            const eEmail = String(eg.email || '').trim().toLowerCase();
            const ePhone = String(eg.phone || '').replace(/\D/g, '');
            const eName = String(eg.name || '').trim().toLowerCase();

            if (gId && eId && gId === eId) return true;
            if (gLogin && eLogin && gLogin === eLogin) return true;
            if (gEmail && eEmail && gEmail === eEmail) return true;
            if (gPhone && ePhone && gPhone === ePhone && (!gName || !eName || gName === eName)) return true;
            if (gName && eName && gName === eName && (g.verified || eg.verified)) return true;
            return false;
          });

          if (matchIdx === -1) {
            result.push({ ...g });
          } else {
            const existing = result[matchIdx];
            result[matchIdx] = {
              ...existing,
              parent_id: existing.parent_id || g.parent_id,
              parent_login_id: existing.parent_login_id || g.parent_login_id,
              name: existing.name && existing.name !== 'Guardian' ? existing.name : g.name,
              relationship: existing.relationship || g.relationship,
              phone: existing.phone || g.phone,
              email: existing.email || g.email,
              verified: existing.verified || g.verified,
            };
          }
        }
        return result;
      };

      const upsertResult = (key: string, incoming: StudentSearchResult) => {
        const existing = matchedByKey.get(key);
        if (!existing) {
          matchedByKey.set(key, {
            ...incoming,
            guardians: dedupeGuardians(incoming.guardians),
          });
          return;
        }
        const mergedGuardians = dedupeGuardians([...existing.guardians, ...incoming.guardians]);
        matchedByKey.set(key, {
          ...existing,
          name: existing.name !== 'Student' ? existing.name : incoming.name,
          student_id: existing.student_id !== 'STU-PENDING' ? existing.student_id : incoming.student_id,
          admission_number: existing.admission_number || incoming.admission_number,
          email: existing.email || incoming.email,
          phone: existing.phone || incoming.phone,
          department: existing.department || incoming.department,
          class_name: existing.class_name || incoming.class_name,
          status: existing.status || incoming.status,
          guardians: mergedGuardians,
        });
      };

      // 1. Search enrolled/admitted students table (accessible to Receptionist, Admin, Principal, etc.)
      for (const s of studentRows) {
        const linkedAdm = admissionByStudentRecordId.get(s.id);
        const linkedProf = s.user_id ? profileById.get(s.user_id) : undefined;
        const admNo = linkedAdm?.application_number || '';
        const parentName = linkedAdm?.parent_name || '';
        const parentPhone = linkedAdm?.parent_phone || '';
        if (
          matchesQuery(
            s.name,
            s.student_id,
            s.roll_number,
            s.email,
            s.phone,
            parentName,
            parentPhone,
            admNo,
            linkedProf?.roll_number,
            linkedProf?.login_id
          )
        ) {
          const dedupKey = s.user_id || s.student_id || s.id;
          const guardians = parentName || parentPhone
            ? [{
                parent_id: `student-guardian-${s.id}`,
                parent_login_id: undefined,
                name: parentName || 'Parent / Guardian',
                relationship: 'Guardian',
                phone: parentPhone || undefined,
                verified: Boolean(s.user_id),
              }]
            : [];
          upsertResult(dedupKey, {
            id: s.user_id || s.id,
            name: s.name || 'Student',
            student_id: s.student_id || s.roll_number || linkedProf?.student_id || 'STU-PENDING',
            admission_number: admNo || undefined,
            email: s.email || '',
            phone: s.phone || undefined,
            department: s.department || undefined,
            class_name: s.class_name || (s.current_semester ? `Semester ${s.current_semester}` : undefined),
            status: s.status || 'active',
            guardians,
          });
        }
      }

      // 2. Search admission_applications table (includes Submitted, Under Review, Approved, Enrolled)
      for (const a of admissionRows) {
        const linkedStudent = a.student_record_id ? studentByRecordId.get(a.student_record_id) : undefined;
        const plannedStudentId =
          a.extra && typeof a.extra === 'object' ? String((a.extra as any).planned_student_id || '') : '';
        if (
          matchesQuery(
            a.applicant_name,
            a.application_number,
            plannedStudentId,
            a.email,
            a.phone,
            a.parent_name,
            a.parent_phone,
            linkedStudent?.student_id,
            linkedStudent?.roll_number
          )
        ) {
          const dedupKey =
            linkedStudent?.user_id ||
            linkedStudent?.student_id ||
            a.student_record_id ||
            a.application_number ||
            a.id;
          const guardians = a.parent_name || a.parent_phone
            ? [{
                parent_id: `adm-guardian-${a.id}`,
                parent_login_id: undefined,
                name: a.parent_name || 'Parent / Guardian',
                relationship: 'Guardian',
                phone: a.parent_phone || undefined,
                verified: false,
              }]
            : [];
          upsertResult(dedupKey, {
            id: linkedStudent?.user_id || a.student_record_id || a.id,
            name: a.applicant_name || linkedStudent?.name || 'Student',
            student_id: linkedStudent?.student_id || plannedStudentId || a.application_number || 'STU-PENDING',
            admission_number: a.application_number || undefined,
            email: a.email || linkedStudent?.email || '',
            phone: a.phone || linkedStudent?.phone || undefined,
            department: linkedStudent?.department || a.class_name || undefined,
            class_name: linkedStudent?.class_name || a.class_name || undefined,
            status: linkedStudent?.status || a.status || 'Submitted',
            guardians,
          });
        }
      }

      // 3. Search profiles & parent_student_links (when permitted by RLS)
      const matchedProfileIds = new Set<string>();
      for (const p of stdProfiles) {
        const sId = p.student_id || p.roll_number || p.login_id || '';
        const pName = p.name || `${p.first_name || ''} ${p.last_name || ''}`.trim();
        if (matchesQuery(sId, pName, p.phone, p.email)) {
          matchedProfileIds.add(p.id);
        }
      }

      const matchedParentIds = parentProfiles
        .filter((p: any) => matchesQuery(p.login_id, p.name, p.phone, p.email))
        .map((p: any) => p.id);

      if (matchedParentIds.length > 0) {
        const { data: links } = await supabase
          .from('parent_student_links')
          .select('student_id')
          .in('parent_id', matchedParentIds);
        if (links) {
          for (const l of links) matchedProfileIds.add(l.student_id);
        }
      }

      const profileIdList = Array.from(matchedProfileIds);
      if (profileIdList.length > 0) {
        const { data: allLinks } = await supabase
          .from('parent_student_links')
          .select('parent_id, student_id, relationship, verified')
          .in('student_id', profileIdList);

        const parentIds = (allLinks || []).map((l: any) => l.parent_id);
        const parentProfileMap = new Map<string, any>(parentProfiles.map((p: any) => [p.id, p]));
        if (parentIds.length > 0) {
          const { data: pData } = await supabase
            .from('profiles')
            .select('id, name, login_id, phone, email')
            .in('id', parentIds);
          if (pData) {
            pData.forEach((p: any) => parentProfileMap.set(p.id, p));
          }
        }

        for (const sId of profileIdList) {
          let p = profileById.get(sId);
          if (!p) {
            const { data: fetched } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', sId)
              .maybeSingle();
            if (fetched) p = fetched;
          }
          if (!p) continue;

          const linkedStudent = studentByUserId.get(p.id);
          const linkedAdm = linkedStudent ? admissionByStudentRecordId.get(linkedStudent.id) : undefined;
          const studentLinks = (allLinks || []).filter((l: any) => l.student_id === sId);
          const guardians = studentLinks.map((l: any) => {
            const parentProfile = parentProfileMap.get(l.parent_id);
            return {
              parent_id: l.parent_id,
              parent_login_id: parentProfile?.login_id || 'PAR-UNASSIGNED',
              name: parentProfile?.name || 'Registered Guardian',
              relationship: l.relationship || 'Guardian',
              phone: parentProfile?.phone,
              email: parentProfile?.email,
              verified: l.verified ?? true,
            };
          });

          const dedupKey = p.id;
          upsertResult(dedupKey, {
            id: p.id,
            name: p.name || `${p.first_name || ''} ${p.last_name || ''}`.trim() || 'Student',
            student_id: p.student_id || p.roll_number || p.login_id || 'STU-PENDING',
            admission_number: linkedAdm?.application_number || undefined,
            email: p.email || '',
            phone: p.phone,
            department: p.department,
            class_name: p.class_name,
            status: p.status || 'active',
            guardians,
          });
        }
      }

      setResults(Array.from(matchedByKey.values()));
      if (hadStudentsErr && matchedByKey.size === 0) {
        setSearchError(`Unable to query enrolled students: ${studentsRes.error?.message}`);
      }
    } catch (err: any) {
      console.error('Student search failed:', err);
      setResults([]);
      setSearchError(err?.message || 'Failed to search student records. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto p-6">
        <DialogHeader className="pb-3 border-b">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
              <Search className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-xl font-bold">Comprehensive Student Front-Office Search</DialogTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Instant search across Student ID, Admission No., Name, Mobile Phone &amp; Parent Details
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          {/* Search Bar */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by Student ID, Admission No., Name, Phone, or Parent Name/Phone..."
                className="pl-9"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (searchError) setSearchError(null);
                }}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              />
            </div>
            <Button onClick={handleSearch} disabled={loading || !query.trim()} className="px-5">
              {loading ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Search className="h-4 w-4 mr-1.5" />}
              Search
            </Button>
          </div>

          {/* Results List */}
          <div className="space-y-3 pt-1">
            {loading ? (
              <div className="py-12 text-center text-muted-foreground">
                <Loader2 className="w-7 h-7 animate-spin mx-auto mb-2 text-primary" />
                <p className="text-xs">Querying institutional database records...</p>
              </div>
            ) : searchError ? (
              <div className="py-10 text-center text-destructive border border-destructive/30 rounded-xl bg-destructive/5 px-4">
                <AlertCircle className="w-8 h-8 mx-auto mb-2" />
                <p className="font-semibold text-sm">Search Failed</p>
                <p className="text-xs mt-1">{searchError}</p>
              </div>
            ) : searched && results.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground border rounded-xl bg-muted/20">
                <GraduationCap className="w-10 h-10 mx-auto mb-2 opacity-40" />
                <p className="font-semibold text-sm">No Student Records Found</p>
                <p className="text-xs mt-1">
                  No matching student or parent records found for <span className="font-mono font-medium text-foreground">"{query}"</span>.
                </p>
              </div>
            ) : results.length > 0 ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
                  <span>Found {results.length} student record{results.length > 1 ? 's' : ''}</span>
                  <span>Institutional Database</span>
                </div>
                {results.map((student) => (
                  <Card key={student.id} className="border hover:border-primary/40 transition-colors shadow-sm">
                    <CardContent className="p-4 space-y-3">
                      {/* Top Student Header */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-3">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-sm">
                            {student.name.charAt(0)}
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-base">{student.name}</span>
                              <Badge variant="outline" className="text-xs font-mono bg-blue-50 text-blue-700 border-blue-200">
                                {student.student_id}
                              </Badge>
                              {student.admission_number && student.admission_number !== student.student_id && (
                                <Badge variant="secondary" className="text-[11px] font-mono">
                                  Adm: {student.admission_number}
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {student.department || 'Enrolled Student'}{student.class_name && student.class_name !== student.department ? ` • ${student.class_name}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-xs capitalize text-emerald-700 border-emerald-300 bg-emerald-50">
                            <UserCheck className="w-3 h-3 mr-1" />
                            {student.status || 'Active'}
                          </Badge>
                          {onSelectStudent && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              onClick={() => onSelectStudent(student)}
                            >
                              <ExternalLink className="w-3 h-3 mr-1" />
                              Open Record
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Contact Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <Mail className="w-3.5 h-3.5 text-slate-500" />
                          <span className="truncate">{student.email || 'Email not registered'}</span>
                        </div>
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <Phone className="w-3.5 h-3.5 text-slate-500" />
                          <span>{student.phone || 'Phone not registered'}</span>
                        </div>
                      </div>

                      {/* Linked Guardians Box */}
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                          <Users className="w-3.5 h-3.5 text-blue-600" />
                          <span>Linked Guardian & Parent Account</span>
                        </div>
                        {student.guardians.length === 0 ? (
                          <p className="text-xs text-muted-foreground italic pl-5">
                            No parent account linked yet. Link parent during admission confirmation.
                          </p>
                        ) : (
                          <div className="space-y-1 pl-5">
                            {student.guardians.map((g, gIdx) => (
                              <div key={`${g.parent_id || g.email || g.name}-${gIdx}`} className="flex flex-col sm:flex-row sm:items-center justify-between text-xs gap-1">
                                <div>
                                  <span className="font-medium text-foreground">{g.name}</span>{' '}
                                  <span className="text-muted-foreground">({g.relationship})</span>
                                  {g.phone && <span className="text-muted-foreground ml-2">• 📞 {g.phone}</span>}
                                </div>
                                <div className="flex items-center gap-2">
                                  {g.parent_login_id && (
                                    <Badge variant="secondary" className="font-mono text-[11px] text-blue-700 bg-blue-100">
                                      {g.parent_login_id}
                                    </Badge>
                                  )}
                                  {g.verified && (
                                    <Badge variant="outline" className="text-[10px] text-emerald-700 border-emerald-300">
                                      <ShieldCheck className="w-3 h-3 mr-0.5" /> Verified
                                    </Badge>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <div className="py-8 text-center text-muted-foreground text-xs">
                Enter a Student ID, Admission Number, student name, phone number, or Parent details above to search live database records.
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

