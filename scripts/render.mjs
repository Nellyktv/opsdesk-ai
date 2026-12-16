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
    const value = normalize(key, raw ?? '');
    let issue;
    if (raw === undefined) issue = 'missing';
    else if (!value) issue = 'empty';
    else if (/[\r\n]/.test(value)) issue = 'multiline';
    else if (key === 'OPSDESK_DATABASE_URL') issue = databaseIssue(value);
    else if (!validPasswords(value)) issue = 'json';
    if (issue) issues.push(key + ' [' + issue + ':' + source + ']');
    else env[key] = value;
  }
  if (issues.length) throw new Error('RENDER_CONFIG_REQUIRED: ' + issues.join(', '));
  env.NODE_ENV = 'production';
  env.OPSDESK_HOST = '0.0.0.0';
  env.OPSDESK_PORT = env.PORT || '10000';
  env.OPSDESK_DEMO = '0';
  env.OPSDESK_HTTPS = '1';
};
