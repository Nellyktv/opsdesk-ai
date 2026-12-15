import { execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { strict as assert } from 'node:assert';
export const verifyN8n = async (env, dir) => {
  const port = env.OPSDESK_PORT;
  const base = 'http://127.0.0.1:' + port + '/api/';
  let cookie = '';
  const req = async (path, data) => {
    const res = await fetch(base + path, {
      method: data ? 'POST' : 'GET',
      headers: { cookie, 'Content-Type': 'application/json', 'X-Opsdesk': '1' },
      body: data ? JSON.stringify(data) : undefined,
    });
    assert.equal(res.status, 200);
    if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    return res.json();
  };
  for (let i = 0; i < 80; i++) {
    if ((await fetch(base + 'auth/config').catch(() => undefined))?.ok) break;
    await delay(200);
  }
  await req('auth/login', { user: 'accountant' });
  const [shop] = await req('runs');
  const run = await req('runs/' + shop.id);
  const ticket = run.rows.find((r) => r.ticket?.state === 'new' && !r.ticket.team).ticket;
  await req('cases/' + ticket.id + '/actions', {
    revision: ticket.revision,
    action: 'assign',
    team: 'finance',
  });
  const file = join(dir, 'workflow.json');
  const credentials = join(dir, 'temporary.json');
  const workflow = JSON.parse(
    readFileSync('n8n/notifications.json', 'utf8').replaceAll(':3210/', ':' + port + '/'),
  );
  workflow.id = 'OpsDeskTestFlow';
  writeFileSync(file, JSON.stringify(workflow));
  writeFileSync(
    credentials,
    JSON.stringify([
      {
        id: 'OpsDeskLocalAuth',
        name: 'OpsDesk API',
        type: 'httpHeaderAuth',
        data: { name: 'Authorization', value: 'Bearer ' + env.OPSDESK_WORKFLOW_TOKEN },
      },
    ]),
    { mode: 0o600 },
  );
  const cli = (...args) =>
    execFileSync(process.env.OPSDESK_N8N_BIN ?? 'n8n', args, {
      cwd: dir,
      stdio: 'inherit',
      timeout: 85000,
      env: {
        PATH: process.env.PATH,
        HOME: dir,
        N8N_USER_FOLDER: dir,
        N8N_DIAGNOSTICS_ENABLED: 'false',
        N8N_VERSION_NOTIFICATIONS_ENABLED: 'false',
        DB_TYPE: 'postgresdb',
        DB_POSTGRESDB_DATABASE: 'automation',
        DB_POSTGRESDB_HOST: new URL(env.OPSDESK_DATABASE_URL).searchParams.get('host'),
        DB_POSTGRESDB_USER: 'opsdesk',
        N8N_LOG_LEVEL: 'warn',
        N8N_RUNNERS_BROKER_PORT: '5689',
        N8N_RUNNERS_ENABLED: 'false',
      },
    });
  cli('import:credentials', '--input=' + credentials);
  cli('import:workflow', '--input=' + file);
  cli('execute', '--id=' + workflow.id);
  const notice = (await req('notices')).find((event) => event.ticketId === ticket.id);
  assert.equal(notice.state, 'sent');
  console.log('PASS n8n: queue → receipt → acknowledgement');
};
