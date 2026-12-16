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
  ['OPSDESK_DATABASE_URL=' + database, 'OPSDESK_PASSWORDS=' + passwords],
  [' "' + database + '" ', "'" + passwords + "'"],
  ['OPSDESK_DATABASE_URL = "' + database + '"', 'OPSDESK_PASSWORDS = ' + passwords],
])('accepts a pasted assignment or quoted value %#', (url, roles) => {
  const env = { RENDER: 'true', OPSDESK_DATABASE_URL: url, OPSDESK_PASSWORDS: roles };
  configureRender(env, () => '');
  expect(env).toMatchObject(params);
});

it.each([
  [undefined, 'missing'],
  ['', 'empty'],
  ['https://project.invalid', 'protocol'],
  ['bad-input', 'protocol'],
  ['postgresql://test:synthetic#bad@db.invalid/postgres', 'format'],
  ['postgresql://test:synthetic?bad@db.invalid/postgres', 'format'],
  ['postgresql://db.invalid/postgres', 'username'],
  ['postgresql://test:@db.invalid/postgres', 'password'],
  ['postgresql://test:[YOUR-PASSWORD]@db.invalid/postgres', 'password'],
  [database + '\nOTHER=synthetic', 'multiline'],
])('rejects invalid database input without disclosing values %#', (input, reason) => {
  const env = { ...params, RENDER: 'true', OPSDESK_DATABASE_URL: input };
  expect(() => configureRender(env, () => '')).toThrow(
    new Error('RENDER_CONFIG_REQUIRED: OPSDESK_DATABASE_URL [' + reason + ':environment]'),
  );
});

it('identifies an invalid file setting without logging its value', () => {
  expect(() =>
    configureRender(
      { RENDER: 'true', OPSDESK_PASSWORDS: passwords },
      () => 'OPSDESK_DATABASE_URL=bad-input',
    ),
  ).toThrow(new Error('RENDER_CONFIG_REQUIRED: OPSDESK_DATABASE_URL [protocol:file]'));
});

it('reports all missing values in one deployment', () => {
  expect(() => configureRender({ RENDER: 'true' }, () => '')).toThrow(
    new Error(
      'RENDER_CONFIG_REQUIRED: OPSDESK_DATABASE_URL [missing:environment], OPSDESK_PASSWORDS [missing:environment]',
    ),
  );
});

it.each([undefined, 'invalid-json', '{}'])('rejects missing or invalid roles %#', (value) => {
  expect(() =>
    configureRender(
      { RENDER: 'true', OPSDESK_DATABASE_URL: database, OPSDESK_PASSWORDS: value },
      () => '',
    ),
  ).toThrow(/RENDER_CONFIG_REQUIRED: OPSDESK_PASSWORDS/);
});

const noPassword = database.replace('synthetic', '');
const fileWith = (url) => () => 'OPSDESK_DATABASE_URL=' + url;

it.each([
  noPassword,
  noPassword.replace(':@', '@'),
  noPassword.replace(':@', ':[YOUR-DATABASE-PASSWORD]@'),
])('uses an exact matching file connection for an incomplete dashboard URL %#', (input) => {
  const env = { RENDER: 'true', ...params, OPSDESK_DATABASE_URL: input };
  configureRender(env, fileWith(database));
  expect(env.OPSDESK_DATABASE_URL).toBe(database);
});

it.each([
  database.replace('db.invalid', 'different.invalid'),
  database.replace('test:', 'other:'),
  database.replace('/postgres', '/other'),
  database.replace('5432', '6543'),
  database + '?sslmode=disable',
  database.replace('synthetic', '[YOUR-PASSWORD]'),
])('does not borrow a secret from a different or incomplete connection %#', (input) => {
  const env = { RENDER: 'true', ...params, OPSDESK_DATABASE_URL: noPassword };
  expect(() => configureRender(env, fileWith(input))).toThrow(
    /OPSDESK_DATABASE_URL \[password:environment\]/,
  );
});

it('encodes a separate raw password once and removes the extra variable from child processes', () => {
  const raw = 'x%20y$&?@:#/+ !';
  const env = {
    RENDER: 'true',
    ...params,
    OPSDESK_DATABASE_URL: noPassword + '?sslmode=require',
    OPSDESK_DATABASE_PASSWORD: raw,
  };
  configureRender(env, fileWith(database));
  const parsed = new URL(env.OPSDESK_DATABASE_URL);
  expect(decodeURIComponent(parsed.password)).toBe(raw);
  expect(parsed.search).toBe('?sslmode=require');
  expect(env).not.toHaveProperty('OPSDESK_DATABASE_PASSWORD');
});

it('keeps a complete dashboard URL and ignores a separate password', () => {
  const env = { RENDER: 'true', ...params, OPSDESK_DATABASE_PASSWORD: 'unused' };
  configureRender(env, fileWith(database.replace('synthetic', 'other')));
  expect(env.OPSDESK_DATABASE_URL).toBe(database);
  expect(env).not.toHaveProperty('OPSDESK_DATABASE_PASSWORD');
});

it('never merges a file password with a different dashboard target', () => {
  const env = { RENDER: 'true', ...params, OPSDESK_DATABASE_URL: noPassword };
  expect(() => configureRender(env, () => 'OPSDESK_DATABASE_PASSWORD=other')).toThrow(
    /password:environment/,
  );
});

it('supports a separate password in the same secret file', () => {
  const env = { RENDER: 'true', OPSDESK_PASSWORDS: passwords };
  configureRender(
    env,
    () => 'OPSDESK_DATABASE_URL=' + noPassword + '\nOPSDESK_DATABASE_PASSWORD=synthetic',
  );
  expect(env.OPSDESK_DATABASE_URL).toBe(database);
});
