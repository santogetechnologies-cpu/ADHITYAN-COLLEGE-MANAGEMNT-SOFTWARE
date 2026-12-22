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
  UserCheck 
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { parentLinkingService } from '@/services/parentLinkingService';

interface StudentSearchResult {
  id: string;
  name: string;
  student_id: string;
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
}

export function ComprehensiveStudentSearchDialog({
  open,
  onOpenChange,
}: ComprehensiveStudentSearchDialogProps) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<StudentSearchResult[]>([]);
  const [searched, setSearched] = useState(false);

  const handleSearch = async () => {
    const clean = query.trim();
    if (!clean) return;

    setLoading(true);
    setSearched(true);
    try {
      const qLower = clean.toLowerCase();
      const [studentsRes, appsRes, parentLinksRes, parentAccountsRes] = await Promise.all([
        supabase.from('students').select('*'),
        supabase.from('admission_applications').select('*'),
        parentLinkingService.listParentLinks().catch(() => []),
        parentLinkingService.listParentAccounts().catch(() => []),
      ]);

      const parentAccountById = new Map<string, any>();
      for (const pa of parentAccountsRes || []) {
        parentAccountById.set(pa.id, pa);
      }

      const linksByStudentId = new Map<string, any[]>();
      for (const link of parentLinksRes || []) {
        const list = linksByStudentId.get(link.student_id) || [];
        list.push(link);
        linksByStudentId.set(link.student_id, list);
      }

      const matchedParentIds = new Set<string>();
      for (const pa of parentAccountsRes || []) {
        const parLoginId = String(pa.login_id || '').toLowerCase();
        const parName = String(pa.name || '').toLowerCase();
        const parPhone = String(pa.phone || '').toLowerCase();
        const parEmail = String(pa.email || '').toLowerCase();
        if (
          parLoginId.includes(qLower) ||
          parName.includes(qLower) ||
          parPhone.includes(qLower) ||
          parEmail.includes(qLower)
        ) {
          matchedParentIds.add(pa.id);
        }
      }

      const studentIdsMatchedByParent = new Set<string>();
      for (const link of parentLinksRes || []) {
        if (matchedParentIds.has(link.parent_id)) {
          studentIdsMatchedByParent.add(link.student_id);
        }
      }

      const byKey = new Map<string, StudentSearchResult>();

      // 1. Enrolled / Active Students from public.students (readable by Receptionist)
      if (!studentsRes.error && Array.isArray(studentsRes.data)) {
        for (const st of studentsRes.data as any[]) {
          const sId = String(st.student_id || st.roll_number || '').toLowerCase();
          const sName = String(st.name || '').toLowerCase();
          const sPhone = String(st.phone || '').toLowerCase();
          const sEmail = String(st.email || '').toLowerCase();
          const pName = String(st.parent_name || '').toLowerCase();
          const pPhone = String(st.parent_phone || '').toLowerCase();
          const linkedByParent = Boolean(st.user_id && studentIdsMatchedByParent.has(st.user_id));

          if (
            linkedByParent ||
            sId.includes(qLower) ||
            sName.includes(qLower) ||
            sPhone.includes(qLower) ||
            sEmail.includes(qLower) ||
            pName.includes(qLower) ||
            pPhone.includes(qLower)
          ) {
            const linkList = st.user_id ? linksByStudentId.get(st.user_id) || [] : [];
            const guardians = linkList.map((l) => {
              const pa = parentAccountById.get(l.parent_id);
              return {
                parent_id: l.parent_id,
                parent_login_id: pa?.login_id || l.parent?.login_id || 'PAR-UNASSIGNED',
                name: pa?.name || l.parent?.name || st.parent_name || 'Registered Guardian',
                relationship: l.relationship || 'Guardian',
                phone: pa?.phone || l.parent?.phone || st.parent_phone,
                email: pa?.email || l.parent?.email,
                verified: l.verified ?? true,
              };
            });
            if (guardians.length === 0 && (st.parent_name || st.parent_phone)) {
              guardians.push({
                parent_id: `stu-guardian-${st.id}`,
                parent_login_id: 'GUARDIAN',
                name: st.parent_name || 'Parent / Guardian',
                relationship: 'Guardian',
                phone: st.parent_phone,
                email: undefined,
                verified: false,
              });
            }

            const dedupeKey = String(st.student_id || st.user_id || st.id).trim().toLowerCase();
            byKey.set(dedupeKey, {
              id: st.user_id || st.id,
              name: st.name || 'Student',
              student_id: st.student_id || st.roll_number || 'STU-PENDING',
              email: st.email || '',
              phone: st.phone || undefined,
              department: st.department || undefined,
              class_name: st.class_name || undefined,
              status: st.status || 'active',
              guardians,
            });
          }
        }
      }

      // 2. Applicants & Pending/Approved Admissions from public.admission_applications
      if (!appsRes.error && Array.isArray(appsRes.data)) {
        for (const app of appsRes.data as any[]) {
          const appNo = String(app.application_number || '').toLowerCase();
          const aName = String(app.applicant_name || '').toLowerCase();
          const aPhone = String(app.phone || '').toLowerCase();
          const aEmail = String(app.email || '').toLowerCase();
          const pName = String(app.parent_name || '').toLowerCase();
          const pPhone = String(app.parent_phone || '').toLowerCase();
          const pEmail = String(app.parent_email || '').toLowerCase();

          if (
            appNo.includes(qLower) ||
            aName.includes(qLower) ||
            aPhone.includes(qLower) ||
            aEmail.includes(qLower) ||
            pName.includes(qLower) ||
            pPhone.includes(qLower) ||
            pEmail.includes(qLower)
          ) {
            const dedupeKey = String(app.application_number || app.student_record_id || app.id).trim().toLowerCase();
            if (byKey.has(dedupeKey)) continue;

            const guardians = [];
            if (app.parent_name || app.parent_phone || app.parent_email) {
              guardians.push({
                parent_id: `app-guardian-${app.id}`,
                parent_login_id: app.parent_relationship || 'Guardian',
                name: app.parent_name || 'Parent / Guardian',
                relationship: app.parent_relationship || 'Guardian',
                phone: app.parent_phone || undefined,
                email: app.parent_email || undefined,
                verified: false,
              });
            }

            byKey.set(dedupeKey, {
              id: app.id,
              name: app.applicant_name || 'Applicant',
              student_id: app.application_number || 'APP-PENDING',
              email: app.email || '',
              phone: app.phone || undefined,
              department: app.class_name || undefined,
              class_name: app.class_name || undefined,
              status: app.status || 'Submitted',
              guardians,
            });
          }
        }
      }

      setResults(Array.from(byKey.values()));
    } catch (err) {
      console.error('Student search failed:', err);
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
                Instant search across Student ID (STU-...), Name, Mobile Phone & Parent ID (PAR-...)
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
                placeholder="Search by Student ID (e.g. STU-2026-1042), Name, Phone, or Parent ID (PAR-2026-1042)..."
                className="pl-9"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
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
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-base">{student.name}</span>
                              <Badge variant="outline" className="text-xs font-mono bg-blue-50 text-blue-700 border-blue-200">
                                {student.student_id}
                              </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {student.department || 'Enrolled Student'} • {student.class_name || 'Semester 1'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-xs capitalize text-emerald-700 border-emerald-300 bg-emerald-50">
                            <UserCheck className="w-3 h-3 mr-1" />
                            {student.status || 'Active'}
                          </Badge>
                        </div>
                      </div>

                      {/* Contact Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <Mail className="w-3.5 h-3.5 text-slate-500" />
                          <span className="truncate">{student.email}</span>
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
                            {student.guardians.map((g) => (
                              <div key={g.parent_id} className="flex flex-col sm:flex-row sm:items-center justify-between text-xs gap-1">
                                <div>
                                  <span className="font-medium text-foreground">{g.name}</span>{' '}
                                  <span className="text-muted-foreground">({g.relationship})</span>
                                  {g.phone && <span className="text-muted-foreground ml-2">• 📞 {g.phone}</span>}
                                </div>
                                <div className="flex items-center gap-2">
                                  <Badge variant="secondary" className="font-mono text-[11px] text-blue-700 bg-blue-100">
                                    {g.parent_login_id}
                                  </Badge>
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
                Enter a Student ID, student name, phone number, or Parent ID above to search live database records.
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

