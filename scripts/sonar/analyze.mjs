#!/usr/bin/env node
/**
 * Runs the SonarQube analysis of the frontend and checks it against:
 *
 * 1. the server's default quality gate ("Sonar way"), untouched; and
 * 2. the study goals: line and branch coverage >= 95%, maintainability,
 *    reliability and security rated A, at most 5 code smells per 100 lines of
 *    code and a technical debt ratio of at most 5% (the A limit).
 *
 * Cognitive and cyclomatic complexity are reported (totals and the most complex
 * files). Run `pnpm test:coverage` first: the scanner reads `coverage/lcov.info`.
 *
 *   pnpm sonar                 # local SonarQube on http://localhost:9100
 *   pnpm sonar --report-only   # never fail, just report
 *
 *   # CI, so "Sonar way" judges the PR's new code (see .github/workflows/sonar.yml):
 *   node scripts/sonar/analyze.mjs --baseline --root=../base --version=<sha> --date=<iso>
 *   node scripts/sonar/analyze.mjs --version=<sha>
 *
 * Environment: SONAR_HOST_URL, SONAR_TOKEN (or SONAR_ADMIN_PASSWORD, used to
 * bootstrap a fresh server: the default admin password is replaced and a token
 * generated), SONAR_SCANNER_IMAGE.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const REPO = path.resolve(import.meta.dirname, '..', '..');

/** `--name=value` command line option. */
const option = (name) =>
  process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);

/** Checkout to analyze: this repository, or another one (the PR base in CI). */
const ROOT = path.resolve(option('root') ?? REPO);
/**
 * `--baseline`: analyze `--root` as the starting point only (no coverage, no
 * goals), dated `--date`, so the next analysis compares its new code with it.
 */
const BASELINE = process.argv.includes('--baseline');
const HOST = (process.env.SONAR_HOST_URL ?? 'http://localhost:9100').replace(/\/$/, '');
const PROJECT = 'missionapp-frontend';
const ADMIN_PASSWORD = process.env.SONAR_ADMIN_PASSWORD ?? 'MissionApp@Sonar2026';
const SCANNER_IMAGE = process.env.SONAR_SCANNER_IMAGE ?? 'sonarsource/sonar-scanner-cli:latest';
const REPORT_ONLY = process.argv.includes('--report-only');
const OUT_DIR = path.join(ROOT, 'coverage');

/** Study goals (thresholds) checked on top of the default quality gate. */
export const GOALS = {
  lineCoverage: 95,
  branchCoverage: 95,
  /** Code smells per 100 lines of code. */
  codeSmellDensity: 5,
  /** Technical debt ratio, %; 5% is the upper limit of the A maintainability rating. */
  debtRatio: 5,
};

const RATING = { 1: 'A', 2: 'B', 3: 'C', 4: 'D', 5: 'E' };

async function api(pathname, { method = 'GET', token, auth, body } = {}, attempt = 1) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (auth) headers.Authorization = `Basic ${Buffer.from(auth).toString('base64')}`;
  if (body) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  let response;
  try {
    response = await fetch(`${HOST}${pathname}`, {
      method,
      headers,
      body: body ? new URLSearchParams(body) : undefined,
    });
  } catch (error) {
    // The server may close an idle keep-alive connection: retry a few times.
    if (attempt >= 5) throw error;
    await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
    return api(pathname, { method, token, auth, body }, attempt + 1);
  }
  const text = await response.text();
  if (!response.ok) {
    const error = new Error(`${method} ${pathname} → ${response.status} ${text.slice(0, 300)}`);
    error.status = response.status;
    throw error;
  }
  return text ? JSON.parse(text) : {};
}

async function waitForServer() {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const { status } = await api('/api/system/status');
      if (status === 'UP') return;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  throw new Error(`SonarQube at ${HOST} did not come up`);
}

/** A token from the environment, or one generated for the admin of a local/CI server. */
async function obtainToken() {
  if (process.env.SONAR_TOKEN) return process.env.SONAR_TOKEN;

  let auth = `admin:${ADMIN_PASSWORD}`;
  try {
    const { valid } = await api('/api/authentication/validate', { auth });
    if (!valid) throw new Error('invalid');
  } catch {
    // Fresh server: replace the default password first.
    await api('/api/users/change_password', {
      method: 'POST',
      auth: 'admin:admin',
      body: { login: 'admin', previousPassword: 'admin', password: ADMIN_PASSWORD },
    });
    auth = `admin:${ADMIN_PASSWORD}`;
  }
  const { token } = await api('/api/user_tokens/generate', {
    method: 'POST',
    auth,
    body: { name: `analyze-${Date.now()}` },
  });
  return token;
}

