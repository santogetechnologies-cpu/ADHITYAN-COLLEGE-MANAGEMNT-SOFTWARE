import { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  Award,
  CheckCircle2,
  Download,
  Eye,
  FileCheck2,
  Medal,
  Pencil,
  Plus,
  Printer,
  Search,
  Settings2,
  Trash2,
  Trophy,
  XCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { exportToCSV } from '@/lib/exportUtils';
import {
  DEFAULT_AWARD_CATEGORIES,
  parseSportsList,
  sportsService,
  type AchievementStatus,
  type CompetitionLevel,
  type SportsAchievement,
  type SportsEvent,
  type SportsTeam,
} from '@/services/sportsService';

const LEVELS: CompetitionLevel[] = ['College', 'Inter-College', 'District', 'State', 'National', 'International'];
const STATUSES: AchievementStatus[] = ['Draft', 'Submitted', 'Under Review', 'Verified', 'Published', 'Rejected'];

export function SportsAchievementsModule({
  events,
  teams,
  achievements,
  canEdit,
  onReload,
}: {
  events: SportsEvent[];
  teams: SportsTeam[];
  achievements: SportsAchievement[];
  canEdit: boolean;
  onReload: () => Promise<void>;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [students, setStudents] = useState<any[]>([]);
  const [awardCategories, setAwardCategories] = useState<string[]>(DEFAULT_AWARD_CATEGORIES);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [sportFilter, setSportFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('all');
  const [levelFilter, setLevelFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [certModal, setCertModal] = useState<SportsAchievement | null>(null);
  const [catOpen, setCatOpen] = useState(false);
  const [newCat, setNewCat] = useState('');
  const [busy, setBusy] = useState(false);

  const blankForm = (): SportsAchievement => ({
    id: '',
    achievement_type: 'Individual',
    student_id: '',
    student_name: '',
    department: '',
    course: '',
    semester: '',
    team_id: '',
    team_name: '',
    captain: '',
    coach: '',
    event_name: '',
    sport: '',
    competition_level: 'College',
    title: '',
    position: '1st',
    academic_year: `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`,
    medal: awardCategories[0] || 'Gold Medal',
    awarded_date: new Date().toISOString().slice(0, 10),
    description: '',
    certificate_no: `CERT-SPT-${Date.now().toString().slice(-6)}`,
    certificate_url: '',
    status: 'Verified',
    verified_by: user?.name || '',
    verified_at: new Date().toISOString().slice(0, 10),
    remarks: '',
  });
  const [form, setForm] = useState<SportsAchievement>(blankForm);

  useEffect(() => {
    (supabase as any)
      .from('students')
      .select('id, user_id, student_id, roll_number, name, department, class_name, current_semester')
      .eq('status', 'active')
      .order('name')
      .then(({ data }: any) => setStudents(data || []))
      .catch(() => setStudents([]));
    sportsService.listAwardCategories().then(setAwardCategories).catch(() => {});
  }, []);

  // Dashboard Metrics
  const stats = useMemo(() => {
    const verified = achievements.filter((a) => !a.status || a.status === 'Verified' || a.status === 'Published');
    const gold = verified.filter((a) => /gold/i.test(a.medal)).length;
    const silver = verified.filter((a) => /silver/i.test(a.medal)).length;
    const bronze = verified.filter((a) => /bronze/i.test(a.medal)).length;
    const winners = verified.filter((a) => /winner|champion/i.test(a.medal)).length;
    const runners = verified.filter((a) => /runner/i.test(a.medal)).length;
    const certs = verified.filter((a) => Boolean(a.certificate_no)).length;
    const pending = achievements.filter((a) => a.status && ['Draft', 'Submitted', 'Under Review'].includes(a.status)).length;
    return {
      total: achievements.length,
      gold,
      silver,
      bronze,
      winners,
      runners,
      individual: achievements.filter((a) => (a.achievement_type || 'Individual') === 'Individual').length,
      team: achievements.filter((a) => a.achievement_type === 'Team').length,
      certs,
      pending,
    };
  }, [achievements]);

  const deptTally = useMemo(() => {
    const map = new Map<string, number>();
    achievements.forEach((a) => {
      const d = a.department || 'General';
      map.set(d, (map.get(d) || 0) + 1);
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [achievements]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return achievements.filter((a) => {
      if (sportFilter !== 'all' && a.sport !== sportFilter) return false;
      if (deptFilter !== 'all' && a.department !== deptFilter) return false;
      if (yearFilter !== 'all' && a.academic_year !== yearFilter) return false;
      if (levelFilter !== 'all' && a.competition_level !== levelFilter) return false;
      if (statusFilter !== 'all' && (a.status || 'Verified') !== statusFilter) return false;
      if (q) {
        const hay = `${a.student_id} ${a.student_name} ${a.team_name} ${a.title || ''} ${a.event_name} ${a.sport}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [achievements, search, sportFilter, deptFilter, yearFilter, levelFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const selectedEventSports = useMemo(() => {
    const ev = events.find((e) => e.name === form.event_name);
    const list = ev ? parseSportsList(ev.sport) : [];
    if (form.sport && !list.some((s) => s.toLowerCase() === form.sport.toLowerCase())) {
      return [...list, form.sport];
    }
    return list;
  }, [events, form.event_name, form.sport]);

  const handleSelectStudent = (sid: string) => {
    const s = students.find((x) => (x.student_id || x.roll_number || x.id) === sid);
    if (!s) return;
    setForm((prev) => ({
      ...prev,
      student_id: s.student_id || s.roll_number || s.id,
      student_name: s.name || '',
      department: s.department || '',
      course: s.class_name || s.department || '',
      semester: s.current_semester ? `Semester ${s.current_semester}` : '',
    }));
  };

  const handleSave = async () => {
    if (!form.student_name.trim() && !form.team_name.trim()) {
      return toast({ title: 'Select a student or enter team name', variant: 'destructive' });
    }
    if (!form.sport.trim() || !form.event_name.trim()) {
      return toast({ title: 'Sport and Tournament/Event are required', variant: 'destructive' });
    }
    if (!form.id) {
      const dup = achievements.find(
        (a) =>
          a.student_id === form.student_id &&
          a.event_name.toLowerCase() === form.event_name.toLowerCase() &&
          a.medal === form.medal &&
          (a.title || '') === (form.title || '')
      );
      if (dup) {
        return toast({ title: 'Duplicate achievement already exists for this student & event', variant: 'destructive' });
      }
    }

    setBusy(true);
    try {
      const payload: SportsAchievement = {
        ...form,
        id: form.id || `${Date.now()}`,
        title: form.title?.trim() || `${form.medal} — ${form.event_name}`,
        certificate_no: form.certificate_no?.trim() || `CERT-SPT-${Date.now().toString().slice(-6)}`,
      };
      const next = form.id
        ? achievements.map((a) => (a.id === form.id ? payload : a))
        : [payload, ...achievements];
      await sportsService.saveAchievements(next);
      toast({ title: form.id ? 'Achievement updated' : 'Achievement saved' });
      setFormOpen(false);
      await onReload();
    } catch (e: any) {
      toast({ title: 'Save failed', description: e?.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const updateStatus = async (id: string, status: AchievementStatus) => {
    setBusy(true);
    try {
      const next = achievements.map((a) =>
        a.id === id
          ? {
              ...a,
              status,
              verified_by: ['Verified', 'Published'].includes(status) ? user?.name || 'Admin' : a.verified_by,
              verified_at: ['Verified', 'Published'].includes(status) ? new Date().toISOString().slice(0, 10) : a.verified_at,
            }
          : a
      );
      await sportsService.saveAchievements(next);
      toast({ title: `Status updated to ${status}` });
      await onReload();
    } catch (e: any) {
      toast({ title: 'Update failed', description: e?.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const removeAchievement = async (id: string) => {
    setBusy(true);
    try {
      await sportsService.saveAchievements(achievements.filter((a) => a.id !== id));
      toast({ title: 'Achievement deleted' });
      await onReload();
    } catch (e: any) {
      toast({ title: 'Delete failed', description: e?.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Total Achievements', val: stats.total, cls: 'text-[#304B8E]' },
          { label: 'Gold Medals', val: stats.gold, cls: 'text-amber-600' },
          { label: 'Silver / Bronze', val: `${stats.silver} / ${stats.bronze}`, cls: 'text-slate-700' },
          { label: 'Winners / Runners', val: `${stats.winners} / ${stats.runners}`, cls: 'text-emerald-700' },
          { label: 'Pending Review', val: stats.pending, cls: 'text-rose-600' },
        ].map((k) => (
          <Card key={k.label} className="rounded-xl">
            <CardContent className="p-4">
              <div className="text-xs text-muted-foreground">{k.label}</div>
              <div className={`text-2xl font-bold mt-1 ${k.cls}`}>{k.val}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Main Achievements Table & Controls */}
      <Card className="rounded-2xl">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold text-[#304B8E]">
              <Medal className="w-5 h-5 text-[#4688BD]" /> Sports Achievements &amp; Certificates
            </CardTitle>
            <CardDescription className="text-xs">
              Individual &amp; team awards, verification workflow, and official certificates
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <Button size="sm" variant="outline" onClick={() => setCatOpen(true)} className="h-8 text-xs">
                <Settings2 className="w-3.5 h-3.5 mr-1" /> Award Categories
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              disabled={filtered.length === 0}
              onClick={() =>
                exportToCSV(
                  'sports-achievements',
                  ['Student ID', 'Name', 'Department', 'Type', 'Sport', 'Event', 'Level', 'Award', 'Year', 'Certificate No', 'Status'],
                  filtered.map((a) => [
                    a.student_id,
                    a.student_name || a.team_name,
                    a.department || '',
                    a.achievement_type || 'Individual',
                    a.sport,
                    a.event_name,
                    a.competition_level || 'College',
                    a.medal,
                    a.academic_year,
                    a.certificate_no || '',
                    a.status || 'Verified',
                  ])
                )
              }
              className="h-8 text-xs"
            >
              <Download className="w-3.5 h-3.5 mr-1" /> Export CSV
            </Button>
            {canEdit && (
              <Button
                size="sm"
                onClick={() => {
                  setForm(blankForm());
                  setFormOpen(true);
                }}
                className="h-8 text-xs"
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> Add Achievement
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Search & Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            <div className="relative sm:col-span-2">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Search Student ID, Name, Event..."
                className="pl-8 h-8 text-xs"
              />
            </div>
            <Select value={sportFilter} onValueChange={(v) => { setSportFilter(v); setPage(1); }}>
              <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="All Sports" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sports</SelectItem>
                {Array.from(new Set(achievements.map((a) => a.sport).filter(Boolean))).map((s) => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={deptFilter} onValueChange={(v) => { setDeptFilter(v); setPage(1); }}>
              <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="All Depts" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Departments</SelectItem>
                {deptTally.map(([d]) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={levelFilter} onValueChange={(v) => { setLevelFilter(v); setPage(1); }}>
              <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="All Levels" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Levels</SelectItem>
                {LEVELS.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
              <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="All Status" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                {STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student / Team</TableHead>
                <TableHead>Sport &amp; Tournament</TableHead>
                <TableHead>Level &amp; Year</TableHead>
                <TableHead>Award / Position</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginated.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-10 text-sm text-muted-foreground">
                    <Trophy className="w-8 h-8 mx-auto mb-2 text-muted-foreground/40" />
                    No sports achievements found matching your filters.
                  </TableCell>
                </TableRow>
              ) : (
                paginated.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>
                      <div className="font-semibold text-slate-900">
                        {a.achievement_type === 'Team' ? a.team_name || a.student_name : a.student_name}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {a.student_id ? `${a.student_id} • ` : ''}{a.department || a.achievement_type || 'Individual'}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{a.title || a.event_name}</div>
                      <div className="text-[11px] text-muted-foreground">{a.sport} • {a.event_name}</div>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div>{a.competition_level || 'College'}</div>
                      <div className="text-muted-foreground">{a.academic_year}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10px]">
                        <Award className="w-3 h-3 mr-1 text-amber-500" /> {a.medal} {a.position ? `(${a.position})` : ''}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={a.status === 'Published' || a.status === 'Verified' ? 'default' : a.status === 'Rejected' ? 'destructive' : 'secondary'} className="text-[10px]">
                        {a.status || 'Verified'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right space-x-1 whitespace-nowrap">
                      <Button size="icon" variant="ghost" className="h-7 w-7" title="View Certificate" onClick={() => setCertModal(a)}>
                        <Eye className="w-3.5 h-3.5" />
                      </Button>
                      {canEdit && (
                        <>
                          {a.status !== 'Published' && (
                            <Button size="icon" variant="ghost" className="h-7 w-7 text-emerald-600" title="Verify & Publish" onClick={() => void updateStatus(a.id, 'Published')}>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                          {a.status !== 'Rejected' && (
                            <Button size="icon" variant="ghost" className="h-7 w-7 text-amber-600" title="Reject" onClick={() => void updateStatus(a.id, 'Rejected')}>
                              <XCircle className="w-3.5 h-3.5" />
                            </Button>
                          )}
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            title="Edit"
                            onClick={() => {
                              setForm({ ...blankForm(), ...a });
                              setFormOpen(true);
                            }}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" title="Delete" onClick={() => void removeAchievement(a.id)}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-muted-foreground pt-2">
              <span>Page {page} of {totalPages} ({filtered.length} records)</span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add / Edit Achievement Modal */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? 'Edit Sports Achievement' : 'Record Sports Achievement'}</DialogTitle>
            <DialogDescription>Link to an enrolled student or sports team with award &amp; certificate details</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <Label>Achievement Type</Label>
              <Select value={form.achievement_type || 'Individual'} onValueChange={(v: any) => setForm({ ...form, achievement_type: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Individual">Individual</SelectItem>
                  <SelectItem value="Team">Team</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {form.achievement_type === 'Team' ? (
              <div>
                <Label>Select Sports Team</Label>
                <Select
                  value={form.team_id || ''}
                  onValueChange={(tid) => {
                    const tm = teams.find((t) => t.id === tid);
                    setForm({
                      ...form,
                      team_id: tid,
                      team_name: tm ? `${tm.sport} (${tm.category})` : '',
                      student_name: tm ? `${tm.sport} (${tm.category})` : form.student_name,
                      sport: tm?.sport || form.sport,
                      captain: tm?.captain || '',
                      coach: tm?.coach || '',
                    });
                  }}
                >
                  <SelectTrigger className="mt-1"><SelectValue placeholder="Select team" /></SelectTrigger>
                  <SelectContent>
                    {teams.map((t) => <SelectItem key={t.id} value={t.id}>{t.sport} ({t.category})</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div>
                <Label>Select Enrolled Student *</Label>
                <Select value={form.student_id} onValueChange={handleSelectStudent}>
                  <SelectTrigger className="mt-1"><SelectValue placeholder="Select Student ID" /></SelectTrigger>
                  <SelectContent>
                    {students.map((s) => {
                      const sid = s.student_id || s.roll_number || s.id;
                      return <SelectItem key={s.id} value={sid}>{sid} — {s.name}</SelectItem>;
                    })}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div>
              <Label>Student / Team Name *</Label>
              <Input value={form.student_name} onChange={(e) => setForm({ ...form, student_name: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label>Department</Label>
              <Input value={form.department || ''} onChange={(e) => setForm({ ...form, department: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label>Tournament / Event *</Label>
              <Select
                value={form.event_name}
                onValueChange={(v) => {
                  const ev = events.find((e) => e.name === v);
                  const evSports = parseSportsList(ev?.sport || '');
                  const nextSport =
                    evSports.length === 1
                      ? evSports[0]
                      : evSports.some((s) => s.toLowerCase() === form.sport.toLowerCase())
                        ? form.sport
                        : '';
                  setForm({ ...form, event_name: v, sport: nextSport });
                }}
              >
                <SelectTrigger className="mt-1"><SelectValue placeholder="Select tournament" /></SelectTrigger>
                <SelectContent>
                  {events.map((e) => <SelectItem key={e.id} value={e.name}>{e.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Sport *</Label>
              <Select
                value={form.sport}
                onValueChange={(v) => setForm({ ...form, sport: v })}
                disabled={!form.event_name && selectedEventSports.length === 0}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder={form.event_name ? 'Select sport' : 'Select tournament first'} />
                </SelectTrigger>
                <SelectContent>
                  {selectedEventSports.map((sportName) => (
                    <SelectItem key={sportName} value={sportName}>{sportName}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Competition Level</Label>
              <Select value={form.competition_level || 'College'} onValueChange={(v: any) => setForm({ ...form, competition_level: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {LEVELS.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Award Category *</Label>
              <Select value={form.medal} onValueChange={(v) => setForm({ ...form, medal: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {awardCategories.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Achievement Title</Label>
              <Input value={form.title || ''} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Inter-College Champions" className="mt-1" />
            </div>
            <div>
              <Label>Position / Rank</Label>
              <Input value={form.position || ''} onChange={(e) => setForm({ ...form, position: e.target.value })} placeholder="e.g. 1st Place" className="mt-1" />
            </div>
            <div>
              <Label>Academic Year</Label>
              <Input value={form.academic_year} onChange={(e) => setForm({ ...form, academic_year: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label>Date</Label>
              <Input type="date" value={form.awarded_date} onChange={(e) => setForm({ ...form, awarded_date: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label>Certificate Number</Label>
              <Input value={form.certificate_no || ''} onChange={(e) => setForm({ ...form, certificate_no: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label>Workflow Status</Label>
              <Select value={form.status || 'Verified'} onValueChange={(v: any) => setForm({ ...form, status: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label>Description / Evidence Notes</Label>
              <Textarea value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} className="mt-1" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={busy}>Save Achievement</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Award Categories Config Modal */}
      <Dialog open={catOpen} onOpenChange={setCatOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Configure Award Categories</DialogTitle></DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="flex gap-2">
              <Input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="New award category..." />
              <Button
                size="sm"
                onClick={async () => {
                  const v = newCat.trim();
                  if (!v || awardCategories.includes(v)) return;
                  const next = [...awardCategories, v];
                  setAwardCategories(next);
                  await sportsService.saveAwardCategories(next);
                  setNewCat('');
                }}
              >
                Add
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {awardCategories.map((c) => (
                <Badge key={c} variant="secondary" className="gap-1">
                  {c}
                  <button
                    type="button"
                    onClick={async () => {
                      const next = awardCategories.filter((x) => x !== c);
                      setAwardCategories(next);
                      await sportsService.saveAwardCategories(next);
                    }}
                    className="ml-1 hover:text-destructive"
                  >
                    ×
                  </button>
                </Badge>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Printable Certificate Preview Modal */}
      <Dialog open={!!certModal} onOpenChange={(o) => { if (!o) setCertModal(null); }}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>Achievement Certificate</DialogTitle></DialogHeader>
          {certModal && (
            <div className="border-4 border-[#304B8E] rounded-2xl p-6 text-center space-y-3 bg-slate-50">
              <FileCheck2 className="w-10 h-10 text-[#4688BD] mx-auto" />
              <div className="text-xs uppercase tracking-widest text-muted-foreground">Certificate of Sports Achievement</div>
              <div className="text-2xl font-bold text-[#304B8E]">{certModal.student_name}</div>
              {certModal.student_id && <div className="text-xs font-mono text-muted-foreground">Student ID: {certModal.student_id}</div>}
              <p className="text-sm text-slate-700">
                is hereby awarded <b>{certModal.medal}</b> for <b>{certModal.title || certModal.event_name}</b> in <b>{certModal.sport}</b> ({certModal.competition_level || 'College'} Level).
              </p>
              <div className="flex justify-between text-xs text-muted-foreground pt-4 border-t">
                <span>Certificate No: <b className="font-mono">{certModal.certificate_no || 'VERIFIED'}</b></span>
                <span>Issue Date: <b>{certModal.awarded_date}</b></span>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCertModal(null)}>Close</Button>
            <Button onClick={() => window.print()}><Printer className="w-4 h-4 mr-1.5" /> Print / Save PDF</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
