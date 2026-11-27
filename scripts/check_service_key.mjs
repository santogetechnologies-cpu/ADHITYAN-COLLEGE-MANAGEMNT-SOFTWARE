import { createClient } from '@supabase/supabase-js';

process.loadEnvFile('.env');
const url = process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SECRET_KEY;

const sb = createClient(url, serviceKey, { auth: { persistSession: false } });

async function checkServiceRoleClaims() {
  const { data, error } = await sb.rpc('get_current_user_role');
  console.log('RPC get_current_user_role with service_role key:', data, 'error:', error);

  // Let's inspect the payload of our serviceKey
  const parts = serviceKey.split('.');
  if (parts.length === 3) {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString());
    console.log('serviceKey JWT payload:', payload);
  }
}

checkServiceRoleClaims();
