// Runs every scripts/verify-*.mjs suite and exits non-zero if any fails (`npm test`).
// New verify-*.mjs files are picked up automatically.
//
// Suites never see a real database: DATABASE_URL is blanked and local data goes to a temp folder.
// verify-storage-remediation needs a fresh, disposable Postgres in HOOPDUEL_PG_TEST_URL
// (loopback host, database name starting with "hoopduel_audit"). Without it the suite is
// skipped locally and fails in CI.

import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const TIMEOUT_MS = 5 * 60_000;
// Fixed test ports stay below 32768. Linux gives higher ones to outgoing connections, so a suite
// could find its port already taken by the live suite's sockets.
const LIVE_PORT = 21991;
const LIVE = 'verify-live-remediation.mjs';
const STORAGE = 'verify-storage-remediation.mjs';

const { HOOPDUEL_PG_TEST_URL: pgTestUrl, ...inherited } = process.env;
const dataDir = await mkdtemp(join(tmpdir(), 'hoopduel-checks-'));
const envFor = (name) => ({
  ...inherited,
  DATABASE_URL: '',
  SUPABASE_DB_URL: '',
  HOOPDUEL_LOCAL_DATA_FILE: join(dataDir, `${name}.json`),
});

function start(args, env) {
  const child = spawn(process.execPath, args, { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const proc = { child, output: '' };
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => (proc.output += d));
  proc.exit = new Promise((resolve) => {
    child.once('error', (error) => { proc.output += String(error); resolve(1); });
    child.once('exit', (code) => resolve(code ?? 1));
  });
  return proc;
}

const results = [];
function report(name, status, startedAt, output = '') {
  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
  results.push({ name, status });
  console.log(`${status.padEnd(4)} ${name} (${seconds}s)`);
  if (status === 'FAIL') console.log(output.trimEnd().replace(/^/gm, '     '));
}

async function runSuite(name, { args = [], env = {} } = {}) {
  const startedAt = Date.now();
  const proc = start([join('scripts', name), ...args], { ...envFor(name), ...env });
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; proc.child.kill('SIGKILL'); }, TIMEOUT_MS);
  const code = await proc.exit;
  clearTimeout(timer);
  if (timedOut) proc.output += `\nTimed out after ${TIMEOUT_MS / 1000}s`;
  report(name, code === 0 ? 'PASS' : 'FAIL', startedAt, proc.output);
}

// This suite drives an already running server, so start an isolated one for it.
async function runLiveSuite() {
  const startedAt = Date.now();
  const origin = `http://127.0.0.1:${LIVE_PORT}`;
  const server = start(['server/index.js'], { ...envFor('live-server'), PORT: String(LIVE_PORT) });
  try {
    let up = false;
    while (!up && server.child.exitCode === null && Date.now() - startedAt < 20_000) {
      up = await fetch(`${origin}/api/health`).then((r) => r.ok, () => false);
      if (!up) await new Promise((r) => setTimeout(r, 100));
    }
    if (!up) return report(LIVE, 'FAIL', startedAt, `Server did not start\n${server.output}`);
    await runSuite(LIVE, { args: [origin] });
  } finally {
    server.child.kill();
    await server.exit;
  }
}

async function runStorageSuite() {
  if (pgTestUrl) return runSuite(STORAGE, { env: { HOOPDUEL_PG_TEST_URL: pgTestUrl } });
  report(STORAGE, process.env.CI ? 'FAIL' : 'SKIP', Date.now(), 'HOOPDUEL_PG_TEST_URL is not set');
  console.log('     Needs a disposable Postgres in HOOPDUEL_PG_TEST_URL.');
}

const suites = readdirSync(join(root, 'scripts'))
  .filter((f) => /^verify-.*\.mjs$/.test(f) && f !== LIVE && f !== STORAGE)
  .sort();

try {
  // Several suites share fixed ports, so they run one at a time. The live suite mostly
  // waits on game timers and has its own port, so it runs alongside them.
  await Promise.all([
    runLiveSuite(),
    (async () => {
      for (const name of suites) await runSuite(name);
      await runStorageSuite();
    })(),
  ]);
} finally {
  await rm(dataDir, { recursive: true, force: true });
}

const count = (status) => results.filter((r) => r.status === status).length;
console.log(`\n${count('PASS')} passed, ${count('FAIL')} failed, ${count('SKIP')} skipped`);
process.exitCode = count('FAIL') ? 1 : 0;
