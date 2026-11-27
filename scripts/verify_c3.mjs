import pg from 'pg';

process.loadEnvFile('.env');
const url = process.env.SUPABASE_DB_URL;

async function checkC3() {
  const client = new pg.Client({
    connectionString: url,
    ssl: { rejectUnauthorized: false }
  });

  try {
    await client.connect();

    console.log('--- Checking public.profiles ---');
    const prof = await client.query("select id, email, role, status from public.profiles;");
    console.log('Profiles rows count:', prof.rows.length);
    for (const r of prof.rows) {
      console.log(`Profile: ${r.email} | role=${r.role} | status=${r.status} (id=${r.id})`);
    }

    console.log('\n--- Checking public.audit_logs ---');
    const audit = await client.query("select action, user_email, created_at from public.audit_logs where action='super_admin_bootstrapped';");
    console.log('Audit logs count:', audit.rows.length);
    for (const a of audit.rows) {
      console.log(`Audit: action=${a.action} | email=${a.user_email} | created_at=${a.created_at}`);
    }

    await client.end();
  } catch (err) {
    console.error('Error during C3 check:', err);
    process.exit(1);
  }
}

checkC3();
