import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
process.chdir(root)
function loadLocalEnvironment() {
  // Explicit QA/process settings take precedence; private local settings come
  // before the tracked, secret-free template. Prisma CLI does not load .env.local.
  for (const file of ['.env.local', '.env']) {
    if (!existsSync(file)) continue
    for (const [key, value] of Object.entries(parseEnv(readFileSync(file, 'utf8')))) {
      if (process.env[key] === undefined) process.env[key] = value
    }
  }
}
loadLocalEnvironment()
function run(args) {
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', env: process.env, windowsHide: true })
  if (result.error) { console.error(result.error.message); process.exit(1) }
  if (result.status !== 0) process.exit(result.status ?? 1)
}
const [command, ...extra] = process.argv.slice(2)
const next = 'node_modules/next/dist/bin/next'
const commands = {
  'setup:local': ['tooling/setup-local.mjs'],
  'db:generate': ['node_modules/prisma/build/index.js', 'generate'],
  'db:status': ['node_modules/prisma/build/index.js', 'migrate', 'status'],
  typecheck: ['node_modules/typescript/bin/tsc', '--noEmit'],
  lint: ['node_modules/eslint/bin/eslint.js', '.'],
  build: [next, 'build'],
  start: ['.next/standalone/server.js'],
}
if (command === 'dev') {
  if (extra.length && (extra.length !== 2 || extra[0] !== '--port' || !/^\d+$/.test(extra[1]) || Number(extra[1]) < 1 || Number(extra[1]) > 65535)) throw new Error('Port de développement invalide.')
  run(['tooling/setup-local.mjs'])
  loadLocalEnvironment()
  run([next, 'dev', '--port', extra[1] ?? '3001'])
} else {
  if (!Object.hasOwn(commands, command) || extra.length) throw new Error('Commande locale inconnue.')
  if (command === 'start') process.env.PORT ??= '3001'
  run(commands[command])
  if (command === 'build') run(['tooling/prepare-standalone.mjs'])
}