function runScanner(token) {
  const args = [
    'run',
    '--rm',
    '--network',
    'host',
    '-e',
    `SONAR_HOST_URL=${HOST}`,
    // Passed by name, so the token never shows in the command line or its errors.
    '-e',
    'SONAR_TOKEN',
    // A writable home for the scanner cache whatever the user id (CI runs as 1001).
    '-e',
    'SONAR_USER_HOME=/usr/src/.sonar-cache',
    '-v',
    `${ROOT}:/usr/src`,
    // The settings of this repository, also for a checkout that has none (the PR base).
    '-v',
    `${path.join(REPO, 'sonar-project.properties')}:/sonar-project.properties:ro`,
    '-w',
    '/usr/src',
  ];
  // Keep the files the scanner writes owned by the current user.
  if (typeof process.getuid === 'function')
    args.push('--user', `${process.getuid()}:${process.getgid()}`);
  args.push(
    SCANNER_IMAGE,
    '-Dproject.settings=/sonar-project.properties',
    '-Dsonar.working.directory=/usr/src/.scannerwork'
  );
  if (option('version')) args.push(`-Dsonar.projectVersion=${option('version')}`);
  if (option('date')) args.push(`-Dsonar.projectDate=${option('date')}`);
  // The baseline is an exported tree (no .git): it needs no blame.
  if (BASELINE) args.push('-Dsonar.scm.disabled=true');
  execFileSync('docker', args, { stdio: 'inherit', env: { ...process.env, SONAR_TOKEN: token } });
}

