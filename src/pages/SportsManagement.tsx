import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { Navigation } from '@/components/Navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Download, Loader2, Pencil, Plus, Trash2, Trophy, Users, AlertTriangle, X } from 'lucide-react';
import { formatSportsList, parseSportsList, sportsService, type SportsAchievement, type SportsCategory, type SportsEvent, type SportsFixture, type SportsRegistration, type SportsTeam } from '@/services/sportsService';
import { SportsCategoriesPanel, SportsFixturesPanel, SportsStandingsAndAchievementsPanel } from '@/components/sports/SportsTournamentPanels';
import { SportsAchievementsModule } from '@/components/sports/SportsAchievementsModule';
import { exportToCSV } from '@/lib/exportUtils';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import { askConfirm, askText } from '@/lib/dialogs';

const STATUSES = ['Upcoming', 'Registrations Open', 'Ongoing', 'Completed'];
const nonNeg = (v: string) => v === '' ? 0 : Math.max(0, Math.floor(Number(v)));

export default function SportsManagement() {
  const { toast } = useToast();
  const { user } = useAuth();
  const canEdit = ['admin', 'principal', 'teacher'].includes(user?.role ?? '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<SportsEvent[]>([]);
  const [teams, setTeams] = useState<SportsTeam[]>([]);
  const [registrations, setRegistrations] = useState<SportsRegistration[]>([]);
  const [categories, setCategories] = useState<SportsCategory[]>([]);
  const [fixtures, setFixtures] = useState<SportsFixture[]>([]);
  const [achievements, setAchievements] = useState<SportsAchievement[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [eRes, tRes, rRes, catRes, fixRes, achRes] = await Promise.allSettled([
        sportsService.events(),
        sportsService.teams(),
        sportsService.listRegistrations(),
        sportsService.listCategories(),
        sportsService.listFixtures(),
        sportsService.listAchievements(),
      ]);
      if (eRes.status === 'fulfilled') setEvents(eRes.value);
      if (tRes.status === 'fulfilled') setTeams(tRes.value);
      setRegistrations(rRes.status === 'fulfilled' ? (rRes.value || []) : []);
      setCategories(catRes.status === 'fulfilled' ? (catRes.value || []) : []);
      setFixtures(fixRes.status === 'fulfilled' ? (fixRes.value || []) : []);
      setAchievements(achRes.status === 'fulfilled' ? (achRes.value || []) : []);

      const coreError =
        eRes.status === 'rejected'
          ? eRes.reason
          : tRes.status === 'rejected'
            ? tRes.reason
            : null;
      setError(coreError ? (coreError?.message || 'Failed to load sports data') : null);
    }
    catch (e: any) { setError(e.message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useRealtimeSubscription({ table: 'sports_events', onChange: load, onReconnect: load });
  useRealtimeSubscription({ table: 'sports_teams', onChange: load, onReconnect: load });
  useRealtimeSubscription({ table: 'app_settings', onChange: load, onReconnect: load });

  const run = async (fn: () => Promise<void>, ok: string, after?: () => void) => {
    setBusy(true);
    try { await fn(); toast({ title: ok }); after?.(); await load(); }
    catch (e: any) { toast({ title: 'Not saved', description: e.message, variant: 'destructive' }); }
    finally { setBusy(false); }
  };

  const blankEv = { id: '', name: '', sport: '', date: '', status: 'Upcoming', participants: '', teams: '' };
  const [evOpen, setEvOpen] = useState(false); const [ev, setEv] = useState(blankEv);
  const [evSports, setEvSports] = useState<string[]>([]);
  const [sportInput, setSportInput] = useState('');
  const openAddEvent = () => {
    setEv(blankEv);
    setEvSports([]);
    setSportInput('');
    setEvOpen(true);
  };
  const openEditEvent = (item: SportsEvent) => {
    setEv({
      id: item.id,
      name: item.name,
      sport: item.sport,
      date: item.date,
      status: item.status,
      participants: String(item.participants),
      teams: String(item.teams),
    });
    setEvSports(parseSportsList(item.sport));
    setSportInput('');
    setEvOpen(true);
  };
  const addSportsFromInput = () => {
    const parsed = parseSportsList(sportInput);
    if (!parsed.length) return;
    setEvSports((prev) => parseSportsList([...prev, ...parsed].join(',')));
    setSportInput('');
  };
  const toggleCategorySport = (name: string) => {
    setEvSports((prev) => {
      const exists = prev.some((s) => s.toLowerCase() === name.toLowerCase());
      return exists ? prev.filter((s) => s.toLowerCase() !== name.toLowerCase()) : [...prev, name];
    });
  };
  const removeEventSport = (name: string) => {
    setEvSports((prev) => prev.filter((s) => s.toLowerCase() !== name.toLowerCase()));
  };
  const saveEv = () => {
    const combinedSports = formatSportsList([...evSports, ...parseSportsList(sportInput)]);
    if (!ev.name.trim() || !combinedSports || !ev.date) return toast({ title: 'Event name, at least one sport type and date are required', variant: 'destructive' });
    void run(() => sportsService.saveEvent({ id: ev.id || undefined, name: ev.name.trim(), sport: combinedSports, date: ev.date, status: ev.status, participants: nonNeg(ev.participants), teams: nonNeg(ev.teams) } as any), ev.id ? 'Event updated' : 'Event added', () => {
      setEvOpen(false);
      setEvSports([]);
      setSportInput('');
    });
  };

  const blankTm = { id: '', sport: '', category: '', captain: '', coach: '', members: '', achievements: '' };
  const [tmOpen, setTmOpen] = useState(false); const [tm, setTm] = useState(blankTm);
  const saveTm = () => {
    if (!tm.sport.trim() || !tm.category.trim() || !tm.captain.trim() || !tm.coach.trim()) return toast({ title: 'Sport, category, captain and coach are required', variant: 'destructive' });
    void run(() => sportsService.saveTeam({ id: tm.id || undefined, sport: tm.sport.trim(), category: tm.category.trim(), captain: tm.captain.trim(), coach: tm.coach.trim(), members_count: nonNeg(tm.members), achievements: tm.achievements.split(',').map((a) => a.trim()).filter(Boolean) } as any), tm.id ? 'Team updated' : 'Team created', () => setTmOpen(false));
  };

  const bySport = useMemo(() => {
    const m = new Map<string, { events: number; teams: number; members: number }>();
    events.forEach((e) => {
      const sports = parseSportsList(e.sport);
      const list = sports.length > 0 ? sports : [e.sport];
      list.forEach((sportName) => {
        const r = m.get(sportName) ?? { events: 0, teams: 0, members: 0 };
        r.events++;
        m.set(sportName, r);
      });
    });
    teams.forEach((t) => { const r = m.get(t.sport) ?? { events: 0, teams: 0, members: 0 }; r.teams++; r.members += t.members_count; m.set(t.sport, r); });
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [events, teams]);

  if (loading) return <Navigation className="min-h-screen bg-background"><div className="flex justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div></Navigation>;

  return (
    <Navigation className="min-h-screen bg-background">
      <main className="container mx-auto px-4 py-6 space-y-6">
        <div><h1 className="text-3xl font-bold">Sports &amp; activities</h1><p className="text-muted-foreground">Events, teams and participation.</p></div>
        {error && <p className="text-sm text-destructive flex items-center gap-1"><AlertTriangle className="h-4 w-4" />{error}</p>}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[['Events', events.length], ['Upcoming / open', events.filter((e) => ['Upcoming', 'Registrations Open', 'Ongoing'].includes(e.status)).length], ['Teams', teams.length], ['Team members', teams.reduce((s, t) => s + t.members_count, 0)]].map(([t, n]) => (
            <Card key={t as string}><CardHeader className="pb-2"><CardTitle className="text-sm font-medium">{t}</CardTitle></CardHeader><CardContent><div className="text-2xl font-bold">{n}</div></CardContent></Card>))}
        </div>

        <Tabs defaultValue="events" className="space-y-4">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="events">Events</TabsTrigger>
            <TabsTrigger value="categories">Sports Categories ({categories.length})</TabsTrigger>
            <TabsTrigger value="teams">Teams</TabsTrigger>
            <TabsTrigger value="fixtures">Fixtures &amp; Scores ({fixtures.length})</TabsTrigger>
            <TabsTrigger value="achievements">Achievements ({achievements.length})</TabsTrigger>
            <TabsTrigger value="standings">Standings &amp; History</TabsTrigger>
            <TabsTrigger value="registrations">Registrations ({registrations.length})</TabsTrigger>
            <TabsTrigger value="summary">By sport</TabsTrigger>
          </TabsList>

          <TabsContent value="events"><Card><CardHeader><div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3"><div><CardTitle>Events</CardTitle><CardDescription>Tournaments, meets and practice matches.</CardDescription></div>
            <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!events.length} onClick={() => exportToCSV('sports-events', ['Event', 'Sport', 'Date', 'Status', 'Participants', 'Teams'], events.map((e) => [e.name, e.sport, e.date, e.status, e.participants, e.teams]))}><Download className="w-4 h-4 mr-1" />Export</Button>
              {canEdit && <Button onClick={openAddEvent}><Plus className="w-4 h-4 mr-1" />Add event</Button>}</div></div></CardHeader>
            <CardContent><Table><TableHeader><TableRow><TableHead>Event</TableHead><TableHead>Sport</TableHead><TableHead>Date</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Participants</TableHead><TableHead className="text-right">Teams</TableHead><TableHead /></TableRow></TableHeader><TableBody>
              {events.length === 0 ? <TableRow><TableCell colSpan={7} className="text-center py-10 text-sm text-muted-foreground"><Trophy className="w-8 h-8 mx-auto mb-2 text-muted-foreground/40" />No sports events yet.</TableCell></TableRow> : events.map((e) => {
                const eventSports = parseSportsList(e.sport);
                return (
                <TableRow key={e.id}><TableCell className="font-medium">{e.name}</TableCell><TableCell>
                  <div className="flex flex-wrap gap-1">
                    {eventSports.length > 0 ? eventSports.map((sportName) => (
                      <Badge key={sportName} variant="outline" className="font-normal">{sportName}</Badge>
                    )) : '—'}
                  </div>
                </TableCell><TableCell>{e.date}</TableCell>
                  <TableCell>{canEdit ? <Select value={e.status} onValueChange={(v) => void run(() => sportsService.saveEvent({ ...e, status: v }), 'Status updated')}><SelectTrigger className="h-8 w-44"><SelectValue /></SelectTrigger><SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select> : <Badge variant="secondary">{e.status}</Badge>}</TableCell>
                  <TableCell className="text-right">{e.participants}</TableCell><TableCell className="text-right">{e.teams}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">{canEdit && <>
                    <Button variant="ghost" size="sm" title="Edit" onClick={() => openEditEvent(e)}><Pencil className="w-4 h-4" /></Button>
                    <Button variant="ghost" size="sm" title="Delete" onClick={async () => { if (await askConfirm(`Delete "${e.name}"?`, { title: 'Delete event', confirmLabel: 'Delete', destructive: true })) void run(() => sportsService.deleteEvent(e.id), 'Event deleted'); }}><Trash2 className="w-4 h-4" /></Button></>}</TableCell></TableRow>);
              })}
            </TableBody></Table></CardContent></Card></TabsContent>

          <TabsContent value="teams"><Card><CardHeader><div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3"><div><CardTitle>Teams</CardTitle><CardDescription>Squads, captains and coaches.</CardDescription></div>
            {canEdit && <Button className="w-fit" onClick={() => { setTm(blankTm); setTmOpen(true); }}><Plus className="w-4 h-4 mr-1" />Add team</Button>}</div></CardHeader>
            <CardContent><Table><TableHeader><TableRow><TableHead>Sport</TableHead><TableHead>Category</TableHead><TableHead>Captain</TableHead><TableHead>Coach</TableHead><TableHead className="text-right">Members</TableHead><TableHead>Achievements</TableHead><TableHead /></TableRow></TableHeader><TableBody>
              {teams.length === 0 ? <TableRow><TableCell colSpan={7} className="text-center py-10 text-sm text-muted-foreground"><Users className="w-8 h-8 mx-auto mb-2 text-muted-foreground/40" />No teams yet.</TableCell></TableRow> : teams.map((t) => (
                <TableRow key={t.id}><TableCell className="font-medium">{t.sport}</TableCell><TableCell>{t.category}</TableCell><TableCell>{t.captain}</TableCell><TableCell>{t.coach}</TableCell><TableCell className="text-right">{t.members_count}</TableCell>
                  <TableCell>{t.achievements?.length ? t.achievements.join(', ') : '—'}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">{canEdit && <>
                    <Button variant="ghost" size="sm" title="Edit" onClick={() => { setTm({ id: t.id, sport: t.sport, category: t.category, captain: t.captain, coach: t.coach, members: String(t.members_count), achievements: (t.achievements || []).join(', ') }); setTmOpen(true); }}><Pencil className="w-4 h-4" /></Button>
                    <Button variant="ghost" size="sm" title="Delete" onClick={async () => { if (await askConfirm(`Delete the ${t.sport} ${t.category} team?`, { title: 'Delete team', confirmLabel: 'Delete', destructive: true })) void run(() => sportsService.deleteTeam(t.id), 'Team deleted'); }}><Trash2 className="w-4 h-4" /></Button></>}</TableCell></TableRow>))}
            </TableBody></Table></CardContent></Card></TabsContent>

          <TabsContent value="categories"><SportsCategoriesPanel categories={categories} canEdit={canEdit} onReload={load} /></TabsContent>
          <TabsContent value="fixtures"><SportsFixturesPanel events={events} teams={teams} fixtures={fixtures} canEdit={canEdit} onReload={load} /></TabsContent>
          <TabsContent value="achievements"><SportsAchievementsModule events={events} teams={teams} achievements={achievements} canEdit={canEdit} onReload={load} /></TabsContent>
          <TabsContent value="standings"><SportsStandingsAndAchievementsPanel events={events} fixtures={fixtures} achievements={achievements} canEdit={canEdit} onReload={load} /></TabsContent>

          <TabsContent value="registrations"><Card><CardHeader><CardTitle>Student Registrations</CardTitle><CardDescription>Event registrations and team membership requests submitted by students.</CardDescription></CardHeader><CardContent>
            <Table><TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Type</TableHead><TableHead>Event / Team</TableHead><TableHead>Sport</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Action</TableHead></TableRow></TableHeader><TableBody>
              {registrations.length === 0 ? <TableRow><TableCell colSpan={6} className="text-center py-8 text-sm text-muted-foreground">No student registrations yet.</TableCell></TableRow> : registrations.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.student_name} <span className="text-xs text-muted-foreground font-mono">({r.student_code})</span></TableCell>
                  <TableCell className="capitalize">{r.type}</TableCell>
                  <TableCell>{r.target_name}</TableCell>
                  <TableCell>{r.sport}</TableCell>
                  <TableCell><Badge variant={r.status === 'Approved' ? 'default' : r.status === 'Rejected' ? 'destructive' : 'secondary'}>{r.status}</Badge></TableCell>
                  <TableCell className="text-right space-x-1">
                    {canEdit && r.status === 'Pending' && (
                      <>
                        <Button size="sm" className="h-7 text-xs" onClick={() => void run(() => sportsService.updateRegistrationStatus(r.id, 'Approved'), 'Registration approved')}>Approve</Button>
                        <Button size="sm" variant="outline" className="h-7 text-xs text-destructive" onClick={() => void run(() => sportsService.updateRegistrationStatus(r.id, 'Rejected'), 'Registration rejected')}>Reject</Button>
                      </>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody></Table></CardContent></Card></TabsContent>

          <TabsContent value="summary"><Card><CardHeader><CardTitle>Participation by sport</CardTitle></CardHeader><CardContent>
            <Table><TableHeader><TableRow><TableHead>Sport</TableHead><TableHead className="text-right">Events</TableHead><TableHead className="text-right">Teams</TableHead><TableHead className="text-right">Players</TableHead></TableRow></TableHeader><TableBody>
              {bySport.length === 0 ? <TableRow><TableCell colSpan={4} className="text-center py-8 text-sm text-muted-foreground">Nothing recorded yet.</TableCell></TableRow> : bySport.map(([s, r]) => <TableRow key={s}><TableCell className="font-medium">{s}</TableCell><TableCell className="text-right">{r.events}</TableCell><TableCell className="text-right">{r.teams}</TableCell><TableCell className="text-right">{r.members}</TableCell></TableRow>)}
            </TableBody></Table></CardContent></Card></TabsContent>
        </Tabs>
      </main>

      <Dialog open={evOpen} onOpenChange={setEvOpen}><DialogContent><DialogHeader><DialogTitle>{ev.id ? 'Edit event' : 'Add event'}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2 space-y-1"><Label>Event Name</Label><Input value={ev.name} onChange={(e) => setEv({ ...ev, name: e.target.value })} /></div>
          <div className="sm:col-span-2 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label>Sport Type(s)</Label>
              <span className="text-xs text-muted-foreground">Add one or more sports</span>
            </div>
            <div className="flex gap-2">
              <Input
                value={sportInput}
                onChange={(e) => setSportInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    addSportsFromInput();
                  }
                }}
                placeholder="e.g. Cricket, Football (press Enter or Add)"
              />
              <Button type="button" variant="outline" onClick={addSportsFromInput} disabled={!sportInput.trim()}>
                <Plus className="w-4 h-4 mr-1" /> Add
              </Button>
            </div>
            {evSports.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {evSports.map((sportName) => (
                  <Badge key={sportName} variant="secondary" className="gap-1 pr-1">
                    <span>{sportName}</span>
                    <button
                      type="button"
                      onClick={() => removeEventSport(sportName)}
                      aria-label={`Remove ${sportName}`}
                      className="rounded-full p-0.5 hover:bg-muted-foreground/20"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
            {categories.filter((c) => c.active).length > 0 && (
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Quick select from sports categories:</p>
                <div className="flex flex-wrap gap-1.5">
                  {categories.filter((c) => c.active).map((c) => {
                    const selected = evSports.some((s) => s.toLowerCase() === c.name.toLowerCase());
                    return (
                      <Button
                        key={c.id}
                        type="button"
                        size="sm"
                        variant={selected ? 'default' : 'outline'}
                        className="h-7 text-xs px-2.5"
                        onClick={() => toggleCategorySport(c.name)}
                      >
                        {c.name}
                      </Button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <div className="space-y-1"><Label>Date</Label><Input type="date" value={ev.date} onChange={(e) => setEv({ ...ev, date: e.target.value })} /></div>
          <div className="space-y-1"><Label>Status</Label><Select value={ev.status} onValueChange={(v) => setEv({ ...ev, status: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1"><Label>Participants</Label><Input type="number" min="0" value={ev.participants} onChange={(e) => setEv({ ...ev, participants: e.target.value })} /></div>
          <div className="space-y-1"><Label>Teams</Label><Input type="number" min="0" value={ev.teams} onChange={(e) => setEv({ ...ev, teams: e.target.value })} /></div>
        </div><DialogFooter><Button variant="outline" onClick={() => setEvOpen(false)}>Cancel</Button><Button onClick={saveEv} disabled={busy}>Save</Button></DialogFooter></DialogContent></Dialog>

      <Dialog open={tmOpen} onOpenChange={setTmOpen}><DialogContent><DialogHeader><DialogTitle>{tm.id ? 'Edit team' : 'Add team'}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1"><Label>Sport</Label><Input value={tm.sport} onChange={(e) => setTm({ ...tm, sport: e.target.value })} /></div>
          <div className="space-y-1"><Label>Category</Label><Input value={tm.category} onChange={(e) => setTm({ ...tm, category: e.target.value })} placeholder="Men / Women / Mixed" /></div>
          <div className="space-y-1"><Label>Captain</Label><Input value={tm.captain} onChange={(e) => setTm({ ...tm, captain: e.target.value })} /></div>
          <div className="space-y-1"><Label>Coach</Label><Input value={tm.coach} onChange={(e) => setTm({ ...tm, coach: e.target.value })} /></div>
          <div className="space-y-1"><Label>Members</Label><Input type="number" min="0" value={tm.members} onChange={(e) => setTm({ ...tm, members: e.target.value })} /></div>
          <div className="space-y-1"><Label>Achievements (comma separated)</Label><Input value={tm.achievements} onChange={(e) => setTm({ ...tm, achievements: e.target.value })} /></div>
        </div><DialogFooter><Button variant="outline" onClick={() => setTmOpen(false)}>Cancel</Button><Button onClick={saveTm} disabled={busy}>Save</Button></DialogFooter></DialogContent></Dialog>
    </Navigation>
  );
}
