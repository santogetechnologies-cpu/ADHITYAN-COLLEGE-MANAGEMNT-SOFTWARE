import pg from 'pg';
import fs from 'fs';

process.loadEnvFile('.env');
const url = process.env.SUPABASE_DB_URL;

async function test() {
  const client = new pg.Client({
    connectionString: url,
    ssl: { rejectUnauthorized: false }
  });

  try {
    await client.connect();
    const res = await client.query('select current_database(), version();');
    console.log('CONNECTED:', res.rows[0]);
    await client.end();
  } catch (err) {
    console.error('CONNECT ERROR:', err.message);
  }
}

test();