async function waitForAnalysis(token) {
  const report = readFileSync(path.join(ROOT, '.scannerwork', 'report-task.txt'), 'utf8');
  const taskId = /ceTaskId=(.+)/.exec(report)?.[1]?.trim();
  if (!taskId) throw new Error('No ceTaskId in .scannerwork/report-task.txt');
  for (let attempt = 0; attempt < 240; attempt += 1) {
    const { task } = await api(`/api/ce/task?id=${taskId}`, { token });
    if (task.status === 'SUCCESS') return;
    if (['FAILED', 'CANCELED'].includes(task.status)) {
      throw new Error(`Analysis ${task.status}: ${task.errorMessage ?? ''}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  throw new Error('Analysis did not finish in time');
}

const METRICS = [
  'ncloc',
  'coverage',
  'line_coverage',
  'branch_coverage',
  'lines_to_cover',
  'uncovered_lines',
  'conditions_to_cover',
  'uncovered_conditions',
  'code_smells',
  'bugs',
  'vulnerabilities',
  'security_hotspots',
  'sqale_rating',
  'reliability_rating',
  'security_rating',
  'software_quality_maintainability_rating',
  'software_quality_reliability_rating',
  'software_quality_security_rating',
  'software_quality_maintainability_issues',
  'sqale_debt_ratio',
  'sqale_index',
  'cognitive_complexity',
  'complexity',
  'duplicated_lines_density',
];

async function measures(token) {
  const { component } = await api(
    `/api/measures/component?component=${PROJECT}&metricKeys=${METRICS.join(',')}`,
    { token }
  );
  return Object.fromEntries(component.measures.map((m) => [m.metric, Number(m.value)]));
}

async function mostComplexFiles(token, metric) {
  const { components } = await api(
    `/api/measures/component_tree?component=${PROJECT}&qualifiers=FIL&metricKeys=cognitive_complexity,complexity&s=metric&metricSort=${metric}&asc=false&ps=10`,
    { token }
  );
  return components.map((c) => ({
    file: c.path,
    ...Object.fromEntries(c.measures.map((m) => [m.metric, Number(m.value)])),
  }));
}

async function allIssues(token) {
  const issues = [];
  for (let page = 1; page <= 20; page += 1) {
    const result = await api(
      `/api/issues/search?componentKeys=${PROJECT}&resolved=false&ps=500&p=${page}`,
      { token }
    );
    issues.push(...result.issues);
    if (page * 500 >= result.paging.total) break;
  }
  return issues;
}

/** Old (Standard Experience) rating key first, then the MQR mode one. */
const rating = (m, standard, mqr) => m[standard] ?? m[mqr];

function evaluate(m, gate) {
  const smellCount = m.code_smells ?? m.software_quality_maintainability_issues ?? 0;
  const smellDensity = m.ncloc ? (smellCount / m.ncloc) * 100 : 0;
  const checks = [
    ['Quality gate "Sonar way"', gate.status, gate.status === 'OK'],
    [
      'Line coverage ≥ 95%',
      `${m.line_coverage ?? 0}%`,
      (m.line_coverage ?? 0) >= GOALS.lineCoverage,
    ],
    [
      'Branch coverage ≥ 95%',
      `${m.branch_coverage ?? 0}%`,
      (m.branch_coverage ?? 0) >= GOALS.branchCoverage,
    ],
    ...[
      ['Maintainability', rating(m, 'sqale_rating', 'software_quality_maintainability_rating')],
      ['Reliability', rating(m, 'reliability_rating', 'software_quality_reliability_rating')],
      ['Security', rating(m, 'security_rating', 'software_quality_security_rating')],
    ].map(([name, value]) => [`${name} rating A`, RATING[value] ?? value, value === 1]),
    [
      'Code smells ≤ 5 per 100 lines',
      `${smellDensity.toFixed(2)} (${smellCount} / ${m.ncloc} lines)`,
      smellDensity <= GOALS.codeSmellDensity,
    ],
    [
      'Debt ratio ≤ 5%',
      `${m.sqale_debt_ratio ?? 0}%`,
      (m.sqale_debt_ratio ?? 0) <= GOALS.debtRatio,
    ],
  ];
  return { checks, smellDensity };
}

function markdown(m, checks, gate, complex) {
  const lines = [
    '# SonarQube — MissionApp Frontend',
    '',
    `Server: ${HOST} · project \`${PROJECT}\``,
    '',
    '| Goal | Value | Status |',
    '|---|---|---|',
    ...checks.map(([name, value, ok]) => `| ${name} | ${value} | ${ok ? '✅' : '❌'} |`),
    '',
    '## Complexity',
    '',
    `Cognitive complexity: **${m.cognitive_complexity}** · cyclomatic complexity: **${m.complexity}** · lines of code: ${m.ncloc}`,
    '',
    '| Most complex files (cognitive) | Cognitive | Cyclomatic |',
    '|---|---|---|',
    ...complex.map((c) => `| ${c.file} | ${c.cognitive_complexity} | ${c.complexity} |`),
    '',
    '## Other measures',
    '',
    `Bugs: ${m.bugs ?? '-'} · vulnerabilities: ${m.vulnerabilities ?? '-'} · security hotspots: ${m.security_hotspots ?? '-'} · duplicated lines: ${m.duplicated_lines_density ?? '-'}%`,
    '',
    '## Quality gate conditions',
    '',
    '| Metric | Comparator | Threshold | Actual | Status |',
    '|---|---|---|---|---|',
    ...(gate.conditions ?? []).map(
      (c) =>
        `| ${c.metricKey} | ${c.comparator} | ${c.errorThreshold} | ${c.actualValue ?? '-'} | ${c.status} |`
    ),
    '',
  ];
  return lines.join('\n');
}

async function main() {
  if (!BASELINE && !existsSync(path.join(ROOT, 'coverage', 'lcov.info'))) {
    throw new Error('coverage/lcov.info is missing: run `pnpm test:coverage` first');
  }
  await waitForServer();
  const token = await obtainToken();
  runScanner(token);
  await waitForAnalysis(token);
  if (BASELINE) {
    console.log(`Baseline analyzed (${option('version') ?? 'no version'}).`);
    return;
  }

  const m = await measures(token);
  const { projectStatus: gate } = await api(
    `/api/qualitygates/project_status?projectKey=${PROJECT}`,
    { token }
  );
  const complex = await mostComplexFiles(token, 'cognitive_complexity');
  const issues = await allIssues(token);
  const { checks } = evaluate(m, gate);

  mkdirSync(OUT_DIR, { recursive: true });
  const report = markdown(m, checks, gate, complex);
  writeFileSync(path.join(OUT_DIR, 'sonar-report.md'), report);
  writeFileSync(
    path.join(OUT_DIR, 'sonar-report.json'),
    JSON.stringify({ measures: m, gate, complex, checks, issues }, null, 2)
  );
  console.log(`\n${report}`);
  console.log(`Open issues: ${issues.length} (details in coverage/sonar-report.json)`);
  if (process.env.GITHUB_STEP_SUMMARY)
    writeFileSync(process.env.GITHUB_STEP_SUMMARY, report, { flag: 'a' });

  const failed = checks.filter(([, , ok]) => !ok);
  if (failed.length && !REPORT_ONLY) {
    console.error(`\n${failed.length} goal(s) not met: ${failed.map(([name]) => name).join('; ')}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
