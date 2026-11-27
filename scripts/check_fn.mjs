import pg from 'pg';

process.loadEnvFile('.env');

async function checkFunction() {
  const client = new pg.Client({
    connectionString: process.env.SUPABASE_DB_URL,
    ssl: { rejectUnauthorized: false }
  });
  await client.connect();

  const fnDef = await client.query(`
    select prosrc from pg_proc where proname = 'protect_profile_sensitive_columns';
  `);
  console.log('protect_profile_sensitive_columns source:');
  console.log(fnDef.rows[0].prosrc);

  await client.end();
}

checkFunction();
