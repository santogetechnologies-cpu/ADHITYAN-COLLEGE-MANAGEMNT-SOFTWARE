import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Loader2, Award, Calendar, BookOpen, Megaphone, CheckCircle2, XCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { db } from '@/services/supabase/database';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';

const sb: any = supabase;

export function StudentPlacementTab() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [drives, setDrives] = useState<any[]>([]);
  const [apps, setApps] = useState<Record<string, any>>({});
  const [appList, setAppList] = useState<any[]>([]);
  const [profile, setProfile] = useState<any>(null);
  const [interviews, setInterviews] = useState<any[]>([]);
  const [offers, setOffers] = useState<any[]>([]);
  const [trainings, setTrainings] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [driveSemestersMap, setDriveSemestersMap] = useState<Record<string, number[]>>({});
  const [cgpa, setCgpa] = useState('');
  const [skillsInput, setSkillsInput] = useState('');
  const [savingSkills, setSavingSkills] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.id) return;
    try {
      const [d, a, prof, semSet, intSet, offSet, trnSet, annSet] = await Promise.all([
        sb.from('placement_drives').select('*').order('drive_date', { ascending: true }),
        sb.from('placement_applications').select('*').eq('student_id', user.id).order('created_at', { ascending: false }),
        db.getStudentOwnPlacementProfile(user.id),
        db.getPlacementSetting<Record<string, number[]>>('placement_drive_sems', {}),
        db.getPlacementSetting<{ items: any[] }>('placement_interviews', { items: [] }),
        db.getPlacementSetting<{ items: any[] }>('placement_offers', { items: [] }),
        db.getPlacementSetting<{ items: any[] }>('placement_trainings', { items: [] }),
        db.getPlacementSetting<{ items: any[] }>('placement_announcements', { items: [] }),
      ]);
      setDrives(d.data || []);
      setAppList(a.data || []);
      setApps(Object.fromEntries((a.data || []).map((x: any) => [x.drive_id, x])));
      setProfile(prof);
      setDriveSemestersMap(semSet || {});
      if (prof?.cgpa !== null && prof?.cgpa !== undefined) setCgpa(String(prof.cgpa));
      if (prof?.skills) setSkillsInput(prof.skills.join(', '));
      const appliedDriveIds = new Set((a.data || []).map((x: any) => x.drive_id));
      setInterviews((intSet?.items || []).filter((iv: any) => appliedDriveIds.has(iv.drive_id)));
      setOffers((offSet?.items || []).filter((o: any) => o.student_id === user.id));
      setTrainings(trnSet?.items || []);
      setAnnouncements(annSet?.items || []);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  useRealtimeSubscription({ table: 'placement_drives', onChange: load, onReconnect: load });
  useRealtimeSubscription({ table: 'placement_applications', onChange: load, onReconnect: load });
  useRealtimeSubscription({ table: 'app_settings', onChange: load, onReconnect: load });

  const checkEligibility = (d: any): { eligible: boolean; reason?: string } => {
    if (!profile) return { eligible: true };
    const depts: string[] = Array.isArray(d.eligible_departments) ? d.eligible_departments : [];
    if (depts.length > 0 && !depts.some(x => x.trim().toLowerCase() === (profile.department || '').trim().toLowerCase())) {
      return { eligible: false, reason: `Department (${profile.department || 'N/A'}) not in eligible list` };
    }
    const sems: number[] = driveSemestersMap[d.id] || [];
    if (sems.length > 0 && !sems.includes(Number(profile.semester || 1))) {
      return { eligible: false, reason: `Semester ${profile.semester || 1} not in eligible semesters (${sems.join(', ')})` };
    }
    const effectiveCgpa = profile.cgpa !== null ? Number(profile.cgpa) : (cgpa !== '' ? Number(cgpa) : null);
    if (d.min_cgpa != null && effectiveCgpa !== null && effectiveCgpa < Number(d.min_cgpa)) {
      return { eligible: false, reason: `Requires min CGPA ${d.min_cgpa}` };
    }
    if (d.max_backlogs != null && Number(profile.arrears || 0) > Number(d.max_backlogs)) {
      return { eligible: false, reason: `Max ${d.max_backlogs} arrear(s) allowed` };
    }
    return { eligible: true };
  };

  const handleSaveSkills = async () => {
    if (!user?.id) return;
    setSavingSkills(true);
    const skills = skillsInput.split(',').map(s => s.trim()).filter(Boolean);
    const { data: cur } = await sb.from('profiles').select('preferences').eq('id', user.id).maybeSingle();
    const prefs = { ...(cur?.preferences || {}), skills };
    const { error } = await sb.from('profiles').update({ preferences: prefs }).eq('id', user.id);
    setSavingSkills(false);
    if (error) toast({ title: 'Could not save skills', description: error.message, variant: 'destructive' });
    else { toast({ title: 'Skills updated' }); await load(); }
  };

  const apply = async (driveId: string) => {
    const n = Number(cgpa);
    if (!(n >= 0 && n <= 10) || cgpa.trim() === '') {
      return toast({ title: 'Enter your current CGPA (0–10) first', variant: 'destructive' });
    }
    setBusy(driveId);
    const { data, error } = await sb.rpc('placement_apply', { p_drive: driveId, p_cgpa: Number(n.toFixed(2)) });
    setBusy(null);
    if (error || !data?.success) return toast({ title: 'Not applied', description: error?.message || data?.error, variant: 'destructive' });
    toast({ title: 'Application submitted' });
    await load();
  };

  const withdraw = async (appId: string) => {
    const { error } = await sb.from('placement_applications').update({ status: 'Withdrawn' }).eq('id', appId);
    if (error) toast({ title: 'Not withdrawn', description: error.message, variant: 'destructive' });
    else { toast({ title: 'Application withdrawn' }); await load(); }
  };

  if (loading) return <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold">Placements &amp; Career Cell</h2>
        <p className="text-sm text-muted-foreground">Drives, eligibility status, applications, interviews, offers, and skill training.</p>
      </div>

      {/* Student Academic & Skills Card */}
      <Card>
        <CardContent className="p-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs items-center">
          <div>
            <p className="font-bold text-sm">{profile?.name || user?.name} ({profile?.student_code || '—'})</p>
            <p className="text-muted-foreground">{profile?.department || '—'} • {profile?.course || '—'} (Sem {profile?.semester || 1})</p>
            <p className="text-muted-foreground">Arrears: <span className="font-semibold">{profile?.arrears ?? 0}</span></p>
          </div>
          <div className="flex items-center gap-2">
            <label className="font-semibold whitespace-nowrap">CGPA:</label>
            <Input className="w-24 h-8 text-xs" type="number" min="0" max="10" step="0.01" value={cgpa} disabled={profile?.cgpa !== null} onChange={(e) => setCgpa(e.target.value)} />
            {profile?.cgpa !== null && <Badge variant="outline" className="text-[10px]">Verified</Badge>}
          </div>
          <div className="flex items-center gap-2">
            <Input className="h-8 text-xs" placeholder="Skills (e.g. Phlebotomy, MS Excel)" value={skillsInput} onChange={e => setSkillsInput(e.target.value)} />
            <Button size="sm" variant="outline" disabled={savingSkills} onClick={handleSaveSkills} className="h-8 text-xs">Save Skills</Button>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="drives" className="w-full">
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="drives" className="text-xs">Available Drives ({drives.length})</TabsTrigger>
          <TabsTrigger value="applications" className="text-xs">My Applications ({appList.length})</TabsTrigger>
          <TabsTrigger value="interviews" className="text-xs">Interviews ({interviews.length})</TabsTrigger>
          <TabsTrigger value="offers" className="text-xs">Results &amp; Offers ({offers.length})</TabsTrigger>
          <TabsTrigger value="training" className="text-xs">Training &amp; Notices</TabsTrigger>
        </TabsList>

        <TabsContent value="drives" className="mt-4 space-y-3">
          {drives.length === 0 ? <p className="text-sm text-muted-foreground text-center py-8">No drives announced yet.</p> : drives.map((d) => {
            const app = apps[d.id];
            const open = d.status === 'Open' && d.application_deadline >= today;
            const elig = checkEligibility(d);
            return (
              <Card key={d.id}>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">{d.company_name} — {d.job_title}</CardTitle>
                      <CardDescription>₹{d.package_lpa} LPA • Drive {d.drive_date} • Apply by {d.application_deadline}{d.job_location ? ` • ${d.job_location}` : ''}</CardDescription>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={elig.eligible ? 'outline' : 'destructive'} className="text-[10px]">
                        {elig.eligible ? <><CheckCircle2 className="w-3 h-3 mr-1" /> Eligible</> : <><XCircle className="w-3 h-3 mr-1" /> Not Eligible</>}
                      </Badge>
                      <Badge variant={open ? 'default' : 'secondary'}>{open ? 'Open' : d.status}</Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="text-sm space-y-2">
                  <div className="text-xs text-muted-foreground">
                    Criteria: {d.eligible_departments?.length ? d.eligible_departments.join(', ') : 'All departments'} • Min CGPA {d.min_cgpa ?? '—'} • Max Arrears {d.max_backlogs ?? 0}
                  </div>
                  {!elig.eligible && <p className="text-xs text-rose-600">{elig.reason}</p>}
                  {app ? (
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">Status: {app.status} ({app.current_round || app.status})</Badge>
                      {app.status === 'Applied' && <Button size="sm" variant="outline" onClick={() => withdraw(app.id)}>Withdraw</Button>}
                    </div>
                  ) : (
                    <Button size="sm" disabled={!open || !elig.eligible || busy === d.id} onClick={() => apply(d.id)}>
                      {busy === d.id ? 'Applying…' : 'Apply Now'}
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </TabsContent>

        <TabsContent value="applications" className="mt-4 space-y-3">
          {appList.length === 0 ? <p className="text-sm text-muted-foreground text-center py-8">You have not applied to any placement drives yet.</p> : appList.map(a => {
            const d = drives.find(x => x.id === a.drive_id);
            return (
              <Card key={a.id}>
                <CardContent className="p-4 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-semibold">{d?.company_name || 'Drive'} — {d?.job_title || ''}</p>
                    <p className="text-xs text-muted-foreground">Round: {a.current_round || a.status} • Submitted CGPA: {a.cgpa}</p>
                  </div>
                  <Badge variant={a.status === 'Selected' ? 'default' : a.status === 'Rejected' ? 'destructive' : 'outline'}>{a.status}</Badge>
                </CardContent>
              </Card>
            );
          })}
        </TabsContent>

        <TabsContent value="interviews" className="mt-4 space-y-3">
          {interviews.length === 0 ? <p className="text-sm text-muted-foreground text-center py-8">No interviews scheduled for your applied drives yet.</p> : interviews.map(iv => (
            <Card key={iv.id}>
              <CardContent className="p-4 text-sm space-y-1">
                <div className="flex justify-between items-center">
                  <span className="font-bold flex items-center gap-1.5"><Calendar className="w-4 h-4 text-primary" /> {iv.company_name} — {iv.round}</span>
                  <Badge variant="outline">{iv.date} {iv.time}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">Venue: {iv.venue || 'Campus'}</p>
                {iv.instructions && <p className="text-xs">{iv.instructions}</p>}
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="offers" className="mt-4 space-y-3">
          {offers.length === 0 ? <p className="text-sm text-muted-foreground text-center py-8">No placement offers recorded for your account yet.</p> : offers.map(o => (
            <Card key={o.id}>
              <CardContent className="p-4 flex items-center justify-between text-sm">
                <div>
                  <p className="font-bold flex items-center gap-1.5"><Award className="w-4 h-4 text-emerald-600" /> {o.company_name} — {o.role}</p>
                  <p className="text-xs text-muted-foreground">Joining Date: {o.joining_date || 'TBD'} {o.notes ? `• ${o.notes}` : ''}</p>
                </div>
                <Badge className="bg-emerald-100 text-emerald-800">₹ {o.package_lpa} LPA</Badge>
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="training" className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><BookOpen className="w-4 h-4 text-primary" /> Training &amp; Skill Development</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-xs">
              {trainings.length === 0 ? <p className="text-muted-foreground">No training sessions scheduled.</p> : trainings.map(t => (
                <div key={t.id} className="border rounded-lg p-2.5">
                  <div className="flex justify-between"><span className="font-semibold">{t.title}</span><Badge variant="outline">{t.category}</Badge></div>
                  <div className="text-muted-foreground">{t.date} {t.time} • {t.venue} • {t.trainer}</div>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Megaphone className="w-4 h-4 text-primary" /> Placement Announcements</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-xs">
              {announcements.length === 0 ? <p className="text-muted-foreground">No placement announcements.</p> : announcements.map(a => (
                <div key={a.id} className="border rounded-lg p-2.5">
                  <div className="font-semibold">{a.title}</div>
                  <div className="text-muted-foreground">{a.message}</div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
