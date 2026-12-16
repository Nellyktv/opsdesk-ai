import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const readSecretFile = (read) => {
  try {
    return parseEnv(read('/etc/secrets/.env', 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
  }
  throw new Error('RENDER_SECRET_FILE_INVALID');
};

const unquote = (text) => {
  const value = text.trim();
  if (value.length > 1 && ['"', "'"].includes(value[0]) && value.endsWith(value[0]))
    return value.slice(1, -1).trim();
  return value;
};

const normalize = (key, raw) => {
  const value = unquote(raw);
  return value.startsWith(key) && /^\s*=/.test(value.slice(key.length))
    ? unquote(value.slice(value.indexOf('=') + 1))
    : value;
};

const databaseIssue = (value) => {
  if (!/^postgres(ql)?:\/\//i.test(value)) return 'protocol';
  if (!URL.canParse(value) || /\s/.test(value)) return 'format';
  const url = new URL(value);
  if (!url.hostname || url.hash || /@/.test(url.pathname + url.search)) return 'format';
  if (!url.username) return 'username';
  if (!url.password || /^%5BYOUR-(DATABASE-)?PASSWORD%5D$/i.test(url.password)) return 'password';
};

const completeDatabase = (value, env, secret, source) => {
  if (databaseIssue(value) !== 'password') return value;
  const url = new URL(value);
  const password =
    env.OPSDESK_DATABASE_PASSWORD || (source === 'file' && secret.OPSDESK_DATABASE_PASSWORD);
  if (password && !/[\r\n]/.test(password)) {
    url.password = encodeURIComponent(password);
    return url.href;
  }

  // Never send a password taken from a file to a different database or role.
  const fallback = normalize('OPSDESK_DATABASE_URL', secret.OPSDESK_DATABASE_URL ?? '');
  if (source === 'file' || /[\r\n]/.test(fallback) || databaseIssue(fallback)) return value;
  const other = new URL(fallback);
  url.password = '';
  other.password = '';
  return url.href === other.href ? fallback : value;
};

// The Render service can pin the non-secret Session pooler address independently
// of the password. Never transfer credentials from a URL for a different target.
const configurePooler = (env, secret) => {
  const target = env.OPSDESK_SUPABASE_POOLER;
  if (target === undefined) return;
  if (
    !/^(?:postgres|opsdesk_app)\.[a-z0-9]{20}@aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(
      target,
    )
  )
    throw new Error('RENDER_CONFIG_REQUIRED: OPSDESK_SUPABASE_POOLER [format:environment]');

  const endpoint = new URL('postgresql://' + target + ':5432/postgres?sslmode=require');
  if (target.startsWith('opsdesk_app.')) {
    endpoint.searchParams.set('schema', 'opsdesk');
    const appPassword = env.OPSDESK_DATABASE_PASSWORD || secret.OPSDESK_DATABASE_PASSWORD;
    if (!appPassword || /[\r\n]/.test(appPassword))
      throw new Error('RENDER_CONFIG_REQUIRED: OPSDESK_DATABASE_PASSWORD [missing:environment]');
    env.OPSDESK_DATABASE_PASSWORD = appPassword;
    env.OPSDESK_DATABASE_URL = endpoint.href;
    return;
  }
  const raw = env.OPSDESK_DATABASE_URL ?? secret.OPSDESK_DATABASE_URL ?? '';
  const value = normalize('OPSDESK_DATABASE_URL', raw);
  const password = env.OPSDESK_DATABASE_PASSWORD || secret.OPSDESK_DATABASE_PASSWORD;
  if (password) {
    env.OPSDESK_DATABASE_PASSWORD = password;
  } else if (value.includes('://')) {
    if (!/^postgres(ql)?:\/\//i.test(value) || !URL.canParse(value))
      throw new Error('RENDER_CONFIG_REQUIRED: OPSDESK_DATABASE_URL [protocol:environment]');
    const input = new URL(value);
    if (
      input.username !== endpoint.username ||
      input.host !== endpoint.host ||
      input.pathname !== endpoint.pathname ||
      input.hash ||
      (input.search && input.search !== endpoint.search)
    )
      throw new Error('RENDER_CONFIG_REQUIRED: OPSDESK_DATABASE_URL [target:environment]');
    endpoint.password = input.password;
  } else if (value && !/[\r\n]/.test(value)) {
    // Older manual setups stored just the database password in the URL field.
    env.OPSDESK_DATABASE_PASSWORD = value;
  }
  env.OPSDESK_DATABASE_URL = endpoint.href;
};

const validPasswords = (value) => {
  try {
    const passwords = JSON.parse(value);
    return (
      passwords &&
      typeof passwords === 'object' &&
      !Array.isArray(passwords) &&
      Object.keys(passwords).length > 0 &&
      Object.values(passwords).every((item) => typeof item === 'string' && item.length >= 12)
    );
  } catch {
    return false;
  }
};

export const configureRender = (env, read = readFileSync) => {
  if (env.RENDER !== 'true') return;
  const secret = readSecretFile(read);
  configurePooler(env, secret);
  for (const key of [
    'OPSDESK_SEED_DEMO',
    'OPSDESK_DELIVERY',
    'OPSDESK_WORKFLOW_TOKEN',
    'OPSDESK_MODEL',
    'DEEPSEEK_API_KEY',
  ]) {
    if (env[key] === undefined && secret[key] !== undefined) env[key] = secret[key];
  }
  const issues = [];
  for (const key of ['OPSDESK_DATABASE_URL', 'OPSDESK_PASSWORDS']) {
    const source = env[key] === undefined && secret[key] !== undefined ? 'file' : 'environment';
    const raw = source === 'file' ? secret[key] : env[key];
    let value = normalize(key, raw ?? '');
    let issue;
    if (raw === undefined) issue = 'missing';
    else if (!value) issue = 'empty';
    else if (/[\r\n]/.test(value)) issue = 'multiline';
    else if (key === 'OPSDESK_DATABASE_URL') {
      value = completeDatabase(value, env, secret, source);
      issue = databaseIssue(value);
    } else if (!validPasswords(value)) issue = 'json';
    if (issue) issues.push(key + ' [' + issue + ':' + source + ']');
    else env[key] = value;
  }
  delete env.OPSDESK_DATABASE_PASSWORD;
  if (issues.length) throw new Error('RENDER_CONFIG_REQUIRED: ' + issues.join(', '));
  env.NODE_ENV = 'production';
  env.OPSDESK_HOST = '0.0.0.0';
  env.OPSDESK_PORT = env.PORT || '10000';
  env.OPSDESK_DEMO = '0';
  env.OPSDESK_HTTPS = '1';
};
