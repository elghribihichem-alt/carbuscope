// Retire les données d'essai de Missions terrain chez Agil (décisions de l'utilisateur, 25/12/2026, 02 h 41, 03 h 21 et 03 h 48).
//   node tooling/retirer-tests-missions.cjs              essai : montre tout, n'écrit rien
//   node tooling/retirer-tests-missions.cjs --appliquer  copie dans local-recovery, puis retire, en une seule transaction
// Seulement les fiches listées ici, relues dans l'application le 25/12 : cinq intervenants « TEST » (leurs accès partent avec eux), le
// bureau et le lien « TEST », et les modèles d'essai « Recette » (une fiche active, deux archivées) et « Pilote visuel ». Puis les trois fiches du 19/12 : intervenants « test enqueteur » et
// « intervenant sahel », lien « bureau études ». Une fiche déjà retirée est ignorée. Une fiche qui a
// changé de nom, ou qui sert encore, arrête tout.
// Il efface aussi la trace d'état laissée sur la station Agil KAIROUAN par le contrôle du 25/12 (fermeture notée puis annulée) : sans cela,
// un changement établi plus tard par BLACK BARIL lui serait masqué. Le journal de la station n'est pas touché.
const fs = require('node:fs'), { parseEnv } = require('node:util'), { PrismaClient } = require('@prisma/client')
const env = { ...process.env }; for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
const db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] }), appliquer = process.argv.includes('--appliquer')
const INTERVENANTS = ['cmxt8uulh007ztoco1wykdiur', 'cmxt94fq300owtococ7rke3xz', 'cmxt94fq300ovtocoa5lih17k', 'cmxt94fq200outocowb12lwc6', 'cmxt95p6l00qatocojekomar6', 'cmxuquprm00gmtoswykuogfka', 'cmxuqmw110048tosw8h0v6029']
const BUREAUX = ['cmxt96kce00t0toco1fy9chrf'], LIENS = ['cmxt94tgr00pktocoql9ro82b', 'cmxuqtnpz00fwtoswpmqy7185']
const MODELES = ['ea491763-e1ba-4e53-ae6d-3120146a4b3f', 'e50d6ea1-178f-4315-85e6-0e7eb8bfa60b', '3f7239ff-b0ba-4525-8584-6b771a649b3c', 'edbd00c7-e4e4-48bc-9fb5-c839748cb9c2']
const CONTROLE = 'catalog-AGIL_56', ETAT = ['lastVerified', 'status', 'verifiedBy']
;(async () => {
  await db.$transaction(async tx => {
    const { id: tenantId, name } = await tx.brand.findUniqueOrThrow({ where: { slug: 'agil' }, select: { id: true, name: true } })
    const parmi = ids => ({ where: { tenantId, id: { in: ids } } }), formulaires = { where: { tenantId, entityType: 'MISSION_TEMPLATE', entityId: { in: MODELES } } }
    const groupes = [
      { titre: 'Intervenants', table: 'terrainControleur', cible: parmi(INTERVENANTS), nom: c => c.nom, debut: /^(TEST |test enqueteur$|intervenant sahel$)/, lire: { acces: true } },
      { titre: 'Bureaux', table: 'terrainBureau', cible: parmi(BUREAUX), nom: b => b.nom, debut: /^TEST / },
      { titre: 'Liens d’inscription', table: 'terrainLienInscription', cible: parmi(LIENS), nom: l => l.libelle, debut: /^(TEST |bureau études$)/ },
      { titre: 'Modèles de formulaire', table: 'tenantCatalogValue', cible: formulaires, nom: f => f.values?.name ?? '', debut: /^(Recette|Pilote visuel) — / },
    ]
    for (const g of groupes) {
      g.lignes = await tx[g.table].findMany({ ...g.cible, ...(g.lire ? { include: g.lire } : {}) })
      console.log(`${name} · ${g.titre} : ${g.lignes.length ? `${g.lignes.length} à retirer` : 'rien'}`)
      for (const l of g.lignes) { console.log(`   ${g.nom(l)}`); if (!g.debut.test(g.nom(l))) throw new Error(`« ${g.nom(l)} » n’est plus une fiche d’essai.`) }
    }
    if (await tx.terrainAffectation.count({ where: { tenantId, controleurId: { in: INTERVENANTS } } })) throw new Error('un intervenant d’essai est affecté à une mission.')
    const autres = await tx.terrainControleur.count({ where: { tenantId, id: { notIn: INTERVENANTS }, OR: [{ bureauId: { in: BUREAUX } }, { lienInscriptionId: { in: LIENS } }] } })
    if (autres) throw new Error(`${autres} autre(s) intervenant(s) dépendent du bureau ou du lien d’essai.`)
    for (const c of await tx.terrainControleur.findMany({ where: { tenantId, id: { notIn: INTERVENANTS } }, select: { nom: true }, orderBy: { nom: 'asc' } })) console.log(`Intervenant gardé : ${c.nom}`)
    const trace = await tx.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: { tenantId, entityType: 'STATION', entityId: CONTROLE } } })
    if (trace && Object.keys(trace.values).sort().join() === ETAT.join() && trace.values.status === 'ACTIVE') groupes.push({ titre: 'Trace du contrôle sur KAIROUAN', table: 'tenantCatalogValue', cible: { where: { tenantId, entityType: 'STATION', entityId: CONTROLE, version: trace.version } }, lignes: [trace] })
    console.log(`Trace du contrôle sur KAIROUAN : ${groupes.length > 4 ? 'à effacer' : 'aucune'}`)
    if (!groupes.some(g => g.lignes.length)) return console.log('\nRien à retirer : tout est déjà fait.')
    if (!appliquer) return console.log('\nEssai : rien n’est écrit. Ajouter --appliquer pour retirer.')
    const copie = `local-recovery/tests-missions-${Date.now()}.json`
    fs.mkdirSync('local-recovery', { recursive: true }); fs.writeFileSync(copie, JSON.stringify(groupes.map(g => ({ table: g.table, lignes: g.lignes })), null, 1))
    // Les intervenants d'abord : le bureau et le lien ne partent que si plus personne n'en dépend.
    for (const g of groupes) { const r = await tx[g.table].deleteMany(g.cible); if (r.count !== g.lignes.length) throw new Error(`${g.titre} : retrait incomplet.`) }
    console.log(`\nAppliqué : ${groupes.reduce((n, g) => n + g.lignes.length, 0)} fiches retirées. Copie : ${copie}`)
  }, { timeout: 60000 })
})().catch(e => { console.error('ARRÊT, rien n’est retiré : ' + e.message); process.exitCode = 1 }).finally(() => db.$disconnect())
