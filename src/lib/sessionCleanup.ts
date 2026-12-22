const USER_SCOPED_EXACT_KEYS = new Set([
  'teacher_recent_reports',
  'teacher_msg_draft',
]);

const USER_SCOPED_PREFIXES = [
  'teacher_ai_chat_',
  'adhityan_hr_',
  'adhityan_corporate_payroll_',
  'parent_avatar_',
];

/**
 * Removes Supabase auth tokens from localStorage when a session is terminally
 * expired or revoked and cannot be refreshed.
 */
export function clearAuthTokenStorage(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      if (key === 'adhityan-edu-auth-token' || key.startsWith('sb-')) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

/**
 * Clears user-specific cached localStorage entries on logout or session end
 * while preserving Supabase auth keys and safe UI/theme preferences.
 */
export function clearUserLocalStorage(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      if (key === 'adhityan-edu-auth-token' || key.startsWith('sb-')) continue;
      if (
        USER_SCOPED_EXACT_KEYS.has(key) ||
        USER_SCOPED_PREFIXES.some((prefix) => key.startsWith(prefix))
      ) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
}
