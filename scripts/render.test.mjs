import { expect, it, vi } from 'vitest';
import { configureRender } from './render.mjs';

const database = 'postgresql://test:synthetic@db.invalid:5432/postgres';
const passwords = JSON.stringify({ director: 'synthetic-only' });
const params = { OPSDESK_DATABASE_URL: database, OPSDESK_PASSWORDS: passwords };

it('leaves local startup untouched', () => {
  const read = vi.fn();
  const env = {};
  configureRender(env, read);
  expect(read).not.toHaveBeenCalled();
  expect(env).toEqual({});
});

it('loads only known settings from a Render secret file and protects the login', () => {
  const env = { RENDER: 'true', PORT: '10234', OPSDESK_DEMO: '1' };
  const read = vi.fn(() =>
    [
      'OPSDESK_DATABASE_URL=' + database,
      'OPSDESK_PASSWORDS=' + passwords,
      'OPSDESK_SEED_DEMO=1',
      'NODE_OPTIONS=ignored',
      'PORT=3000',
    ].join('\n'),
  );
  configureRender(env, read);
  expect(read).toHaveBeenCalledWith('/etc/secrets/.env', 'utf8');
  expect(env).toMatchObject({
    ...params,
    NODE_ENV: 'production',
    OPSDESK_HOST: '0.0.0.0',
    OPSDESK_PORT: '10234',
    OPSDESK_HTTPS: '1',
    OPSDESK_DEMO: '0',
    OPSDESK_SEED_DEMO: '1',
  });
  expect(env).not.toHaveProperty('NODE_OPTIONS');
});

it('prefers dashboard variables and works without a secret file', () => {
  const env = { RENDER: 'true', ...params };
  configureRender(env, () => {
    throw Object.assign(new Error(), { code: 'ENOENT' });
  });
  expect(env).toMatchObject(params);
  configureRender(env, () => 'OPSDESK_DATABASE_URL=ignored');
  expect(env).toMatchObject(params);
});

it.each([
  [{}, 'OPSDESK_DATABASE_URL'],
  [
    { ...params, OPSDESK_DATABASE_URL: 'postgresql://test:@db.invalid/postgres' },
    'OPSDESK_DATABASE_URL',
  ],
  [{ ...params, OPSDESK_DATABASE_URL: 'bad-input' }, 'OPSDESK_DATABASE_URL'],
  [{ OPSDESK_DATABASE_URL: database }, 'OPSDESK_PASSWORDS'],
  [{ ...params, OPSDESK_PASSWORDS: 'invalid-json' }, 'OPSDESK_PASSWORDS'],
  [{ ...params, OPSDESK_PASSWORDS: '{}' }, 'OPSDESK_PASSWORDS'],
])('stops safely on invalid Render configuration %#', (values, name) => {
  expect(() => configureRender({ RENDER: 'true', ...values }, () => '')).toThrow(
    new Error('RENDER_CONFIG_REQUIRED: ' + name),
  );
});
