import pg from 'pg';
import fs from 'fs';

process.loadEnvFile('.env');
const url = process.env.SUPABASE_DB_URL;

async function runWipe() {
  const sql = fs.readFileSync('supabase/maintenance/wipe_everything.sql', 'utf8');

  const client = new pg.Client({
    connectionString: url,
    ssl: { rejectUnauthorized: false }
  });

  try {
    await client.connect();
    console.log('Connected to database. Setting confirmation...');
    await client.query("SET wipe.confirm = 'YES-DELETE-EVERYTHING';");

    console.log('Running wipe_everything.sql...');
    const res = await client.query(sql);

    // The last query returns WIPE DONE
    const finalResult = Array.isArray(res) ? res[res.length - 1] : res;
    console.log('Wipe result:', finalResult?.rows || finalResult);

    console.log('\n--- Part A4: Double-checking database is empty ---');
    const q1 = await client.query("select count(*) from information_schema.tables where table_schema='public';");
    const q2 = await client.query("select count(*) from auth.users;");
    const q3 = await client.query("select count(*) from pg_policies where schemaname='storage';");

    console.log('public_tables count:', q1.rows[0].count);
    console.log('auth_users count:', q2.rows[0].count);
    console.log('storage_policies count:', q3.rows[0].count);

    if (q1.rows[0].count === '0' && q2.rows[0].count === '0' && q3.rows[0].count === '0') {
      console.log('SUCCESS: Database is completely empty (0, 0, 0). Part A completed.');
    } else {
      console.error('WARNING: Check values do not match expected 0, 0, 0!');
    }

    await client.end();
  } catch (err) {
    console.error('WIPE FAILED:', err);
    process.exit(1);
  }
}

runWipe();
