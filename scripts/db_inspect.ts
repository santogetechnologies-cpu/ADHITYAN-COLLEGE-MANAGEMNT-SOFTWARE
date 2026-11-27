import { supabaseAdmin } from '../src/server/adminBackend';

async function main() {
  const { data: subData, error: subError } = await supabaseAdmin.from('assignment_submissions').select('*').limit(1);
  console.log('assignment_submissions table:', subError ? `Error: ${subError.message}` : `OK, count: ${subData?.length}`);

  const { data: examData, error: examError } = await supabaseAdmin.from('exams').select('*').limit(1);
  console.log('exams table:', examError ? `Error: ${examError.message}` : `OK, count: ${examData?.length}`);

  const { data: profData, error: profError } = await supabaseAdmin.from('profiles').select('id, role, email').limit(5);
  console.log('profiles table sample:', profError ? `Error: ${profError.message}` : profData);
}

main();
