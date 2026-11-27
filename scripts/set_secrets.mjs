import crypto from 'crypto';
import fs from 'fs';
import { execSync } from 'child_process';

process.loadEnvFile('.env');

const integrationEncKey = process.env.INTEGRATION_ENC_KEY || crypto.randomBytes(32).toString('base64');
const dispatchSecret = process.env.DISPATCH_SECRET || crypto.randomBytes(24).toString('hex');
const allowedOrigins = 'http://localhost:8080,http://localhost:8081';

console.log('Keys loaded.');

try {
  console.log('Setting secrets on Supabase with --yes...');
  const cmd = `npx supabase secrets set --yes INTEGRATION_ENC_KEY="${integrationEncKey}" DISPATCH_SECRET="${dispatchSecret}" ALLOWED_ORIGINS="${allowedOrigins}"`;
  execSync(cmd, { stdio: 'inherit' });
  console.log('Secrets set successfully.');

  console.log('\nListing secrets on Supabase:');
  execSync('npx supabase secrets list', { stdio: 'inherit' });
} catch (err) {
  console.error('Failed to set secrets:', err.message);
  process.exit(1);
}
