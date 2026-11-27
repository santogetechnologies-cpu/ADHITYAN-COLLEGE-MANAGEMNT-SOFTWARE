import pg from 'pg';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

process.loadEnvFile('.env');
const url = process.env.SUPABASE_DB_URL;

async function applyMigrations() {
  const migrationsDir = path.resolve('supabase/migrations');
  const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();
  const total = files.length;

  console.log(`Found ${total} migration files to apply.`);

  const client = new pg.Client({
    connectionString: url,
    ssl: { rejectUnauthorized: false }
  });

  await client.connect();

  for (let i = 0; i < total; i++) {
    const file = files[i];
    const n = i + 1;
    const version = file.split('_')[0];
    console.log(`[${n}/${total}] ${file}`);

    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');

    try {
      await client.query('BEGIN;');
      await client.query(sql);
      await client.query('COMMIT;');
    } catch (err) {
      await client.query('ROLLBACK;').catch(() => {});
      console.error(`\nSTOPPED: ${file} failed. Nothing from this file was kept.`);
      console.error(err.message || err);
      await client.end();
      process.exit(1);
    }

    // Record in supabase migration history
    try {
      execSync(`npx supabase migration repair --status applied ${version}`, { stdio: 'ignore' });
    } catch (e) {
      // Ignored if repair warns
    }
  }

  console.log(`\nAll ${total} migrations applied successfully.`);

  console.log('\n--- B3. Running Final Database Checks ---');
  const checks = [
    { label: 'tables', query: "select count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE';" },
    { label: 'rls_off_tables', query: "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity;" },
    { label: 'policies', query: "select count(*) from pg_policies where schemaname='public';" },
    { label: 'storage_policies', query: "select count(*) from pg_policies where schemaname='storage';" },
    { label: 'buckets', query: "select count(*) from storage.buckets;" },
    { label: 'signup_trigger', query: "select count(*) from pg_trigger where tgrelid='auth.users'::regclass and tgname='on_auth_user_created';" },
    { label: 'fee_heads', query: "select count(*) from public.fee_heads;" },
    { label: 'grade_scales', query: "select count(*) from public.grade_scales;" },
    { label: 'settings_rows', query: "select count(*) from public.institutional_settings;" },
    { label: 'profiles', query: "select count(*) from public.profiles;" },
    { label: 'anon_can_read_profiles', query: "select has_table_privilege('anon','public.profiles','SELECT');" },
    { label: 'tables_open_to_anon', query: "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and has_table_privilege('anon', c.oid, 'SELECT');" }
  ];

  for (const c of checks) {
    const res = await client.query(c.query);
    const val = Object.values(res.rows[0])[0];
    console.log(`${c.label}=${val}`);
  }

  await client.end();
}

applyMigrations();
