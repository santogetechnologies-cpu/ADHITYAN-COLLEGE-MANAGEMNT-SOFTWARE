import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

/** The college's name comes from Settings (institutional_settings), never from code. */
const FALLBACK = 'Your Institution';
const STORAGE_KEY = 'adhityan_institution_name';

function readStoredName(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const val = window.localStorage.getItem(STORAGE_KEY)?.trim();
    return val && val !== FALLBACK ? val : null;
  } catch {
    return null;
  }
}

function writeStoredName(name: string | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (name && name !== FALLBACK) {
      window.localStorage.setItem(STORAGE_KEY, name);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

let cached: string | null = readStoredName();
let inflight: Promise<string> | null = null;
const listeners = new Set<(n: string) => void>();

function notify(name: string) {
  listeners.forEach((l) => l(name));
}

function load(force = false): Promise<string> {
  if (!force && cached) return Promise.resolve(cached);
  if (!inflight || force) {
    inflight = Promise.resolve((supabase as any).rpc('get_public_institution_name'))
      .then((r: any) => {
        const n = typeof r?.data === 'string' ? r.data.trim() : '';
        if (n && n !== FALLBACK) {
          cached = n;
          writeStoredName(n);
          notify(n);
          return n;
        }
        return cached ?? FALLBACK;
      })
      .catch(() => cached ?? FALLBACK)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

if (typeof window !== 'undefined') {
  window.addEventListener('institutional_settings_updated', () => {
    void refreshInstitutionName();
  });
}

/** Force a fresh read of the saved institution name from Supabase. */
export function refreshInstitutionName(): Promise<string> {
  return load(true);
}

/** Synchronous read for print templates; kicks off a load the first time it is called. */
export function getInstitutionName(): string {
  if (!cached) void load();
  return cached ?? FALLBACK;
}

export function setInstitutionName(name: string): void {
  const trimmed = name.trim();
  if (!trimmed || trimmed === FALLBACK) return;
  cached = trimmed;
  writeStoredName(trimmed);
  notify(trimmed);
}

export function useInstitutionName(): string {
  const [name, setName] = useState(cached ?? FALLBACK);
  useEffect(() => {
    listeners.add(setName);
    void load().then(setName);
    return () => {
      listeners.delete(setName);
    };
  }, []);
  return name;
}

export function InstitutionName() { return <>{useInstitutionName()}</>; }
