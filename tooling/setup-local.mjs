import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const envPath = fileURLToPath(new URL('.env', root));
const localEnvPath = fileURLToPath(new URL('.env.local', root));

if (!existsSync(envPath)) {
  writeFileSync(envPath, readFileSync(new URL('.env.example', root), 'utf8'));
}

const env = readFileSync(envPath, 'utf8');
const localEnv = existsSync(localEnvPath) ? readFileSync(localEnvPath, 'utf8') : '';
const hasSecret = process.env.AUTH_SECRET || /^\s*AUTH_SECRET\s*=\s*\S+/m.test(`${env}\n${localEnv}`);

if (!hasSecret) {
  const secret = randomBytes(32).toString('hex');
  const contents = `${localEnv.trimEnd()}\nAUTH_SECRET=${secret}\n`.trimStart();
  writeFileSync(localEnvPath, contents, { mode: 0o600 });
  console.log('Secret de session local créé dans .env.local (non versionné).');
}

console.log('Configuration locale prête. Aucune donnée de la base n’a été modifiée.');
