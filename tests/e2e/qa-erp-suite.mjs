import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const DIST = path.join(ROOT, '.qa-dist');
const REPORTS_DIR = path.join(ROOT, 'public', 'qa-reports');
const SCREENSHOTS_DIR = path.join(REPORTS_DIR, 'screenshots');
const FAKE_SUPABASE = 'http://127.0.0.1:54399';
const PORT = 4181;
const BASE = `http://127.0.0.1:${PORT}`;

const ROLES_20 = [
  { role: 'admin', label: 'Super Admin', route: '/admin', module: 'Executive Overview' },
  { role: 'principal', label: 'Principal', route: '/principal', module: 'Principal Academic Desk' },
  { role: 'naac_coordinator', label: 'NAAC Coordinator', route: '/admin/naac', module: 'NAAC Accreditation Suite' },
  { role: 'hod', label: 'Head of Department', route: '/teacher', module: 'Departments & Curriculum' },
  { role: 'teacher', label: 'Faculty / Teacher', route: '/teacher', module: 'Timetable & Attendance' },
  { role: 'coe', label: 'Controller of Exams', route: '/exam-management', module: 'Examinations & Results' },
  { role: 'student', label: 'Student', route: '/dashboard/student', module: 'Student Portal' },
  { role: 'parent', label: 'Parent', route: '/parent', module: 'Parent Portal' },
  { role: 'finance_manager', label: 'Finance Manager', route: '/finance', module: 'Finance & Fee Management' },
  { role: 'accountant', label: 'Accountant', route: '/accounts', module: 'Finance & Fee Management' },
  { role: 'financier', label: 'Financier', route: '/finance', module: 'Finance & Fee Management' },
  { role: 'store_manager', label: 'Store Manager', route: '/store-manager', module: 'Store & Inventory' },
  { role: 'storekeeper', label: 'Storekeeper', route: '/storekeeper', module: 'Store & Inventory' },
  { role: 'transport_driver', label: 'Transport Driver', route: '/transport-driver', module: 'Transport Management Hub' },
  { role: 'driver', label: 'Driver (Fleet)', route: '/transport-driver', module: 'Transport Management Hub' },
  { role: 'receptionist', label: 'Receptionist', route: '/receptionist', module: 'Reception Desk' },
  { role: 'hr_manager', label: 'HR Manager', route: '/hr', module: 'Hostel, Library, HR & Placement' },
  { role: 'librarian', label: 'Librarian', route: '/library', module: 'Hostel, Library, HR & Placement' },
  { role: 'hostel_warden', label: 'Hostel Warden', route: '/hostel', module: 'Hostel, Library, HR & Placement' },
  { role: 'placement_officer', label: 'Placement Officer', route: '/placement', module: 'Hostel, Library, HR & Placement' },
];

