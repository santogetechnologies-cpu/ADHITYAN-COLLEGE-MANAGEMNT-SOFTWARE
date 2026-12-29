import { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Award, Download, Medal, Plus, SwitchCamera, Trash2, Trophy } from 'lucide-react';
import {
  computeStandings,
  parseSportsList,
  sportsService,
  type SportsAchievement,
  type SportsCategory,
  type SportsEvent,
  type SportsFixture,
  type SportsTeam,
} from '@/services/sportsService';
import { exportToCSV } from '@/lib/exportUtils';
import { useToast } from '@/hooks/use-toast';

export function SportsCategoriesPanel({
  categories,
  canEdit,
  onReload,
}: {
  categories: SportsCategory[];
  canEdit: boolean;
  onReload: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Omit<SportsCategory, 'id' | 'minPlayers' | 'maxPlayers'> & { minPlayers: string; maxPlayers: string }>({
    name: '',
    competitionType: 'Team',
    venueType: 'Outdoor',
    format: 'Knockout',
    minPlayers: '',
    maxPlayers: '',
    rules: '',
    active: true,
  });

  const saveCategory = async () => {
    if (!form.name.trim()) return toast({ title: 'Sport name is required', variant: 'destructive' });
    if (categories.some((c) => c.name.toLowerCase() === form.name.trim().toLowerCase())) {
      return toast({ title: 'Duplicate sport category', variant: 'destructive' });
    }
    const minP = Number(form.minPlayers);
    const maxP = Number(form.maxPlayers);
    if (!form.minPlayers.trim() || !Number.isFinite(minP) || minP < 1) {
      return toast({ title: 'Enter a valid minimum number of players (1 or more)', variant: 'destructive' });
    }
    if (!form.maxPlayers.trim() || !Number.isFinite(maxP) || maxP < minP) {
      return toast({ title: 'Max players must be greater than or equal to min players', variant: 'destructive' });
    }
    setBusy(true);
    try {
      const next: SportsCategory[] = [
        ...categories,
        { ...form, id: `${Date.now()}`, name: form.name.trim(), minPlayers: minP, maxPlayers: maxP },
      ];
      await sportsService.saveCategories(next);
      toast({ title: 'Sport category added' });
      setOpen(false);
      setForm({ name: '', competitionType: 'Team', venueType: 'Outdoor', format: 'Knockout', minPlayers: '', maxPlayers: '', rules: '', active: true });
      await onReload();
    } catch (e: any) {
      toast({ title: 'Save failed', description: e?.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (id: string) => {
    const next = categories.map((c) => (c.id === id ? { ...c, active: !c.active } : c));
    await sportsService.saveCategories(next);
    await onReload();
  };

  const removeCategory = async (id: string) => {
    await sportsService.saveCategories(categories.filter((c) => c.id !== id));
    toast({ title: 'Sport category removed' });
    await onReload();
  };

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle>Dynamic Sports Categories</CardTitle>
          <CardDescription>Configure sports, competition formats, player limits, and rules.</CardDescription>
        </div>
        {canEdit && (
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="w-4 h-4 mr-1" /> Add Sport
          </Button>
        )}
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Sport</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Venue</TableHead>
              <TableHead>Format</TableHead>
              <TableHead>Players</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {categories.length === 0 ? (
              <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">No sports categories configured yet.</TableCell></TableRow>
            ) : (
              categories.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-semibold">{c.name}</TableCell>
                  <TableCell>{c.competitionType}</TableCell>
                  <TableCell>{c.venueType}</TableCell>
                  <TableCell>{c.format}</TableCell>
                  <TableCell>{c.minPlayers}–{c.maxPlayers}</TableCell>
                  <TableCell>
                    <Badge variant={c.active ? 'default' : 'secondary'}>{c.active ? 'Active' : 'Inactive'}</Badge>
                  </TableCell>
                  <TableCell className="text-right space-x-1">
                    {canEdit && (
                      <>
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => void toggleActive(c.id)}>
                          <SwitchCamera className="w-3 h-3 mr-1" /> {c.active ? 'Deactivate' : 'Activate'}
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => void removeCategory(c.id)}>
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
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Sport Category</DialogTitle></DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="sm:col-span-2">
              <Label>Sport Name *</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Cricket, Badminton, Athletics" className="mt-1" />
            </div>
            <div>
              <Label>Competition Type</Label>
              <Select value={form.competitionType} onValueChange={(v: any) => setForm({ ...form, competitionType: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Team">Team</SelectItem>
                  <SelectItem value="Individual">Individual</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Venue Type</Label>
              <Select value={form.venueType} onValueChange={(v: any) => setForm({ ...form, venueType: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Outdoor">Outdoor</SelectItem>
                  <SelectItem value="Indoor">Indoor</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Default Format</Label>
              <Select value={form.format} onValueChange={(v: any) => setForm({ ...form, format: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Knockout">Knockout</SelectItem>
                  <SelectItem value="League">League</SelectItem>
                  <SelectItem value="Round Robin">Round Robin</SelectItem>
                  <SelectItem value="Group Stage">Group Stage</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>Min Players</Label>
                <Input
                  type="number"
                  min="1"
                  placeholder="Enter min"
                  value={form.minPlayers}
                  onChange={(e) => setForm({ ...form, minPlayers: e.target.value })}
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Max Players</Label>
                <Input
                  type="number"
                  min="1"
                  placeholder="Enter max"
                  value={form.maxPlayers}
                  onChange={(e) => setForm({ ...form, maxPlayers: e.target.value })}
                  className="mt-1"
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <Label>Rules &amp; Scoring Notes</Label>
              <Input value={form.rules} onChange={(e) => setForm({ ...form, rules: e.target.value })} placeholder="e.g. Best of 3 sets / 20 overs" className="mt-1" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={saveCategory} disabled={busy}>Save Sport</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

export function SportsFixturesPanel({
  events,
  teams,
  fixtures,
  canEdit,
  onReload,
}: {
  events: SportsEvent[];
  teams: SportsTeam[];
  fixtures: SportsFixture[];
  canEdit: boolean;
  onReload: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [scoreTarget, setScoreTarget] = useState<SportsFixture | null>(null);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    event_id: '',
    sport: '',
    round: 'Quarter Final',
    group_name: 'Group A',
    match_date: new Date().toISOString().slice(0, 10),
    start_time: '10:00',
    venue: 'Main Ground',
    team_a: '',
    team_b: '',
    academic_year: `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`,
  });

  const selectedEventSports = useMemo(() => {
    const ev = events.find((e) => e.id === form.event_id);
    return ev ? parseSportsList(ev.sport) : [];
  }, [events, form.event_id]);

  const scheduleFixture = async () => {
    const ev = events.find((e) => e.id === form.event_id);
    if (!ev || !form.sport.trim() || !form.team_a.trim() || !form.team_b.trim()) {
      return toast({ title: 'Tournament, sport and both teams/players are required', variant: 'destructive' });
    }
    if (form.team_a.trim().toLowerCase() === form.team_b.trim().toLowerCase()) {
      return toast({ title: 'Team A and Team B must be different', variant: 'destructive' });
    }
    const conflict = fixtures.find(
      (f) => f.status !== 'Cancelled' && f.match_date === form.match_date && f.start_time === form.start_time && f.venue.toLowerCase() === form.venue.trim().toLowerCase()
    );
    if (conflict) {
      return toast({ title: 'Schedule Conflict', description: `${conflict.venue} is already booked at ${conflict.start_time} on ${conflict.match_date}.`, variant: 'destructive' });
    }
    setBusy(true);
    try {
      const next: SportsFixture[] = [
        {
          id: `${Date.now()}`,
          event_id: ev.id,
          event_name: ev.name,
          sport: form.sport.trim(),
          academic_year: form.academic_year,
          round: form.round,
          group_name: form.group_name,
          match_date: form.match_date,
          start_time: form.start_time,
          venue: form.venue.trim(),
          team_a: form.team_a.trim(),
          team_b: form.team_b.trim(),
          score_a: 0,
          score_b: 0,
          score_details: '',
          status: 'Scheduled',
          winner: '',
          loser: '',
          is_draw: false,
          qualified_team: '',
          eliminated_team: '',
          result_summary: '',
        },
        ...fixtures,
      ];
      await sportsService.saveFixtures(next);
      toast({ title: 'Fixture scheduled' });
      setOpen(false);
      await onReload();
    } catch (e: any) {
      toast({ title: 'Save failed', description: e?.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const saveScore = async () => {
    if (!scoreTarget) return;
    setBusy(true);
    try {
      const isCompleted = scoreTarget.status === 'Completed';
      const isDraw = isCompleted && scoreTarget.score_a === scoreTarget.score_b;
      const winner = isCompleted && !isDraw ? (scoreTarget.score_a > scoreTarget.score_b ? scoreTarget.team_a : scoreTarget.team_b) : '';
      const loser = isCompleted && !isDraw ? (scoreTarget.score_a > scoreTarget.score_b ? scoreTarget.team_b : scoreTarget.team_a) : '';
      const updated: SportsFixture = {
        ...scoreTarget,
        is_draw: isDraw,
        winner,
        loser,
        qualified_team: scoreTarget.qualified_team || winner,
        eliminated_team: scoreTarget.eliminated_team || loser,
        result_summary: isCompleted
          ? isDraw
            ? `Match Drawn (${scoreTarget.score_a} - ${scoreTarget.score_b})`
            : `${winner} won (${scoreTarget.score_a} - ${scoreTarget.score_b})`
          : scoreTarget.result_summary,
      };
      const next = fixtures.map((f) => (f.id === updated.id ? updated : f));
      await sportsService.saveFixtures(next);
      toast({ title: 'Match score & result saved' });
      setScoreTarget(null);
      await onReload();
    } catch (e: any) {
      toast({ title: 'Update failed', description: e?.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle>Match Fixtures &amp; Live Scores</CardTitle>
          <CardDescription>Schedule matches, record scores, and track winners, qualifiers &amp; eliminations.</CardDescription>
        </div>
        {canEdit && (
          <Button size="sm" onClick={() => setOpen(true)} disabled={events.length === 0}>
            <Plus className="w-4 h-4 mr-1" /> Schedule Match
          </Button>
        )}
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tournament &amp; Round</TableHead>
              <TableHead>Matchup</TableHead>
              <TableHead>Date &amp; Venue</TableHead>
              <TableHead>Score</TableHead>
              <TableHead>Result / Qualification</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {fixtures.length === 0 ? (
              <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">No fixtures scheduled yet.</TableCell></TableRow>
            ) : (
              fixtures.map((f) => (
                <TableRow key={f.id}>
                  <TableCell>
                    <div className="font-semibold">{f.event_name}</div>
                    <div className="text-xs text-muted-foreground">{f.sport} • {f.round} ({f.group_name})</div>
                  </TableCell>
                  <TableCell className="font-medium">{f.team_a} <span className="text-muted-foreground">vs</span> {f.team_b}</TableCell>
                  <TableCell className="text-xs">
                    <div>{f.match_date} • {f.start_time}</div>
                    <div className="text-muted-foreground">{f.venue}</div>
                  </TableCell>
                  <TableCell className="font-mono font-bold">
                    {f.status === 'Scheduled' ? '—' : `${f.score_a} - ${f.score_b}`}
                    {f.score_details && <div className="text-[10px] font-normal text-muted-foreground">{f.score_details}</div>}
                  </TableCell>
                  <TableCell className="text-xs">
                    {f.result_summary || '—'}
                    {f.qualified_team && <div className="text-emerald-700 font-semibold">Qualified: {f.qualified_team}</div>}
                    {f.eliminated_team && <div className="text-rose-600">Eliminated: {f.eliminated_team}</div>}
                  </TableCell>
                  <TableCell><Badge variant={f.status === 'Completed' ? 'default' : f.status === 'Ongoing' ? 'secondary' : 'outline'}>{f.status}</Badge></TableCell>
                  <TableCell className="text-right">
                    {canEdit && (
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setScoreTarget(f)}>
                        Update Score
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>

      {/* Schedule Modal */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Schedule Match Fixture</DialogTitle></DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="sm:col-span-2">
              <Label>Tournament / Event *</Label>
              <Select
                value={form.event_id}
                onValueChange={(v) => {
                  const ev = events.find((e) => e.id === v);
                  const evSports = parseSportsList(ev?.sport || '');
                  setForm({
                    ...form,
                    event_id: v,
                    sport: evSports.length === 1 ? evSports[0] : '',
                  });
                }}
              >
                <SelectTrigger className="mt-1"><SelectValue placeholder="Select tournament" /></SelectTrigger>
                <SelectContent>
                  {events.map((e) => <SelectItem key={e.id} value={e.id}>{e.name} ({e.sport})</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label>Sport *</Label>
              <Select
                value={form.sport}
                onValueChange={(v) => setForm({ ...form, sport: v })}
                disabled={!form.event_id || selectedEventSports.length === 0}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder={form.event_id ? 'Select sport' : 'Select tournament first'} />
                </SelectTrigger>
                <SelectContent>
                  {selectedEventSports.map((sportName) => (
                    <SelectItem key={sportName} value={sportName}>{sportName}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Team / Player A *</Label>
              <Input value={form.team_a} onChange={(e) => setForm({ ...form, team_a: e.target.value })} placeholder={teams[0]?.sport || 'Team A'} className="mt-1" />
            </div>
            <div>
              <Label>Team / Player B *</Label>
              <Input value={form.team_b} onChange={(e) => setForm({ ...form, team_b: e.target.value })} placeholder="Team B" className="mt-1" />
            </div>
            <div>
              <Label>Round</Label>
              <Input value={form.round} onChange={(e) => setForm({ ...form, round: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label>Group</Label>
              <Input value={form.group_name} onChange={(e) => setForm({ ...form, group_name: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label>Date</Label>
              <Input type="date" value={form.match_date} onChange={(e) => setForm({ ...form, match_date: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label>Start Time</Label>
              <Input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} className="mt-1" />
            </div>
            <div className="sm:col-span-2">
              <Label>Venue / Ground</Label>
              <Input value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} className="mt-1" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={scheduleFixture} disabled={busy}>Schedule</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Score Update Modal */}
      <Dialog open={!!scoreTarget} onOpenChange={(o) => { if (!o) setScoreTarget(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Update Score &amp; Result</DialogTitle></DialogHeader>
          {scoreTarget && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <Label>{scoreTarget.team_a} Score</Label>
                <Input type="number" min="0" value={scoreTarget.score_a} onChange={(e) => setScoreTarget({ ...scoreTarget, score_a: Number(e.target.value) || 0 })} className="mt-1" />
              </div>
              <div>
                <Label>{scoreTarget.team_b} Score</Label>
                <Input type="number" min="0" value={scoreTarget.score_b} onChange={(e) => setScoreTarget({ ...scoreTarget, score_b: Number(e.target.value) || 0 })} className="mt-1" />
              </div>
              <div className="sm:col-span-2">
                <Label>Sport-Specific Score Details (Overs / Sets / Goals)</Label>
                <Input value={scoreTarget.score_details} onChange={(e) => setScoreTarget({ ...scoreTarget, score_details: e.target.value })} placeholder="e.g. 145/6 (20 ov) vs 138/8 (20 ov)" className="mt-1" />
              </div>
              <div>
                <Label>Match Status</Label>
                <Select value={scoreTarget.status} onValueChange={(v: any) => setScoreTarget({ ...scoreTarget, status: v })}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Scheduled">Scheduled</SelectItem>
                    <SelectItem value="Ongoing">Ongoing</SelectItem>
                    <SelectItem value="Completed">Completed</SelectItem>
                    <SelectItem value="Cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Qualified Team (Optional)</Label>
                <Input value={scoreTarget.qualified_team} onChange={(e) => setScoreTarget({ ...scoreTarget, qualified_team: e.target.value })} placeholder="Auto-filled on win" className="mt-1" />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setScoreTarget(null)}>Cancel</Button>
            <Button onClick={saveScore} disabled={busy}>Save Result</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

export function SportsStandingsAndAchievementsPanel({
  events,
  fixtures,
  achievements,
  canEdit,
  onReload,
}: {
  events: SportsEvent[];
  fixtures: SportsFixture[];
  achievements: SportsAchievement[];
  canEdit: boolean;
  onReload: () => Promise<void>;
}) {
  const { toast } = useToast();
  const standings = useMemo(() => computeStandings(fixtures), [fixtures]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [yearFilter, setYearFilter] = useState('all');
  const [sportFilter, setSportFilter] = useState('all');

  const [form, setForm] = useState<Omit<SportsAchievement, 'id'>>({
    student_id: '',
    student_name: '',
    team_name: '',
    event_name: '',
    sport: '',
    academic_year: `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`,
    medal: 'Gold',
    awarded_date: new Date().toISOString().slice(0, 10),
    remarks: '',
  });

  const saveAchievement = async () => {
    if (!form.student_name.trim() || !form.event_name.trim() || !form.sport.trim()) {
      return toast({ title: 'Student/Team name, event, and sport are required', variant: 'destructive' });
    }
    setBusy(true);
    try {
      await sportsService.saveAchievements([{ ...form, id: `${Date.now()}` }, ...achievements]);
      toast({ title: 'Achievement recorded' });
      setOpen(false);
      await onReload();
    } catch (e: any) {
      toast({ title: 'Save failed', description: e?.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const filteredAchievements = achievements.filter((a) => {
    if (yearFilter !== 'all' && a.academic_year !== yearFilter) return false;
    if (sportFilter !== 'all' && a.sport !== sportFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2"><Trophy className="w-4 h-4 text-[#4688BD]" /> Points Table &amp; Standings</CardTitle>
            <CardDescription>Calculated automatically from completed match results.</CardDescription>
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={standings.length === 0}
            onClick={() => exportToCSV('sports-standings', ['Event', 'Sport', 'Team', 'Played', 'Won', 'Lost', 'Drawn', 'Points', 'Status'], standings.map((s) => [s.event_name, s.sport, s.team, s.played, s.won, s.lost, s.drawn, s.points, s.status]))}
          >
            <Download className="w-4 h-4 mr-1" /> Export Standings
          </Button>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Team</TableHead>
                <TableHead>Tournament</TableHead>
                <TableHead className="text-right">P</TableHead>
                <TableHead className="text-right">W</TableHead>
                <TableHead className="text-right">L</TableHead>
                <TableHead className="text-right">D</TableHead>
                <TableHead className="text-right">Pts</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {standings.length === 0 ? (
                <TableRow><TableCell colSpan={8} className="text-center py-6 text-muted-foreground">Complete match fixtures to generate standings.</TableCell></TableRow>
              ) : (
                standings.map((s, idx) => (
                  <TableRow key={`${s.event_name}-${s.team}-${idx}`}>
                    <TableCell className="font-semibold">{s.team}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{s.event_name} ({s.sport})</TableCell>
                    <TableCell className="text-right">{s.played}</TableCell>
                    <TableCell className="text-right text-emerald-600 font-semibold">{s.won}</TableCell>
                    <TableCell className="text-right text-rose-600">{s.lost}</TableCell>
                    <TableCell className="text-right">{s.drawn}</TableCell>
                    <TableCell className="text-right font-bold">{s.points}</TableCell>
                    <TableCell>
                      <Badge variant={s.status === 'Qualified' ? 'default' : s.status === 'Eliminated' ? 'destructive' : 'secondary'}>
                        {s.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2"><Medal className="w-4 h-4 text-amber-500" /> Achievements &amp; Sports History</CardTitle>
            <CardDescription>Historical medals, winners, runners-up, and student sports records.</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={yearFilter} onValueChange={setYearFilter}>
              <SelectTrigger className="w-36 h-8 text-xs"><SelectValue placeholder="All Years" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Years</SelectItem>
                {Array.from(new Set(achievements.map((a) => a.academic_year).filter(Boolean))).map((y) => (
                  <SelectItem key={y} value={y}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={sportFilter} onValueChange={setSportFilter}>
              <SelectTrigger className="w-36 h-8 text-xs"><SelectValue placeholder="All Sports" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sports</SelectItem>
                {Array.from(new Set(achievements.map((a) => a.sport).filter(Boolean))).map((s) => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {canEdit && (
              <Button size="sm" className="h-8 text-xs" onClick={() => setOpen(true)}>
                <Plus className="w-3.5 h-3.5 mr-1" /> Record Achievement
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student / Team</TableHead>
                <TableHead>Tournament &amp; Sport</TableHead>
                <TableHead>Academic Year</TableHead>
                <TableHead>Medal / Award</TableHead>
                <TableHead>Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredAchievements.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="text-center py-6 text-muted-foreground">No achievements recorded yet.</TableCell></TableRow>
              ) : (
                filteredAchievements.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>
                      <div className="font-semibold">{a.student_name}</div>
                      {a.student_id && <div className="text-xs text-muted-foreground font-mono">{a.student_id}</div>}
                    </TableCell>
                    <TableCell>{a.event_name} ({a.sport})</TableCell>
                    <TableCell>{a.academic_year}</TableCell>
                    <TableCell><Badge variant="outline"><Award className="w-3 h-3 mr-1" /> {a.medal}</Badge></TableCell>
                    <TableCell>{a.awarded_date}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Record Sports Achievement</DialogTitle></DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <Label>Student ID</Label>
              <Input value={form.student_id} onChange={(e) => setForm({ ...form, student_id: e.target.value })} placeholder="e.g. STU-2026-001" className="mt-1" />
            </div>
            <div>
              <Label>Student / Team Name *</Label>
              <Input value={form.student_name} onChange={(e) => setForm({ ...form, student_name: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label>Tournament / Event *</Label>
              <Select value={form.event_name} onValueChange={(v) => {
                const ev = events.find((e) => e.name === v);
                setForm({ ...form, event_name: v, sport: ev?.sport || form.sport });
              }}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Select event" /></SelectTrigger>
                <SelectContent>
                  {events.map((e) => <SelectItem key={e.id} value={e.name}>{e.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Sport *</Label>
              <Input value={form.sport} onChange={(e) => setForm({ ...form, sport: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label>Medal / Position</Label>
              <Select value={form.medal} onValueChange={(v: any) => setForm({ ...form, medal: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {['Gold', 'Silver', 'Bronze', 'Winner', 'Runner-Up', 'Participant'].map((m) => (
                    <SelectItem key={m} value={m}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Academic Year</Label>
              <Input value={form.academic_year} onChange={(e) => setForm({ ...form, academic_year: e.target.value })} className="mt-1" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={saveAchievement} disabled={busy}>Save Achievement</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
