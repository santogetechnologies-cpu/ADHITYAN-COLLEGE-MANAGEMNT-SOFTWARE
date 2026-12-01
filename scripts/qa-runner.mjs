import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const REPORTS_DIR = path.join(ROOT, 'public', 'qa-reports');
fs.mkdirSync(REPORTS_DIR, { recursive: true });

const MANUAL_CASES = [
  {
    id: 'manual-ui-mobile-overflow',
    name: 'Verify responsive mobile drawer & zero horizontal clipping on physical devices',
    module: 'Executive Overview',
    role: 'admin',
    discipline: 'UI',
    executionType: 'Manual',
    status: 'Untested',
    affectedFiles: ['src/components/admin/AdminLayout.tsx', 'src/components/admin/navigation/AdminSidebar.tsx'],
  },
  {
    id: 'manual-func-principal-approvals',
    name: 'End-to-end Principal Desk approval syncs to HOD & Faculty portals',
    module: 'Principal Academic Desk',
    role: 'principal',
    discipline: 'Functional',
    executionType: 'Manual',
    status: 'Untested',
    affectedFiles: ['src/pages/admin/PrincipalDashboard.tsx'],
  },
  {
    id: 'manual-db-naac-storage',
    name: 'Upload real PDF evidence to private naac-evidence bucket & verify 120s signed URL',
    module: 'NAAC Accreditation Suite',
    role: 'naac_coordinator',
    discipline: 'Database',
    executionType: 'Manual',
    status: 'Untested',
    affectedFiles: ['src/services/naacService.ts', 'src/pages/naac/Repository.tsx'],
  },
  {
    id: 'manual-sec-rls-cross-tenant',
    name: 'Verify student/parent JWT cannot mutate other students records via REST API',
    module: 'Settings & Profile (20 Roles)',
    role: 'student',
    discipline: 'Security',
    executionType: 'Manual',
    status: 'Untested',
    affectedFiles: ['supabase/migrations/202601010025_policies_part_3.sql'],
  },
  {
    id: 'manual-int-razorpay-webhook',
    name: 'Verify Razorpay test-mode payment webhook updates student_fees ledger',
    module: 'Integrations & Data Centre',
    role: 'finance_manager',
    discipline: 'Integration',
    executionType: 'Manual',
    status: 'Untested',
    affectedFiles: ['src/pages/Integrations.tsx'],
  },
  {
    id: 'manual-perf-large-table',
    name: 'Benchmark User Accounts & Data Centre table filtering with 1,000+ rows',
    module: 'User Accounts & Roles',
    role: 'admin',
    discipline: 'Performance',
    executionType: 'Manual',
    status: 'Untested',
    affectedFiles: ['src/pages/admin/UserManagement.tsx'],
  },
];

const tStart = Date.now();
const vitestOut = path.join(REPORTS_DIR, 'vitest-raw.json');
let vitestTests = [];
let vitestStart = Date.now();
try {
  execSync(`npx vitest run --reporter=json --outputFile "${vitestOut}"`, { cwd: ROOT, stdio: 'inherit' });
} catch {
  // Even if a test fails, Vitest writes vitest-raw.json
}
const vitestDuration = Date.now() - vitestStart;
if (fs.existsSync(vitestOut)) {
  const raw = JSON.parse(fs.readFileSync(vitestOut, 'utf8'));
  const now = new Date().toISOString();
  for (const suite of raw.testResults || []) {
    const file = path.relative(ROOT, suite.name || '').replace(/\\/g, '/');
    const assertions = suite.assertionResults || [];
    if (assertions.length === 0 && suite.status === 'failed') {
      vitestTests.push({
        id: `vitest-suite-${file}`.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 80),
        name: `Suite startup failed: ${file}`,
        module: file.includes('naac') ? 'NAAC Accreditation Suite' : 'QA Testing Centre',
        role: 'admin',
        discipline: 'Functional',
        executionType: 'Automated (Vitest/RTL)',
        status: 'Failed',
        durationMs: 0,
        error: (suite.message || 'Suite failed to load').slice(0, 400),
        severity: 'Critical',
        affectedFiles: [file],
        lastRunAt: now,
      });
      continue;
    }
    for (const a of assertions) {
      const ok = a.status === 'passed';
      vitestTests.push({
        id: `vitest-${file}-${a.title}`.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 80),
        name: a.fullName || a.title,
        module: file.includes('naac') ? 'NAAC Accreditation Suite' : 'QA Testing Centre',
        role: 'admin',
        discipline: file.includes('Component') ? 'UI' : 'Functional',
        executionType: 'Automated (Vitest/RTL)',
        status: ok ? 'Passed' : a.status === 'pending' ? 'Untested' : 'Failed',
        durationMs: Math.round(a.duration || 0),
        error: ok ? undefined : (a.failureMessages || []).join('\n').slice(0, 400),
        severity: ok ? undefined : 'High',
        affectedFiles: [file],
        lastRunAt: now,
      });
    }
  }
}

const pwStart = Date.now();
try {
  execSync('node tests/e2e/qa-erp-suite.mjs', { cwd: ROOT, stdio: 'inherit' });
} catch {
  // Playwright suite writes playwright-raw.json before exiting if possible
}
const pwDuration = Date.now() - pwStart;
const pwOut = path.join(REPORTS_DIR, 'playwright-raw.json');
const pwTests = fs.existsSync(pwOut) ? JSON.parse(fs.readFileSync(pwOut, 'utf8')).results || [] : [];

const allTests = [...vitestTests, ...pwTests, ...MANUAL_CASES];
const passed = allTests.filter((t) => t.status === 'Passed').length;
const failed = allTests.filter((t) => t.status === 'Failed').length;
const blocked = allTests.filter((t) => t.status === 'Blocked').length;
const untested = allTests.filter((t) => t.status === 'Untested').length;

const now = new Date().toISOString();
const summary = {
  runId: `run-${Date.now()}`,
  timestamp: now,
  source: 'automated-cli',
  total: allTests.length,
  passed,
  failed,
  blocked,
  untested,
  durationMs: Date.now() - tStart,
  suites: {
    vitest: {
      passed: vitestTests.filter((t) => t.status === 'Passed').length,
      failed: vitestTests.filter((t) => t.status === 'Failed').length,
      total: vitestTests.length,
      durationMs: vitestDuration,
    },
    playwright: {
      passed: pwTests.filter((t) => t.status === 'Passed').length,
      failed: pwTests.filter((t) => t.status === 'Failed').length,
      blocked: pwTests.filter((t) => t.status === 'Blocked').length,
      total: pwTests.length,
      durationMs: pwDuration,
    },
  },
};

const payload = {
  generatedAt: now,
  environment: {
    isolationMode: 'Isolated Test Accounts & Mocked Backend (Zero Production Writes)',
  },
  summary,
  tests: [...vitestTests, ...pwTests],
};

fs.writeFileSync(path.join(REPORTS_DIR, 'latest.json'), JSON.stringify(payload, null, 2));

const historyPath = path.join(REPORTS_DIR, 'history.json');
const history = fs.existsSync(historyPath) ? JSON.parse(fs.readFileSync(historyPath, 'utf8')) : [];
history.unshift(summary);
fs.writeFileSync(path.join(REPORTS_DIR, 'history.json'), JSON.stringify(history.slice(0, 25), null, 2));

console.log(`QA Summary -> Total: ${allTests.length} | Passed: ${passed} | Failed: ${failed} | Blocked: ${blocked} | Untested (Manual): ${untested}`);