const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (sub) => `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;

function makeHandler(role) {
  const profile = {
    id: `qa-${role}`,
    email: `${role}@qa.isolated.test`,
    name: `QA ${role}`,
    role,
    status: 'active',
    login_id: role,
    requires_password_change: false,
    is_first_login: false,
    department: null,
    class_name: null,
    preferences: {},
  };
  return async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const accept = req.headers()['accept'] || '';
    const json = (body, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    }
    if (p.startsWith('/auth/v1/user')) return json({ id: profile.id, email: profile.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} });
    if (p.startsWith('/rest/v1/profiles')) return json(accept.includes('pgrst.object') ? profile : [profile]);
    if (p.startsWith('/rest/v1/institutional_settings')) {
      const s = { id: '00000000-0000-0000-0000-000000000001', institution_name: 'Adithyan QA Sandbox', institution_code: 'QA', academic_year: '2026-2027' };
      return json(accept.includes('pgrst.object') ? s : [s]);
    }
    if (p.startsWith('/rest/v1/naac_criterion_progress')) {
      return json([1, 2, 3, 4, 5, 6, 7].map((n) => ({ criterion_number: n, completion_percentage: 0, total_metrics: 0, completed_metrics: 0, last_updated: new Date().toISOString() })));
    }
    if (p.startsWith('/rest/v1/rpc/')) return json(accept.includes('pgrst.object') ? {} : []);
    if (p.startsWith('/rest/v1/') || p.startsWith('/storage/v1/')) return json(accept.includes('pgrst.object') ? null : []);
    return json({});
  };
}

function startStaticServer() {
  const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
  const server = http.createServer((req, res) => {
    const clean = (req.url || '/').split('?')[0];
    let file = path.join(DIST, clean === '/' ? 'index.html' : clean);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(PORT, '127.0.0.1', () => resolve(server)));
}

async function openContext(browser, role) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  await ctx.route(`${FAKE_SUPABASE}/**`, makeHandler(role || 'anon'));
  if (role) {
    const session = {
      access_token: jwt(`qa-${role}`),
      refresh_token: 'qa-refresh',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: `qa-${role}`, email: `${role}@qa.isolated.test`, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} },
    };
    await ctx.addInitScript((s) => {
      try { localStorage.setItem('adhityan-edu-auth-token', JSON.stringify(s)); } catch { }
    }, session);
  }
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { ctx, page, errors };
}

async function main() {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  execSync('npx vite build --outDir .qa-dist', {
    cwd: ROOT,
    stdio: 'pipe',
    env: { ...process.env, VITE_SUPABASE_URL: FAKE_SUPABASE, VITE_SUPABASE_ANON_KEY: 'qa-isolated-anon-key' },
  });

  const server = await startStaticServer();
  const browser = await chromium.launch({
    headless: true,
    channel: 'chrome',
  });
  const results = [];
  const now = new Date().toISOString();

  try {
    // 1. Security: Unauthenticated visitor redirected away from /admin/qa-centre
    {
      const t0 = Date.now();
      const { ctx, page, errors } = await openContext(browser, null);
      await page.goto(`${BASE}/admin/qa-centre`, { waitUntil: 'networkidle' });
      const passed = !page.url().includes('/admin/qa-centre') && errors.length === 0;
      let screenshot;
      if (!passed) {
        screenshot = '/qa-reports/screenshots/sec-anon-redirect.png';
        await page.screenshot({ path: path.join(ROOT, 'public', screenshot), fullPage: false });
      }
      results.push({
        id: 'pw-sec-anon-qa',
        name: 'Security: unauthenticated user cannot access /admin/qa-centre',
        module: 'QA Testing Centre',
        role: 'anonymous',
        discipline: 'Security',
        executionType: 'Automated (Playwright)',
        status: passed ? 'Passed' : 'Failed',
        durationMs: Date.now() - t0,
        error: passed ? undefined : `Landed on ${page.url()} | errors: ${errors.join('; ')}`,
        severity: passed ? undefined : 'Critical',
        screenshot,
        affectedFiles: ['src/App.tsx', 'src/components/guards/ProtectedRoute.tsx'],
        lastRunAt: now,
      });
      await ctx.close();
    }

    // 2. Security: Student cannot access /admin/qa-centre
    {
      const t0 = Date.now();
      const { ctx, page, errors } = await openContext(browser, 'student');
      await page.goto(`${BASE}/admin/qa-centre`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(300);
      const passed = !page.url().includes('/admin/qa-centre') && errors.length === 0;
      let screenshot;
      if (!passed) {
        screenshot = '/qa-reports/screenshots/sec-student-block.png';
        await page.screenshot({ path: path.join(ROOT, 'public', screenshot), fullPage: false });
      }
      results.push({
        id: 'pw-sec-student-qa',
        name: 'Security: student role is blocked from /admin/qa-centre',
        module: 'QA Testing Centre',
        role: 'student',
        discipline: 'Security',
        executionType: 'Automated (Playwright)',
        status: passed ? 'Passed' : 'Failed',
        durationMs: Date.now() - t0,
        error: passed ? undefined : `Student accessed ${page.url()}`,
        severity: passed ? undefined : 'Critical',
        screenshot,
        affectedFiles: ['src/App.tsx'],
        lastRunAt: now,
      });
      await ctx.close();
    }

    // 3. All 20 roles: Portal render, zero page errors, zero horizontal overflow
    for (const r of ROLES_20) {
      const t0 = Date.now();
      const { ctx, page, errors } = await openContext(browser, r.role);
      try {
        await page.goto(`${BASE}${r.route}`, { waitUntil: 'networkidle', timeout: 20000 });
        await page.waitForTimeout(400);
        const metrics = await page.evaluate(() => ({
          textLen: (document.body.innerText || '').trim().length,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        const overflow = metrics.scrollWidth > metrics.innerWidth + 2;
        const ok = metrics.textLen > 20 && errors.length === 0 && !overflow;
        let screenshot;
        if (!ok) {
          screenshot = `/qa-reports/screenshots/role-${r.role}.png`;
          await page.screenshot({ path: path.join(ROOT, 'public', screenshot), fullPage: false });
        }
        results.push({
          id: `pw-role-${r.role}`,
          name: `Playwright portal render & layout check for ${r.label} (${r.route})`,
          module: r.module,
          role: r.role,
          discipline: 'UI',
          executionType: 'Automated (Playwright)',
          status: ok ? 'Passed' : 'Failed',
          durationMs: Date.now() - t0,
          error: ok
            ? undefined
            : `textLen=${metrics.textLen}, overflow=${overflow} (${metrics.scrollWidth}>${metrics.innerWidth}), errors=${errors.join(' | ')}`,
          severity: ok ? undefined : 'High',
          screenshot,
          affectedFiles: ['src/App.tsx'],
          lastRunAt: now,
        });
      } catch (e) {
        results.push({
          id: `pw-role-${r.role}`,
          name: `Playwright portal render & layout check for ${r.label} (${r.route})`,
          module: r.module,
          role: r.role,
          discipline: 'UI',
          executionType: 'Automated (Playwright)',
          status: 'Blocked',
          durationMs: Date.now() - t0,
          error: e?.message || 'Navigation error',
          severity: 'High',
          affectedFiles: ['src/App.tsx'],
          lastRunAt: now,
        });
      } finally {
        await ctx.close();
      }
    }

    // 4. Functional: Admin opens /admin/qa-centre and sees KPIs
    {
      const t0 = Date.now();
      const { ctx, page, errors } = await openContext(browser, 'admin');
      await page.goto(`${BASE}/admin/qa-centre`, { waitUntil: 'networkidle', timeout: 20000 });
      await page.waitForSelector('text=QA Testing Centre', { timeout: 10000 });
      const body = (await page.textContent('body')) || '';
      const ok = body.includes('QA Testing Centre') && body.includes('Passed') && body.includes('Untested') && errors.length === 0;
      results.push({
        id: 'pw-func-qa-centre',
        name: 'Functional: Admin opens /admin/qa-centre and renders live QA dashboard',
        module: 'QA Testing Centre',
        role: 'admin',
        discipline: 'Functional',
        executionType: 'Automated (Playwright)',
        status: ok ? 'Passed' : 'Failed',
        durationMs: Date.now() - t0,
        error: ok ? undefined : `QA Centre render check failed: ${errors.join(' | ')}`,
        severity: ok ? undefined : 'High',
        affectedFiles: ['src/pages/admin/QATestingCenter.tsx'],
        lastRunAt: now,
      });
      await ctx.close();
    }

    // 5. UI & Functional: Numeric inputs hide spinners and allow free typing & clearing in browser
    {
      const t0 = Date.now();
      const { ctx, page, errors } = await openContext(browser, 'admin');
      await page.goto(`${BASE}/admin/naac/settings`, { waitUntil: 'networkidle', timeout: 20000 });
      const numInput = page.locator('input[type="number"]').first();
      await numInput.waitFor({ state: 'visible', timeout: 10000 });
      const appearance = await numInput.evaluate((el) => getComputedStyle(el).appearance || getComputedStyle(el).MozAppearance);
      await numInput.fill('');
      const clearedVal = await numInput.inputValue();
      await numInput.fill('82');
      const typedVal = await numInput.inputValue();
      const ok = clearedVal === '' && typedVal === '82' && errors.length === 0 && appearance === 'textfield';
      results.push({
        id: 'pw-ui-numeric-inputs',
        name: 'UI: Numeric inputs hide spinner arrows and allow free typing & clearing',
        module: 'Settings & Profile (20 Roles)',
        role: 'admin',
        discipline: 'UI',
        executionType: 'Automated (Playwright)',
        status: ok ? 'Passed' : 'Failed',
        durationMs: Date.now() - t0,
        error: ok ? undefined : `appearance=${appearance}, cleared="${clearedVal}", typed="${typedVal}", errors=${errors.join(' | ')}`,
        severity: ok ? undefined : 'Medium',
        affectedFiles: ['src/index.css', 'src/components/ui/input.tsx'],
        lastRunAt: now,
      });
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(DIST, { recursive: true, force: true });
  }

  fs.writeFileSync(path.join(REPORTS_DIR, 'playwright-raw.json'), JSON.stringify({ generatedAt: now, results }, null, 2));
  const failed = results.filter((r) => r.status !== 'Passed').length;
  console.log(`Playwright QA Suite: ${results.length - failed}/${results.length} passed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
