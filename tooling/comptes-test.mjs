/**
 * Comptes d'accès en domaine .test — BLACK BARIL
 * ---------------------------------------------------------------------------
 * Pourquoi .test : c'est un domaine de premier niveau réservé par la RFC 2606,
 * qui ne peut pas être enregistré et ne résout nulle part. Les comptes
 * existants portent @agil.tn et @carbuscope.tn, des adresses qui ressemblent
 * à de vraies. Le jour où un module enverra une relance ou une alerte, il
 * partira vers une adresse plausible. Ici, rien ne peut partir.
 *
 * Idempotent : relançable sans risque, il met à jour au lieu de dupliquer.
 *
 *   node tooling/comptes-test.mjs            liste ce qui serait fait
 *   node tooling/comptes-test.mjs --appliquer
 *
 * Le mot de passe est celui déjà utilisé par prisma/seed.ts. Il n'est pas
 * répété ici : le script le lit dans le fichier de semis, qui reste la source
 * unique. S'il y change, ces comptes suivent au prochain lancement.
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const racine = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

// L'environnement AVANT Prisma. Un import statique de @prisma/client est hissé
// et s'évalue avant le corps du module : Prisma chargerait alors le .env suivi
// par git, avec ses CHANGE_ME. Piège déjà payé une fois.
for (const nom of ['.env.local', '.env']) {
  let texte
  try { texte = readFileSync(path.join(racine, nom), 'utf8') } catch { continue }
  for (const ligne of texte.split('\n')) {
    const m = ligne.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (!m) continue
    const [, cle, brut] = m
    // On respecte une valeur imposée par l'appelant, pas une valeur injectée
    // par un fichier d'exemple.
    if (process.env[cle] && nom === '.env') continue
    process.env[cle] = brut.replace(/^["']|["']$/g, '')
  }
}

/** Le mot de passe de démonstration, lu dans sa source unique. */
function motDePasseDemo() {
  const fichier = path.join(racine, 'src', 'lib', 'demo-password.ts')
  const m = readFileSync(fichier, 'utf8').match(/MOT_DE_PASSE_DEMO\s*=\s*["'`]([^"'`]+)["'`]/)
  if (!m) throw new Error("MOT_DE_PASSE_DEMO introuvable dans src/lib/demo-password.ts.")
  return m[1]
}

const COMPTES = [
  // Éditeur de la plateforme
  { email: 'superadmin@blackbaril.test', name: 'Super Administration', role: 'SUPER_ADMIN', brandSlug: null },

  // Un administrateur par enseigne : le profil sur lequel le travail est bâti.
  { email: 'admin@agil.test',           name: 'Administrateur Agil',          role: 'ADMIN', brandSlug: 'agil' },
  { email: 'admin@shell.test',          name: 'Administrateur Shell',         role: 'ADMIN', brandSlug: 'shell' },
  { email: 'admin@totalenergies.test',  name: 'Administrateur TotalEnergies', role: 'ADMIN', brandSlug: 'totalenergies' },
  { email: 'admin@ola.test',            name: 'Administrateur OLA Energy',    role: 'ADMIN', brandSlug: 'ola' },
  { email: 'admin@staroil.test',        name: 'Administrateur Staroil',       role: 'ADMIN', brandSlug: 'staroil' },

  // Les autres rôles, sur Agil seulement : de quoi éprouver la matrice d'accès
  // écran par écran sans multiplier les comptes sur les quatre autres enseignes.
  { email: 'reseau@agil.test',      name: 'Direction Réseau Agil',     role: 'NETWORK',    brandSlug: 'agil' },
  { email: 'commercial@agil.test',  name: 'Direction Commerciale Agil', role: 'COMMERCIAL', brandSlug: 'agil' },
  { email: 'expansion@agil.test',   name: 'Direction Expansion Agil',   role: 'EXPANSION',  brandSlug: 'agil' },
  { email: 'observateur@agil.test', name: 'Observateur Agil',           role: 'VIEWER',     brandSlug: 'agil' },
]

/**
 * Rôle du compte → nom du profil de Matrice, tel que PROFILE_TEMPLATES les crée
 * dans src/lib/tenant/matrix-policy.ts. SUPER_ADMIN n'a pas de profil : la
 * Matrice ne s'applique pas à lui (resolveMatrixAccess sort ligne 8).
 */
const PROFIL_PAR_ROLE = {
  ADMIN:      'Administrateur garant',
  DG:         'Direction générale',
  NETWORK:    'Direction réseau',
  COMMERCIAL: 'Direction commerciale',
  EXPANSION:  'Direction expansion',
  VIEWER:     'Observateur',
}

const appliquer = process.argv.includes('--appliquer')

const { PrismaClient } = await import('@prisma/client')
const { hashSync } = await import('bcryptjs')
const db = new PrismaClient()

try {
  const enseignes = new Map((await db.brand.findMany({ select: { id: true, slug: true } }))
    .map(b => [b.slug, b.id]))

  const manquantes = [...new Set(COMPTES.map(c => c.brandSlug).filter(Boolean))]
    .filter(s => !enseignes.has(s))
  if (manquantes.length) {
    console.error(`Enseignes absentes de la base : ${manquantes.join(', ')}. Lancez le semis d'abord.`)
    process.exit(1)
  }

  const hash = hashSync(motDePasseDemo(), 10)
  let crees = 0, majs = 0, sansProfil = 0

  for (const c of COMPTES) {
    // tenantId EST renseigné, et il doit l'être : sans lui,
    // resolveMatrixAccess sort immédiatement en renvoyant null, le compte n'a
    // aucune permission et la barre latérale se vide. Mais il ne suffit pas :
    // il faut aussi l'appartenance TenantMemberAccess vers un profil, sinon la
    // Matrice retourne « Accès non affecté », enabled:false. Les deux ensemble,
    // ou aucun des deux.
    const tenantId = c.brandSlug ? enseignes.get(c.brandSlug) : null
    const existant = await db.user.findUnique({ where: { email: c.email }, select: { id: true } })

    if (!appliquer) {
      console.log(`  ${existant ? 'mise à jour' : 'création   '}  ${c.email.padEnd(30)} ${c.role.padEnd(11)} ${c.brandSlug ?? '—'}`)
      existant ? majs++ : crees++
      continue
    }

    await db.user.upsert({
      where: { email: c.email },
      update: { name: c.name, role: c.role, brandSlug: c.brandSlug, tenantId, active: true, passwordHash: hash },
      create: { email: c.email, name: c.name, role: c.role, brandSlug: c.brandSlug, tenantId, passwordHash: hash },
    })
    // Appartenance à la Matrice. Les profils sont ceux de PROFILE_TEMPLATES,
    // créés par enseigne au provisionnement. On rattache par NOM de profil,
    // le seul lien stable entre un rôle et un profil.
    let note = ''
    if (tenantId) {
      const utilisateur = await db.user.findUnique({ where: { email: c.email }, select: { id: true } })
      const profil = await db.tenantAccessProfile.findFirst({
        where: { tenantId, name: PROFIL_PAR_ROLE[c.role] }, select: { id: true },
      })
      if (!profil) {
        note = `  — profil « ${PROFIL_PAR_ROLE[c.role]} » absent pour ${c.brandSlug}, Matrice non rattachée`
        sansProfil++
      } else {
        await db.tenantMemberAccess.upsert({
          where: { userId: utilisateur.id },
          update: { tenantId, profileId: profil.id, enabled: true },
          create: { userId: utilisateur.id, tenantId, profileId: profil.id, enabled: true, isOwner: c.role === 'ADMIN' },
        })
        note = `  — ${PROFIL_PAR_ROLE[c.role]}`
      }
    }
    existant ? majs++ : crees++
    console.log(`  ${existant ? 'mis à jour' : 'créé      '}  ${c.email.padEnd(30)}${note}`)
  }

  console.log()
  console.log(appliquer
    ? `${crees} compte(s) créé(s), ${majs} mis à jour.`
    : `${crees} à créer, ${majs} à mettre à jour. Relancez avec --appliquer.`)
  if (sansProfil) console.log(`${sansProfil} compte(s) sans profil de Matrice : leur enseigne n'a pas été provisionnée.`)
  console.log('Mot de passe : celui de src/lib/demo-password.ts (non recopié ici).')

  // Les anciens comptes ne sont pas touchés : ils restent utilisables le temps
  // que les écrans de démonstration pointent vers les nouveaux.
  const anciens = await db.user.count({ where: { email: { endsWith: '.tn' } } })
  if (anciens) console.log(`${anciens} compte(s) en domaine .tn subsistent — à retirer une fois les .test validés.`)
} finally {
  await db.$disconnect()
}
