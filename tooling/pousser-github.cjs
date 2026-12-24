// Enregistre le travail en cours dans Git et l'envoie sur GitHub, sur la branche courante (jamais sur main).
//   node tooling/pousser-github.cjs              essai : montre ce qui partirait, n'écrit rien
//   node tooling/pousser-github.cjs --appliquer  enregistre, envoie, puis vérifie que GitHub a bien reçu
// Jamais envoyés : .env, .env.local, tmp/. Si le dépôt est public (ou si on ne peut pas le savoir), les relevés de terrain
// (upload/, data/referentiels/) restent aussi sur le PC : relancer le script une fois le dépôt privé les enverra.
const { spawnSync } = require('node:child_process'), fs = require('node:fs'), { parseEnv } = require('node:util')
const appliquer = process.argv.includes('--appliquer')
const git = (args, o = {}) => {
  const r = spawnSync('git', ['-c', 'core.quotepath=off', ...args], { encoding: 'utf8', maxBuffer: 1 << 29, ...o })
  if (r.error) throw r.error
  if (r.status !== 0 && !o.tolere) throw new Error(`git ${args[0]} : ${(r.stderr || r.stdout || '').trim() || 'échec, voir le message ci-dessus'}`)
  return r.stdout || ''
}
const liste = s => s.split('\0').filter(Boolean)
async function visibilite(url) {
  const m = /github\.com[/:]([^/]+)\/([^/]+?)(\.git)?$/.exec(url)
  if (!m) return 'inconnue'
  try {
    const r = await fetch(`https://api.github.com/repos/${m[1]}/${m[2]}`, { headers: { 'User-Agent': 'black-baril' }, signal: AbortSignal.timeout(15000) })
    return r.status === 200 ? 'public' : r.status === 404 ? 'privé' : 'inconnue'
  } catch { return 'inconnue' }
}
;(async () => {
  process.chdir(git(['rev-parse', '--show-toplevel']).trim())
  const branche = git(['branch', '--show-current']).trim()
  if (!branche || ['main', 'master'].includes(branche)) throw new Error(`branche « ${branche || 'aucune'} » : ce script n'envoie jamais directement sur main`)
  const vue = await visibilite(git(['remote', 'get-url', 'origin']).trim()), prive = vue === 'privé'
  const retenus = ['.env', '.env.local', 'tmp', ...(prive ? [] : ['upload', 'data/referentiels'])]
  const interdit = f => /(^|\/)\.env(\.local)?$/.test(f) || /(^|\/)~\$/.test(f) || retenus.some(r => f === r || f.startsWith(r + '/'))
  const change = [...new Set([...liste(git(['diff', '--name-only', '--no-renames', '-z', 'HEAD'])), ...liste(git(['ls-files', '--others', '--exclude-standard', '-z']))])]
  const partent = change.filter(f => !interdit(f)), restent = change.filter(interdit)
  const presents = partent.filter(f => fs.existsSync(f)), supprimes = partent.length - presents.length
  console.log(`Dépôt : ${vue} · branche : ${branche}`)
  console.log(`À envoyer : ${partent.length} fichiers (${presents.length} ajoutés ou modifiés, ${supprimes} supprimés)`)
  console.log(`Gardés sur le PC : ${restent.length} (${retenus.join(', ')})`)
  // Contrôle : aucune clé connue, aucun secret de .env.local, aucun fichier trop gros pour GitHub.
  const secrets = fs.existsSync('.env.local') ? Object.entries(parseEnv(fs.readFileSync('.env.local', 'utf8'))).filter(([k, v]) => /SECRET|KEY|TOKEN/.test(k) && v.length >= 12).map(([, v]) => v) : []
  const motif = /sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|-----BEGIN [A-Z ]*PRIVATE KEY-----|xox[baprs]-[0-9A-Za-z-]{10,}/
  const problemes = []
  for (const f of presents) {
    const t = fs.statSync(f); if (!t.isFile()) continue
    if (t.size > 95e6) { problemes.push(`${f} : ${Math.round(t.size / 1e6)} Mo, trop gros pour GitHub`); continue }
    const s = fs.readFileSync(f, 'latin1')
    if (motif.test(s) || secrets.some(v => s.includes(v))) problemes.push(`${f} : contient une clé ou un secret`)
  }
  if (problemes.length) throw new Error('rien n’est envoyé :\n   ' + problemes.join('\n   '))
  console.log('Contrôle : aucune clé, aucun secret, aucun fichier trop gros.')
  // Un .env déjà ignoré par .gitignore ne doit pas être cité à git add, qui refuserait tout.
  const suivi = git(['ls-files', '--', '.env', '.env.local']).split(/\r?\n/).filter(Boolean)
  if (suivi.length) console.log(`${suivi.join(', ')} ne sera plus suivi par Git (le fichier reste sur le PC).`)
  if (!appliquer) return console.log('\nEssai : rien n’est écrit. Ajouter --appliquer pour enregistrer et envoyer.')
  git(['add', '-A', '--', '.', ...retenus.filter(r => !r.startsWith('.env') || suivi.includes(r)).map(r => `:(exclude)${r}`), ':(exclude,glob)**/~$*'], { stdio: ['ignore', 'pipe', 'pipe'] })
  if (suivi.length) git(['rm', '--cached', '-q', '--', ...suivi])
  const fuite = liste(git(['diff', '--cached', '--name-only', '--no-renames', '--diff-filter=d', '-z'])).filter(interdit)
  if (fuite.length) { git(['reset', '-q']); throw new Error('rien n’est envoyé, fichiers à garder trouvés : ' + fuite.slice(0, 5).join(', ')) }
  if (git(['diff', '--cached', '--name-only']).trim()) git(['commit', '-q', '-m', 'BLACK BARIL : état du travail au 24/12/2026 (référentiel territorial, Mission Builder lot 1, relevés appliqués, nettoyage)'])
  else console.log('Rien de nouveau à enregistrer.')
  git(['push', '-u', 'origin', branche], { stdio: 'inherit' })
  const ici = git(['rev-parse', 'HEAD']).trim(), la = git(['ls-remote', 'origin', `refs/heads/${branche}`]).split(/\s/)[0]
  if (ici !== la) throw new Error('GitHub n’a pas le même enregistrement que ce PC : relancer le script')
  console.log(`\nEnvoyé et vérifié : ${ici.slice(0, 7)} sur la branche ${branche}.`)
})().catch(e => { console.error('ÉCHEC : ' + e.message); process.exitCode = 1 })
