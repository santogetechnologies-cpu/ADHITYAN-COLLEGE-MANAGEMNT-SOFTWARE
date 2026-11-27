import { execSync } from 'child_process';

const functions = [
  { name: 'admin-api', flags: '' },
  { name: 'admin-create-user', flags: '' },
  { name: 'auth-resolve-login-id', flags: '' },
  { name: 'auth-first-login', flags: '' },
  { name: 'ai-chat', flags: '' },
  { name: 'integrations-admin', flags: '' },
  { name: 'notifications-dispatch', flags: '--no-verify-jwt' },
  { name: 'payments-create-order', flags: '' },
  { name: 'payments-verify', flags: '' },
  { name: 'payments-refund', flags: '' },
  { name: 'payments-webhook', flags: '--no-verify-jwt' }
];

const total = functions.length;

console.log(`Deploying ${total} Edge Functions one by one...\n`);

for (let i = 0; i < total; i++) {
  const fn = functions[i];
  console.log(`[${i + 1}/${total}] Deploying ${fn.name}...`);
  const cmd = `npx supabase functions deploy ${fn.name} --yes --project-ref ogbbyqxulhegwvrtinib ${fn.flags}`.trim();
  try {
    const out = execSync(cmd, { encoding: 'utf8' });
    console.log(out);
  } catch (err) {
    console.error(`Failed to deploy ${fn.name}:`, err.message);
    if (err.stdout) console.log(err.stdout);
    if (err.stderr) console.error(err.stderr);
    process.exit(1);
  }
}

console.log('\nAll 11 Edge Functions deployed! Checking functions list:');
const listOut = execSync('npx supabase functions list --project-ref ogbbyqxulhegwvrtinib', { encoding: 'utf8' });
console.log(listOut);
