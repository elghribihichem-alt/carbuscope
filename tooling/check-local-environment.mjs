import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { parseEnv } from 'node:util'

const current = JSON.parse(fs.readFileSync('local-recovery/postgresql-current.json', 'utf8'))
const credentials = JSON.parse(fs.readFileSync(path.join(current.runDir, 'connection.json'), 'utf8'))
const tracked = fs.readFileSync('.env', 'utf8')
const local = parseEnv(fs.readFileSync('.env.local', 'utf8'))
for (const file of ['.env', '.env.example']) {
  const settings = parseEnv(fs.readFileSync(file, 'utf8'))
  for (const key of ['DATABASE_URL', 'DIRECT_DATABASE_URL']) assert.equal(new URL(settings[key]).password, 'CHANGE_ME', `${file} doit contenir seulement des valeurs d'exemple`)
}
assert.ok(!tracked.includes(credentials.appPassword) && !tracked.includes(credentials.ownerPassword))
assert.equal(new URL(local.DATABASE_URL).password, credentials.appPassword)
assert.equal(new URL(local.DIRECT_DATABASE_URL).password, credentials.ownerPassword)
assert.ok(local.AUTH_SECRET)
const originalLocal = parseEnv(fs.readFileSync(path.join(current.runDir, '.env.local'), 'utf8'))
assert.equal(local.AUTH_SECRET, originalLocal.AUTH_SECRET)
console.log('Connexions privées dans .env.local ; aucun mot de passe réel dans les modèles .env et .env.example ; secret de session conservé.')
