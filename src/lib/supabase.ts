import { createClient } from '@supabase/supabase-js';

try {
  if (typeof process !== 'undefined' && typeof (process as any).loadEnvFile === 'function') {
    (process as any).loadEnvFile();
  }
} catch {
  // Ignore
}

const metaEnv = typeof import.meta !== 'undefined' ? import.meta.env : undefined;
const nodeEnv = typeof process !== 'undefined' ? process.env : undefined;

const supabaseUrl = metaEnv?.VITE_SUPABASE_URL || nodeEnv?.VITE_SUPABASE_URL || 'https://ogbbyqxulhegwvrtinib.supabase.co';
const supabaseAnonKey =
  metaEnv?.VITE_SUPABASE_PUBLISHABLE_KEY ||
  metaEnv?.VITE_SUPABASE_ANON_KEY ||
  nodeEnv?.VITE_SUPABASE_PUBLISHABLE_KEY ||
  nodeEnv?.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_0y2_moBKP1h2mWRaO_kYEA_qCGkvk8I';

if (!supabaseUrl || !supabaseAnonKey) {
  const missing = [];
  if (!supabaseUrl) missing.push('VITE_SUPABASE_URL');
  if (!supabaseAnonKey) missing.push('VITE_SUPABASE_PUBLISHABLE_KEY (or VITE_SUPABASE_ANON_KEY)');
  throw new Error(
    `[Supabase Client Error] Missing essential Supabase configuration: ${missing.join(', ')}. ` +
    `Please configure these environment variables in your .env file.`
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'adhityan-edu-auth-token',
  },
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
});

export default supabase;

