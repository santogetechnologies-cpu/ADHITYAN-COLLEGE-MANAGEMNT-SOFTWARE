import { supabase } from '@/lib/supabase';
import { apiUrl } from '@/lib/apiBase';
import { getFreshAccessToken, forceRefreshAccessToken } from '@/lib/sessionToken';

const sb: any = supabase;
const fail = (e: any): never => { throw new Error(e?.message || 'Request failed'); };

async function callSportsApi(payload: Record<string, any>) {
  let token = (await getFreshAccessToken()) || (await forceRefreshAccessToken());
  if (!token) throw new Error('Session expired. Please sign in again.');

  const pubKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
  const send = (bearer: string) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    };
    if (pubKey) headers.apikey = pubKey;
    return fetch(apiUrl('/api/admin/users'), {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
  };

  let res = await send(token);
  if (res.status === 401) {
    const refreshed = await forceRefreshAccessToken();
    if (refreshed && refreshed !== token) {
      token = refreshed;
      res = await send(token);
    }
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || `Request failed (${res.status})`);
  return json;
}

export interface SportsEvent { id: string; name: string; sport: string; date: string; status: string; participants: number; teams: number }
export function parseSportsList(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of String(raw || '').split(',')) {
    const cleaned = part.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}
export function formatSportsList(sports: string[]): string {
  return parseSportsList(sports.join(',')).join(', ');
}
export interface SportsTeam { id: string; sport: string; category: string; captain: string; coach: string; members_count: number; achievements: string[] }
export interface SportsRegistration {
  id: string;
  student_id: string;
  student_code: string;
  student_name: string;
  type: 'event' | 'team';
  target_id: string;
  target_name: string;
  sport: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  created_at: string;
}

export interface SportsCategory {
  id: string;
  name: string;
  competitionType: 'Individual' | 'Team';
  venueType: 'Indoor' | 'Outdoor';
  format: 'Knockout' | 'League' | 'Round Robin' | 'Group Stage';
  minPlayers: number;
  maxPlayers: number;
  rules: string;
  active: boolean;
}

export interface SportsFixture {
  id: string;
  event_id: string;
  event_name: string;
  sport: string;
  academic_year: string;
  round: string;
  group_name: string;
  match_date: string;
  start_time: string;
  venue: string;
  team_a: string;
  team_b: string;
  score_a: number;
  score_b: number;
  score_details: string;
  status: 'Scheduled' | 'Ongoing' | 'Completed' | 'Cancelled';
  winner: string;
  loser: string;
  is_draw: boolean;
  qualified_team: string;
  eliminated_team: string;
  result_summary: string;
}

export type AchievementStatus = 'Draft' | 'Submitted' | 'Under Review' | 'Verified' | 'Published' | 'Rejected';
export type CompetitionLevel = 'College' | 'Inter-College' | 'District' | 'State' | 'National' | 'International';

export interface SportsAchievement {
  id: string;
  achievement_type?: 'Individual' | 'Team';
  student_id: string;
  student_name: string;
  department?: string;
  course?: string;
  semester?: string;
  team_id?: string;
  team_name: string;
  captain?: string;
  coach?: string;
  event_name: string;
  sport: string;
  competition_level?: CompetitionLevel;
  title?: string;
  position?: string;
  academic_year: string;
  medal: string;
  awarded_date: string;
  description?: string;
  certificate_no?: string;
  certificate_url?: string;
  status?: AchievementStatus;
  verified_by?: string;
  verified_at?: string;
  rejection_remarks?: string;
  remarks: string;
}

export const DEFAULT_AWARD_CATEGORIES = [
  'Gold Medal',
  'Silver Medal',
  'Bronze Medal',
  'Winner',
  'Runner-Up',
  'Champion',
  'Best Player',
  'Best Performer',
  'Player of the Match',
  'Player of the Tournament',
  'Special Recognition',
];

export interface StandingsRow {
  team: string;
  sport: string;
  event_name: string;
  played: number;
  won: number;
  lost: number;
  drawn: number;
  points: number;
  status: 'Qualified' | 'Eliminated' | 'In Contention';
}

