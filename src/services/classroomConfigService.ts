import { supabase } from '@/lib/supabase';

const SETTING_KEY = 'college_classrooms';
const CACHE_TTL_MS = 10_000;

export interface CollegeClassroom {
  id: string;
  name: string;
  roomNumber?: string;
  block?: string;
  active: boolean;
}

function formatClassroomDisplayName(room: Pick<CollegeClassroom, 'name' | 'roomNumber'>): string {
  const name = room.name.trim();
  const roomNo = (room.roomNumber || '').trim();
  if (!roomNo) return name;
  if (name.toLowerCase().includes(roomNo.toLowerCase())) return name;
  return `${name} (${roomNo})`;
}

function normalizeClassroomEntries(raw: unknown): CollegeClassroom[] {
  if (!Array.isArray(raw)) return [];
  const seenNames = new Set<string>();
  const seenRoomNumbers = new Set<string>();
  const result: CollegeClassroom[] = [];

  for (const item of raw) {
    let name = '';
    let roomNumber: string | undefined;
    let block: string | undefined;
    let active = true;
    let id = '';

    if (typeof item === 'string') {
      name = item.trim();
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      name = String(obj.name ?? obj.room_name ?? obj.label ?? '').trim();
      const rawRoomNo = obj.roomNumber ?? obj.room_number;
      roomNumber = rawRoomNo ? String(rawRoomNo).trim() : undefined;
      block = obj.block ? String(obj.block).trim() : undefined;
      active = obj.active === undefined ? true : Boolean(obj.active);
      id = obj.id ? String(obj.id) : '';
    }

    if (!name) continue;
    const key = name.toLowerCase();
    const roomNoKey = roomNumber ? roomNumber.toLowerCase() : '';
    if (seenNames.has(key)) continue;
    if (roomNoKey && seenRoomNumbers.has(roomNoKey)) continue;
    seenNames.add(key);
    if (roomNoKey) seenRoomNumbers.add(roomNoKey);

    result.push({
      id: id || `room-${key.replace(/[^a-z0-9]+/g, '-')}`,
      name,
      roomNumber: roomNumber || undefined,
      block: block || undefined,
      active,
    });
  }

  return result;
}

class ClassroomConfigService {
  private namesCache: string[] | null = null;
  private entriesCache: CollegeClassroom[] | null = null;
  private loadedAt = 0;

  invalidateCache() {
    this.namesCache = null;
    this.entriesCache = null;
    this.loadedAt = 0;
  }

  /**
   * Returns the Admin-configured classroom entries stored in app_settings ('college_classrooms').
   */
  async getConfiguredClassrooms(force = false): Promise<CollegeClassroom[]> {
    if (!force && this.entriesCache && Date.now() - this.loadedAt < CACHE_TTL_MS) {
      return [...this.entriesCache];
    }

    try {
      const { data, error } = await supabase
        .from('app_settings' as any)
        .select('value')
        .eq('key', SETTING_KEY)
        .maybeSingle();

      if (!error && data) {
        const val = (data as any)?.value;
        const rawList = Array.isArray(val) ? val : val?.classrooms ?? val?.rooms ?? [];
        const normalized = normalizeClassroomEntries(rawList);
        this.entriesCache = normalized;
        this.loadedAt = Date.now();
        return [...normalized];
      }
    } catch (err) {
      console.warn('Could not load college_classrooms from app_settings:', err);
    }

    return [];
  }

  /**
   * Returns all active classroom names configured by Admin across app_settings ('college_classrooms')
   * and active 'exam_rooms' records, deduplicated without any hardcoded fallback values.
   */
  async getClassroomNames(force = false): Promise<string[]> {
    if (!force && this.namesCache && Date.now() - this.loadedAt < CACHE_TTL_MS) {
      return [...this.namesCache];
    }

    const [configuredRes, examRoomsRes] = await Promise.allSettled([
      this.getConfiguredClassrooms(force),
      supabase.from('exam_rooms').select('name, active').eq('active', true).order('name'),
    ]);

    const seen = new Set<string>();
    const names: string[] = [];

    const addName = (rawName: unknown) => {
      const trimmed = String(rawName ?? '').trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      names.push(trimmed);
    };

    if (configuredRes.status === 'fulfilled') {
      for (const room of configuredRes.value) {
        if (room.active !== false) {
          addName(formatClassroomDisplayName(room));
        }
      }
    }

    if (examRoomsRes.status === 'fulfilled' && !examRoomsRes.value.error && Array.isArray(examRoomsRes.value.data)) {
      for (const room of examRoomsRes.value.data) {
        if (room.active !== false) {
          addName(room.name);
        }
      }
    }

    this.namesCache = names;
    this.loadedAt = Date.now();
    return [...names];
  }

  /**
   * Saves Admin-configured classrooms to app_settings via app_settings_publish RPC.
   */
  async saveClassrooms(classrooms: CollegeClassroom[]): Promise<{ success: boolean; error?: string }> {
    const normalized = normalizeClassroomEntries(classrooms);
    try {
      const { error } = await supabase.rpc('app_settings_publish' as any, {
        p_key: SETTING_KEY,
        p_value: { classrooms: normalized } as any,
        p_summary: 'Updated college classrooms list',
      });

      if (error) {
        return { success: false, error: error.message };
      }

      this.invalidateCache();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('college_classrooms_updated'));
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save classrooms' };
    }
  }
}

export const classroomConfigService = new ClassroomConfigService();
