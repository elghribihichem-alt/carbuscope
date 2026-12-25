/**
 * Lanceur du build standalone.
 *
 * Le serveur généré par Next lit PORT et HOSTNAME dans l'environnement, avec
 * des valeurs par défaut qui ne conviennent pas ici :
 *
 *   PORT     → 3000      alors que le développement tourne sur 3001.
 *                        Deux ports pour la même application, c'est une
 *                        session ouverte sur l'ancienne version sans
 *                        s'en apercevoir.
 *
 *   HOSTNAME → 0.0.0.0   le serveur écoute sur TOUTES les interfaces réseau.
 *                        Sur un Wi-Fi partagé, n'importe quelle machine du
 *                        réseau atteint BLACK BARIL et ses données réelles.
 *                        On se limite à la boucle locale.
 *
 * Les deux restent surchargeables : pour une démonstration depuis un autre
 * appareil, lancer   HOSTNAME=0.0.0.0 npm run start   en connaissance de cause.
 */

// L'environnement, AVANT d'importer le serveur.
// prepare-standalone.mjs supprime .env et interdit .env.local dans le build :
// c'est voulu, un build ne doit pas transporter de secrets. Mais le serveur
// standalone fait chdir dans .next/standalone/ et n'a donc plus aucune source
// d'environnement. Sans DATABASE_URL, chaque route qui interroge la base
// repond 500 et le client affiche « Connexion impossible ».
// next dev lisait .env.local tout seul ; ici personne ne le fait.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const racine = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
let charges = 0
for (const nom of ['.env.local', '.env']) {
  let texte
  try { texte = readFileSync(path.join(racine, nom), 'utf8') } catch { continue }
  for (const ligne of texte.split('\n')) {
    const m = ligne.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)
    if (!m) continue
    const [, cle, brut] = m
    // Une valeur deja posee par l'appelant gagne. Et .env ne remplace jamais
    // ce que .env.local a defini : le depot suit .env avec ses CHANGE_ME.
    if (process.env[cle] !== undefined) continue
    process.env[cle] = brut.replace(/^["']|["']$/g, '')
    charges++
  }
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL absente : ni l'environnement ni .env.local ne la fournissent.")
  console.error('Le serveur demarrerait, mais toute route touchant la base repondrait 500.')
  process.exit(1)
}

// Les photos déposées par les régies : un dossier privé du projet, hors du build (effacé à chaque fois) et hors de GitHub.
process.env.BLACK_BARIL_FICHIERS ??= path.join(racine, 'stockage')
process.env.PORT ??= '3001'
process.env.HOSTNAME ??= '127.0.0.1'

const serveur = new URL('../.next/standalone/server.js', import.meta.url)

console.log(`BLACK BARIL — http://${process.env.HOSTNAME}:${process.env.PORT}  (${charges} variable(s) d'environnement chargee(s))`)
if (process.env.HOSTNAME !== '127.0.0.1' && process.env.HOSTNAME !== 'localhost') {
  console.warn(`Attention : le serveur écoute sur ${process.env.HOSTNAME}, donc au-delà de cette machine.`)
}

await import(serveur.href)