export function computeStandings(fixtures: SportsFixture[]): StandingsRow[] {
  const map = new Map<string, StandingsRow>();
  const ensure = (team: string, sport: string, eventName: string) => {
    const key = `${eventName}::${team}`;
    if (!map.has(key)) {
      map.set(key, { team, sport, event_name: eventName, played: 0, won: 0, lost: 0, drawn: 0, points: 0, status: 'In Contention' });
    }
    return map.get(key)!;
  };

  fixtures
    .filter((f) => f.status === 'Completed' && f.team_a && f.team_b)
    .forEach((f) => {
      const a = ensure(f.team_a, f.sport, f.event_name);
      const b = ensure(f.team_b, f.sport, f.event_name);
      a.played += 1;
      b.played += 1;
      if (f.is_draw) {
        a.drawn += 1;
        b.drawn += 1;
        a.points += 1;
        b.points += 1;
      } else if (f.winner === f.team_a) {
        a.won += 1;
        a.points += 3;
        b.lost += 1;
      } else if (f.winner === f.team_b) {
        b.won += 1;
        b.points += 3;
        a.lost += 1;
      }
      if (f.qualified_team === f.team_a) a.status = 'Qualified';
      if (f.qualified_team === f.team_b) b.status = 'Qualified';
      if (f.eliminated_team === f.team_a) a.status = 'Eliminated';
      if (f.eliminated_team === f.team_b) b.status = 'Eliminated';
    });

  return Array.from(map.values()).sort((x, y) => y.points - x.points || y.won - x.won || x.lost - y.lost);
}

export const sportsService = {
  async events(): Promise<SportsEvent[]> { const { data, error } = await sb.from('sports_events').select('*').order('date', { ascending: false }); if (error) fail(error); return data || []; },
  async saveEvent(e: Partial<SportsEvent> & { name: string; sport: string; date: string }): Promise<void> {
    const { id, ...row } = e as any;
    const { error } = id ? await sb.from('sports_events').update(row).eq('id', id) : await sb.from('sports_events').insert(row);
    if (error) fail(error);
  },
  async deleteEvent(id: string): Promise<void> { const { error } = await sb.from('sports_events').delete().eq('id', id); if (error) fail(error); },
  async teams(): Promise<SportsTeam[]> { const { data, error } = await sb.from('sports_teams').select('*').order('sport'); if (error) fail(error); return data || []; },
  async saveTeam(t: Partial<SportsTeam> & { sport: string; category: string; captain: string; coach: string }): Promise<void> {
    const { id, ...row } = t as any;
    const { error } = id ? await sb.from('sports_teams').update(row).eq('id', id) : await sb.from('sports_teams').insert(row);
    if (error) fail(error);
  },
  async deleteTeam(id: string): Promise<void> { const { error } = await sb.from('sports_teams').delete().eq('id', id); if (error) fail(error); },

  async listRegistrations(): Promise<SportsRegistration[]> {
    const res = await callSportsApi({ action: 'list_sports_registrations' });
    return Array.isArray(res?.registrations) ? res.registrations : [];
  },
  async registerStudent(reg: Omit<SportsRegistration, 'id' | 'status' | 'created_at'>): Promise<SportsRegistration> {
    const res = await callSportsApi({ action: 'register_sports_event', registration: reg });
    return res.registration;
  },
  async updateRegistrationStatus(id: string, status: 'Approved' | 'Rejected'): Promise<void> {
    await callSportsApi({ action: 'update_sports_registration_status', registrationId: id, status });
  },

  async listCategories(): Promise<SportsCategory[]> {
    const res = await callSportsApi({ action: 'get_sports_store', key: 'sports_categories' });
    return Array.isArray(res?.items) ? res.items : [];
  },
  async saveCategories(items: SportsCategory[]): Promise<void> {
    await callSportsApi({ action: 'save_sports_store', key: 'sports_categories', items });
  },

  async listFixtures(): Promise<SportsFixture[]> {
    const res = await callSportsApi({ action: 'get_sports_store', key: 'sports_fixtures' });
    return Array.isArray(res?.items) ? res.items : [];
  },
  async saveFixtures(items: SportsFixture[]): Promise<void> {
    await callSportsApi({ action: 'save_sports_store', key: 'sports_fixtures', items });
  },

  async listAchievements(): Promise<SportsAchievement[]> {
    const res = await callSportsApi({ action: 'get_sports_store', key: 'sports_achievements' });
    return Array.isArray(res?.items) ? res.items : [];
  },
  async saveAchievements(items: SportsAchievement[]): Promise<void> {
    await callSportsApi({ action: 'save_sports_store', key: 'sports_achievements', items });
  },
  async listAwardCategories(): Promise<string[]> {
    const res = await callSportsApi({ action: 'get_sports_store', key: 'sports_award_categories' });
    const items = Array.isArray(res?.items) ? res.items : [];
    return items.length > 0 ? items : DEFAULT_AWARD_CATEGORIES;
  },
  async saveAwardCategories(items: string[]): Promise<void> {
    await callSportsApi({ action: 'save_sports_store', key: 'sports_award_categories', items });
  },
};
