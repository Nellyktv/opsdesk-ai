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

const validDatabase = (value) => {
  if (!value || !URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    ['postgresql:', 'postgres:'].includes(url.protocol) &&
    url.hostname &&
    url.username &&
    url.password
  );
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
    'OPSDESK_DATABASE_URL',
    'OPSDESK_PASSWORDS',
    'OPSDESK_SEED_DEMO',
    'OPSDESK_DELIVERY',
    'OPSDESK_WORKFLOW_TOKEN',
    'OPSDESK_MODEL',
    'DEEPSEEK_API_KEY',
  ]) {
    if (env[key] === undefined && secret[key] !== undefined) env[key] = secret[key];
  }
  if (!validDatabase(env.OPSDESK_DATABASE_URL))
    throw new Error('RENDER_CONFIG_REQUIRED: OPSDESK_DATABASE_URL');
  if (!validPasswords(env.OPSDESK_PASSWORDS))
    throw new Error('RENDER_CONFIG_REQUIRED: OPSDESK_PASSWORDS');
  env.NODE_ENV = 'production';
  env.OPSDESK_HOST = '0.0.0.0';
  env.OPSDESK_PORT = env.PORT || '10000';
  env.OPSDESK_DEMO = '0';
  env.OPSDESK_HTTPS = '1';
};
