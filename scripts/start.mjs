import { randomUUID } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { parseEnv } from 'node:util';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { configureRender } from './render.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
const checkFlash = process.argv[2] === 'eval-deepseek';
const mode = checkFlash ? 'eval' : (process.argv[2] ?? 'app');
const isTest = ['test', 'browser', 'eval', 'workflow'].includes(mode);
const env = { ...process.env };
if (!isTest) configureRender(env);
const keySource = resolve('.opsdesk/deepseek-source');
const localKey = () => {
  if (env.NODE_ENV === 'production' || !existsSync(keySource)) return;
  const path = readFileSync(keySource, 'utf8').trim();
  if (!path || !existsSync(path)) return;
  return parseEnv(readFileSync(path, 'utf8')).DEEPSEEK_API_KEY?.trim();
};
const key = checkFlash || !isTest ? env.DEEPSEEK_API_KEY?.trim() || localKey() : undefined;
delete env.DEEPSEEK_API_KEY;
if (checkFlash) {
  if (!key) {
    console.error('DEEPSEEK_API_KEY_REQUIRED');
    process.exit(1);
  }
  env.OPSDESK_MODEL = 'deepseek-flash';
} else if (isTest && (mode !== 'eval' || env.OPSDESK_MODEL?.startsWith('deepseek-'))) {
  env.OPSDESK_MODEL = 'rules-only';
}
const tools = '/Applications/Postgres.app/Contents/Versions/latest/bin';
const dir = isTest ? mkdtempSync(join(tmpdir(), 'opsdesk-')) : resolve('.opsdesk');
const data = join(dir, 'pg');
const pg = (name, ...args) =>
  execFileSync(existsSync(join(tools, name)) ? join(tools, name) : name, args, {
    env,
    stdio: 'inherit',
  });
const command = (name, ...args) => execFileSync(name, args, { env, stdio: 'inherit' });
let started = false;
let server;
let stopping = false;
const stop = () => {
  stopping = true;
  server?.kill('SIGTERM');
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
try {
  if (isTest || !env.OPSDESK_DATABASE_URL) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (!existsSync(join(data, 'PG_VERSION')))
      pg(
        'initdb',
        '-D',
        data,
        '-U',
        'opsdesk',
        '--locale=C',
        '-E',
        'UTF8',
        '--auth-local=trust',
        '--auth-host=reject',
        '--no-instructions',
      );
    const socket = mkdtempSync('/tmp/opsdesk-socket-');
    pg(
      'pg_ctl',
      '-D',
      data,
      '-l',
      join(dir, 'postgres.log'),
      '-o',
      "-c listen_addresses='' -k " + socket,
      '-w',
      'start',
    );
    started = true;
    if (mode === 'workflow') pg('createdb', '-U', 'opsdesk', '-h', socket, 'automation');
    env.OPSDESK_DATABASE_URL =
      'postgresql://opsdesk@localhost/postgres?host=' + encodeURIComponent(socket);
  }
  if (isTest) {
    env.OPSDESK_DEMO = '1';
    env.OPSDESK_TEST = '1';
    env.OPSDESK_WORKFLOW_TOKEN = randomUUID();
    env.OPSDESK_DELIVERY = mode === 'browser' ? 'local' : 'manual';
  }
  command('pnpm', '--filter', '@opsdesk/api', 'exec', 'prisma', 'migrate', 'deploy');
  if (mode === 'test')
    command(
      'pnpm',
      '--filter',
      '@opsdesk/api',
      'exec',
      'vitest',
      'run',
      '--maxWorkers=1',
      'src/workflow.test.ts',
    );
  else if (mode === 'eval') {
    if (key) env.DEEPSEEK_API_KEY = key;
    command('pnpm', '--filter', '@opsdesk/api', 'exec', 'tsx', 'src/eval.ts');
  } else {
    if (mode !== 'dev') {
      if (!existsSync('apps/web/dist/index.html')) command('pnpm', 'build');
      env.OPSDESK_STATIC = '1';
    }
    if (mode === 'browser' || mode === 'workflow') env.OPSDESK_PORT = '3291';
    if (key) env.DEEPSEEK_API_KEY = key;
    server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
      cwd: resolve('apps/api'),
      env,
      stdio: 'inherit',
    });
    const done = once(server, 'exit');
    if (mode === 'browser' || mode === 'workflow') {
      try {
        if (mode === 'workflow') await (await import('./check-workflow.mjs')).verifyN8n(env, dir);
        else await import('./browser.mjs');
      } finally {
        stop();
        await done;
      }
    } else {
      const [code] = await done;
      if (code && !stopping) process.exitCode = code;
    }
  }
} finally {
  if (started) pg('pg_ctl', '-D', data, '-m', 'fast', '-w', 'stop');
}
