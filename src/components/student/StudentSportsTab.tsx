import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Award, Calendar, CheckCircle2, Clock, Loader2, Shield, Trophy, Users } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { computeStandings, sportsService, type SportsAchievement, type SportsEvent, type SportsFixture, type SportsRegistration, type SportsTeam } from '@/services/sportsService';

export function StudentSportsTab() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<SportsEvent[]>([]);
  const [teams, setTeams] = useState<SportsTeam[]>([]);
  const [registrations, setRegistrations] = useState<SportsRegistration[]>([]);
  const [fixtures, setFixtures] = useState<SportsFixture[]>([]);
  const [achievements, setAchievements] = useState<SportsAchievement[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [ev, tm, regs, fix, ach] = await Promise.all([
        sportsService.events(),
        sportsService.teams(),
        sportsService.listRegistrations(),
        sportsService.listFixtures().catch(() => []),
        sportsService.listAchievements().catch(() => []),
      ]);
      setEvents(ev || []);
      setTeams(tm || []);
      setRegistrations((regs || []).filter((r) => r.student_id === user?.id));
      setFixtures(fix || []);
      setAchievements(
        (ach || []).filter(
          (a) =>
            (!a.status || a.status === 'Verified' || a.status === 'Published') &&
            ((user?.student_id && a.student_id === user.student_id) ||
              (user?.roll_number && a.student_id === user.roll_number) ||
              a.student_id === user?.id)
        )
      );
    } catch (e: any) {
      toast({ title: 'Could not load sports data', description: e?.message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [user?.id, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimeSubscription({ table: 'sports_events', onChange: load, onReconnect: load });
  useRealtimeSubscription({ table: 'sports_teams', onChange: load, onReconnect: load });
  useRealtimeSubscription({ table: 'app_settings', onChange: load, onReconnect: load });

  const handleRegister = async (type: 'event' | 'team', targetId: string, targetName: string, sport: string) => {
    if (!user?.id) return;
    setBusyId(targetId);
    try {
      await sportsService.registerStudent({
        student_id: user.id,
        student_code: user.student_id || user.roll_number || user.id.slice(0, 8),
        student_name: user.name || 'Student',
        type,
        target_id: targetId,
        target_name: targetName,
        sport,
      });
      toast({
        title: type === 'event' ? 'Event Registration Submitted' : 'Team Request Submitted',
        description: `Your request for ${targetName} is pending Admin approval.`,
      });
      await load();
    } catch (e: any) {
      toast({ title: 'Registration failed', description: e?.message, variant: 'destructive' });
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin mr-2" /> Loading Sports &amp; Activities...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 border rounded-2xl shadow-2xs flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#304B8E] text-white flex items-center justify-center">
            <Trophy className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#304B8E]">Sports &amp; Co-Curricular Activities</h3>
            <p className="text-xs text-muted-foreground">
              Register for college tournaments, join sports teams, and track your participation
            </p>
          </div>
        </div>
        <Badge variant="outline" className="text-xs">
          {registrations.length} My Registrations
        </Badge>
      </div>

      {/* Upcoming & Active Events */}
      <Card className="rounded-2xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#4688BD]" /> Sports Events &amp; Tournaments
          </CardTitle>
          <CardDescription className="text-xs">Events published by the Sports &amp; Admin office</CardDescription>
        </CardHeader>
        <CardContent>
          {events.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">No sports events published yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {events.map((ev) => {
                const existing = registrations.find((r) => r.target_id === ev.id);
                const canRegister = ev.status !== 'Completed' && !existing;
                return (
                  <Card key={ev.id} className="rounded-xl border p-4 flex flex-col justify-between gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-[#304B8E]">{ev.name}</div>
                        <div className="text-xs text-muted-foreground mt-0.5">
                          {ev.sport} • {new Date(ev.date).toLocaleDateString('en-IN')}
                        </div>
                      </div>
                      <Badge variant={ev.status === 'Registrations Open' ? 'default' : 'secondary'} className="text-[10px]">
                        {ev.status}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t text-xs">
                      <span className="text-muted-foreground">{ev.participants} participants • {ev.teams} teams</span>
                      {existing ? (
                        <Badge variant="outline" className="text-[10px]">
                          {existing.status === 'Approved' ? <CheckCircle2 className="w-3 h-3 mr-1 text-emerald-600" /> : <Clock className="w-3 h-3 mr-1 text-amber-600" />}
                          {existing.status}
                        </Badge>
                      ) : (
                        <Button
                          size="sm"
                          disabled={!canRegister || busyId === ev.id}
                          onClick={() => handleRegister('event', ev.id, ev.name, ev.sport)}
                          className="h-7 text-xs"
                        >
                          {busyId === ev.id ? 'Submitting...' : 'Register'}
                        </Button>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* College Teams */}
      <Card className="rounded-2xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <Users className="w-4 h-4 text-[#4688BD]" /> College Sports Teams
          </CardTitle>
          <CardDescription className="text-xs">Team rosters, coaches, achievements, and membership requests</CardDescription>
        </CardHeader>
        <CardContent>
          {teams.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">No sports teams configured yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {teams.map((t) => {
                const existing = registrations.find((r) => r.target_id === t.id);
                return (
                  <Card key={t.id} className="rounded-xl border p-4 space-y-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="font-bold text-sm text-[#304B8E]">{t.sport} ({t.category})</div>
                        <div className="text-xs text-muted-foreground">Captain: {t.captain} • Coach: {t.coach}</div>
                      </div>
                      <Badge variant="outline" className="text-[10px]">{t.members_count} Members</Badge>
                    </div>
                    {Array.isArray(t.achievements) && t.achievements.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {t.achievements.map((a, idx) => (
                          <Badge key={idx} variant="secondary" className="text-[10px]">
                            <Award className="w-3 h-3 mr-1" /> {a}
                          </Badge>
                        ))}
                      </div>
                    )}
                    <div className="flex justify-end pt-2 border-t">
                      {existing ? (
                        <Badge variant="outline" className="text-[10px]">Membership: {existing.status}</Badge>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === t.id}
                          onClick={() => handleRegister('team', t.id, `${t.sport} (${t.category})`, t.sport)}
                          className="h-7 text-xs"
                        >
                          <Shield className="w-3 h-3 mr-1" /> Request Team Membership
                        </Button>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Match Fixtures, Live Scores & Standings */}
      {fixtures.length > 0 && (
        <Card className="rounded-2xl">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#4688BD]" /> Match Fixtures, Results &amp; Standings
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {fixtures.slice(0, 6).map((f) => (
                <div key={f.id} className="p-3 rounded-xl border bg-slate-50/50 space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-[#304B8E]">{f.event_name} ({f.round})</span>
                    <Badge variant="outline" className="text-[10px]">{f.status}</Badge>
                  </div>
                  <div className="font-semibold">{f.team_a} vs {f.team_b}</div>
                  <div className="text-muted-foreground">{f.match_date} • {f.start_time} • {f.venue}</div>
                  {f.status !== 'Scheduled' && (
                    <div className="font-mono font-bold text-slate-900">
                      Score: {f.score_a} - {f.score_b} {f.result_summary ? `• ${f.result_summary}` : ''}
                    </div>
                  )}
                </div>
              ))}
            </div>
            {computeStandings(fixtures).length > 0 && (
              <div className="text-xs border rounded-xl overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 border-b text-[10px] uppercase text-muted-foreground">
                    <tr><th className="p-2">Team</th><th className="p-2">Event</th><th className="p-2 text-right">P</th><th className="p-2 text-right">W</th><th className="p-2 text-right">Pts</th><th className="p-2">Status</th></tr>
                  </thead>
                  <tbody className="divide-y">
                    {computeStandings(fixtures).slice(0, 8).map((s, idx) => (
                      <tr key={idx}>
                        <td className="p-2 font-semibold">{s.team}</td>
                        <td className="p-2 text-muted-foreground">{s.event_name}</td>
                        <td className="p-2 text-right">{s.played}</td>
                        <td className="p-2 text-right">{s.won}</td>
                        <td className="p-2 text-right font-bold">{s.points}</td>
                        <td className="p-2"><Badge variant="outline" className="text-[10px]">{s.status}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Personal Achievements */}
      {achievements.length > 0 && (
        <Card className="rounded-2xl">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-500" /> My Sports Achievements &amp; Medals
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {achievements.map((a) => (
              <div key={a.id} className="flex items-center justify-between p-3 rounded-xl border bg-amber-50/30">
                <div>
                  <div className="font-semibold text-slate-900">{a.event_name} ({a.sport})</div>
                  <div className="text-[11px] text-muted-foreground">{a.academic_year} • {a.awarded_date}</div>
                </div>
                <Badge>{a.medal}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* My Participation & Registrations */}
      {registrations.length > 0 && (
        <Card className="rounded-2xl">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-bold">My Registrations &amp; Participation History</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {registrations.map((r) => (
              <div key={r.id} className="flex items-center justify-between p-3 rounded-xl border bg-slate-50/50">
                <div>
                  <div className="font-semibold text-slate-900">{r.target_name}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {r.type === 'event' ? 'Event Registration' : 'Team Membership'} • {r.sport} • {new Date(r.created_at).toLocaleDateString('en-IN')}
                  </div>
                </div>
                <Badge variant={r.status === 'Approved' ? 'default' : r.status === 'Rejected' ? 'destructive' : 'secondary'}>
                  {r.status}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
