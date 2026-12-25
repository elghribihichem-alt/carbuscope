import { cpSync, existsSync, unlinkSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const standalone = new URL('.next/standalone/', root);
if (!existsSync(new URL('server.js', standalone))) {
  throw new Error('Le serveur standalone est absent. Exécutez next build avant de copier les ressources.');
}

// Next.js copies its production dotenv files independently of the file traces.
for (const filename of ['.env', '.env.production']) {
  try {
    unlinkSync(new URL(filename, standalone));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

for (const entry of ['db', 'stockage', 'local-recovery', 'local-tools', '.env.local', '.env.production.local']) {
  if (existsSync(new URL(entry, standalone))) {
    throw new Error(`Copie locale inattendue dans le build standalone : ${entry}`);
  }
}

cpSync(new URL('.next/static/', root), new URL('.next/static/', standalone), { recursive: true });
cpSync(new URL('public/', root), new URL('public/', standalone), { recursive: true });
console.log('Ressources publiques copiées dans le build standalone.');
