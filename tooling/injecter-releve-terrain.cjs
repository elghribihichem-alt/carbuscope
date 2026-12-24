// Injection d'un relevé terrain de stations (positions, états, nouvelles stations) dans le SOCLE.
//
//   node tooling/injecter-releve-terrain.cjs                         ESSAI : affiche tout, n'écrit rien
//   node tooling/injecter-releve-terrain.cjs --appliquer             écrit, en une seule transaction
//   --releve=chemin.json            relevé à lire (défaut : data/referentiels/releve-terrain-2026-12-22.json)
//   --enseigne=shell                une seule enseigne
//   --exclure=CODE,CODE             stations laissées telles quelles
//   --confirmer-identiques=agil     positions identiques à la base : les marquer vérifiées sur le terrain
//   --simulation=base.json          sans base de données : règles essayées sur un catalogue exporté (développement)
//
// Règles (docs du projet « Format de la copie de corrections », 19 au 22/12/2026) :
//   - la position relevée est le CENTRE de la station ; elle fait foi : gouvernorat et délégation recalculés par
//     PostGIS (polygone qui contient le point, sinon le plus proche à moins de 2 km), territoryCheck = CONFIRMEE_TERRAIN ;
//   - deux positions RELEVÉES à moins de 10 m : l'une est recopiée, aucune des deux n'est écrite. Une voisine jamais vérifiée
//     ne bloque pas une position relevée : c'est elle qui est signalée, à relever ;
//   - position vide dans le relevé : pas encore relevée. Seul l'état est écrit ;
//   - une nouvelle station à moins de 150 m d'une station de la même enseigne : doublon probable, non créée ;
//   - `delegationImposee` dans le relevé : décision humaine pour une station posée sur une limite ; elle prime sur le polygone ;
//   - moins de 100 m d'une limite de délégation : écrite, mais signalée « à confirmer » ;
//   - état : OPEN → ACTIVE, HORS SERVICE → CLOSED, RENOVATION → RENOVATION, chacun avec un événement daté.
//     INTROUVABLE/ERRONEE → CLOSED avec la mention « aucune station physique » (réponse de l'utilisateur, 22/12), sans
//     confirmer de position ; INACTIF → CLOSED avec la mention « état réel à confirmer » ;
//     SERVICE GPL + stationMere → pas une station mais un service de la station mère (réponse de l'utilisateur, 22/12) :
//     la fiche passe à CLOSED avec cette mention, la mère reçoit le service « gpl » ;
//     DOUBLON + memeStationQue → deux fiches pour une seule station (réponse de l'utilisateur, 23/12) : celle-ci passe à CLOSED
//     avec cette mention, l'autre garde la position relevée ;
//     la station reste en base, avec sa trace. Pas de colonne état : état inchangé ;
//   - station écartée (tooling/ecarter-stations.cjs) : ignorée comme voisine ; une position relevée la réintègre ;
//   - noms, adresses, anciennes colonnes gouvernorat et délégation : jamais modifiés (écarts de nom affichés).
// Sauvegarde des lignes touchées dans local-recovery/ avant toute écriture. Relancer le script ne réécrit rien.
const fs = require('node:fs'), path = require('node:path'), { parseEnv } = require('node:util'), { randomUUID } = require('node:crypto')
const arg = k => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3)
const appliquer = process.argv.includes('--appliquer'), simulation = arg('simulation')
const exclure = new Set((arg('exclure') ?? '').split(',').filter(Boolean)), confirmerIdentiques = new Set((arg('confirmer-identiques') ?? '').split(',').filter(Boolean))
const releve = JSON.parse(fs.readFileSync(arg('releve') ?? 'data/referentiels/releve-terrain-2026-12-22.json', 'utf8'))
const lignes = releve.stations.filter(l => !arg('enseigne') || l.enseigne === arg('enseigne'))
const IDENTIQUE_M = 0.5, CONFLIT_M = 10, DOUBLON_M = 150, LIMITE_M = 100, PROCHE_M = 2000, AUTEUR = 'Relevé terrain', CONFIRMEE = 'CONFIRMEE_TERRAIN'
const ETATS = { OPEN: 'ACTIVE', 'HORS SERVICE': 'CLOSED', RENOVATION: 'RENOVATION', 'INTROUVABLE/ERRONEE': 'CLOSED', INACTIF: 'CLOSED', 'SERVICE GPL': 'CLOSED', DOUBLON: 'CLOSED' }
const serviceGpl = l => l.statut === 'SERVICE GPL'
const doublon = l => l.statut === 'DOUBLON'
const periode = releve.periode ?? 'du 20 au 22/12/2026'
const absente = l => l.statut === 'INTROUVABLE/ERRONEE'
const m = (a, b) => { const r = Math.PI / 180, x = (b.lat - a.lat) * r, y = (b.lng - a.lng) * r, h = Math.sin(x / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(y / 2) ** 2; return 12742017.6 * Math.asin(Math.min(1, Math.sqrt(h))) }
const dist = v => v >= 1000 ? `${(v / 1000).toFixed(1)} km` : `${Math.round(v)} m`
const cle = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')

let db = null
async function charger() {
  if (simulation) {
    const brut = JSON.parse(fs.readFileSync(simulation, 'utf8'))
    return brut.map(b => ({ id: b.id, code: b.code, name: b.name, slug: b.brand, brandId: b.brand, lat: b.lat, lng: b.lng, status: b.status, territoryCheck: null, governorateCode: null, delegationCode: null, source: b.source }))
  }
  const { PrismaClient } = require('@prisma/client'), env = { ...process.env }
  for (const f of ['.env', '.env.local']) if (fs.existsSync(f)) Object.assign(env, parseEnv(fs.readFileSync(f, 'utf8')))
  db = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL || env.DATABASE_URL, log: [] })
  const rows = await db.$queryRaw`
    SELECT s.id, s.code, s.name, s."brandId", b.slug, s.lat, s.lng, s.status, s."territoryCheck", s."governorateCode", s."delegationCode", s."lastVerified", s."verifiedBy", s."ecarteeLe", s."ecarteeMotif",
      EXISTS (SELECT 1 FROM "StationService" ss JOIN "Service" v ON v.id = ss."serviceId" WHERE ss."stationId" = s.id AND v.slug = 'gpl') AS gpl,
      (SELECT h."newValue" FROM "StationHistory" h WHERE h."stationId" = s.id AND h.field = 'SOURCE_IMPORT' ORDER BY h."createdAt" DESC LIMIT 1) AS source
    FROM "Station" s LEFT JOIN "Brand" b ON b.id = s."brandId"`
  return rows.map(r => ({ ...r, source: r.source ? JSON.parse(r.source) : null }))
}
/** Délégation de chaque point : { code, gouvernorat, m (0 = dedans), limite (m) }. */
async function situer(points) {
  if (simulation || !points.length) return new Map()
  const rows = await db.$queryRawUnsafe(`
    WITH ds AS (SELECT id FROM "AdministrativeDataset" WHERE active LIMIT 1),
    p AS (SELECT * FROM unnest($1::text[], $2::float8[], $3::float8[]) AS t(k, lat, lng)),
    g AS (SELECT k, ST_SetSRID(ST_MakePoint(lng, lat), 4326) AS pt FROM p)
    SELECT DISTINCT ON (g.k) g.k, a.code, a."parentCode" AS gouvernorat,
      CASE WHEN ST_Contains(a.geometry, g.pt) THEN 0 ELSE ST_Distance(a.geometry::geography, g.pt::geography) END AS m,
      ST_Distance(ST_Boundary(a.geometry)::geography, g.pt::geography) AS limite
    FROM g, ds, "AdministrativeArea" a
    WHERE a."datasetId" = ds.id AND a.level = 'delegation' AND ST_DWithin(a.geometry, g.pt, 0.03)
    ORDER BY g.k, m, a.code`, points.map(p => p.k), points.map(p => p.lat), points.map(p => p.lng))
  return new Map(rows.filter(r => Number(r.m) <= PROCHE_M).map(r => [r.k, { ...r, m: Number(r.m), limite: Number(r.limite) }]))
}
const titre = t => console.log(`\n── ${t}`)

;(async () => {
  const base = await charger(), parCode = new Map(base.map(s => [s.code, s]))
  const noms = simulation ? new Map() : new Map((await db.$queryRaw`SELECT code, nom FROM "TerritoireNom"`).map(x => [x.code, x.nom]))
  const nom = c => c ? noms.get(c) ?? c : 'à établir'
  console.log(`${releve.source}\n${lignes.length} lignes · ${base.length} stations en base · ${appliquer ? 'APPLICATION' : 'ESSAI : rien n’est écrit'}`)

  const erreurs = [], plan = []
  for (const l of lignes) {
    const s = l.code ? parCode.get(l.code) : null, ref = `${l.code ?? 'nouvelle'} ${l.nom}`
    if (l.code && !s) { erreurs.push(`${ref} : code absent de la base`); continue }
    if (s && s.slug !== l.enseigne) { erreurs.push(`${ref} : en base, cette station est de l’enseigne ${s.slug}`); continue }
    const releveeIci = l.lat != null && l.lng != null && !absente(l) && !serviceGpl(l) && !doublon(l)
    if (!s && !releveeIci) { erreurs.push(`${ref} : nouvelle station sans position`); continue }
    if (releveeIci && !(l.lat >= 30 && l.lat <= 37.6 && l.lng >= 7.4 && l.lng <= 11.7)) { erreurs.push(`${ref} : position hors de Tunisie (${l.lat}, ${l.lng})`); continue }
    if (l.code && exclure.has(l.code)) continue
    if (serviceGpl(l) && parCode.get(l.stationMere)?.slug !== l.enseigne) { erreurs.push(`${ref} : station mère ${l.stationMere ?? 'non indiquée'} introuvable pour cette enseigne`); continue }
    if (doublon(l) && (parCode.get(l.memeStationQue)?.slug !== l.enseigne || l.memeStationQue === l.code)) { erreurs.push(`${ref} : station gardée ${l.memeStationQue ?? 'non indiquée'} introuvable pour cette enseigne`); continue }
    plan.push({ l: releveeIci ? l : { ...l, lat: s.lat, lng: s.lng }, s, ref, relevee: releveeIci, k: l.code ?? `nouvelle-${l.enseigne}-${l.ligne}`, deplacement: !s ? null : releveeIci ? m(s, l) : 0 })
  }
  // Une station déjà créée par un passage précédent (même enseigne, même point) n'est pas recréée.
  for (const p of plan) if (!p.s) { const deja = base.find(b => b.slug === p.l.enseigne && m(b, p.l) < IDENTIQUE_M && cle(b.name) === cle(p.l.nom)); if (deja) { p.s = deja; p.deplacement = 0 } }

  // Conflits : positions finales de toutes les stations. Une voisine déjà classée « position par défaut » ne compte pas.
  const finales = new Map(base.map(s => [s.code, { lat: s.lat, lng: s.lng, nom: `${s.code} ${s.name}`, slug: s.slug, verifiee: s.territoryCheck === CONFIRMEE, douteuse: (s.territoryCheck ?? '').startsWith('POSITION_') }]))
  for (const p of plan) if (p.relevee) finales.set(p.s?.code ?? p.k, { lat: p.l.lat, lng: p.l.lng, nom: p.ref, slug: p.l.enseigne, verifiee: true, douteuse: false })
  const fichesEnDouble = new Set(plan.filter(p => doublon(p.l)).map(p => p.l.code))
  for (const p of plan) if (p.relevee) for (const [k, f] of finales) {
    if (fichesEnDouble.has(k) || (parCode.get(k)?.ecarteeLe && !plan.some(q => q.relevee && q.s?.code === k))) continue
    if (k === (p.s?.code ?? p.k)) continue
    const d = m(p.l, f)
    if (d < CONFLIT_M && !f.verifiee) (p.suspectes ??= []).push(`${f.nom} à ${dist(d)}${f.douteuse ? ' (déjà marquée douteuse)' : ''}`)
    else if (d < CONFLIT_M) (p.conflits ??= []).push(`${f.nom} à ${dist(d)}`)
    else if (!p.s && d < DOUBLON_M && f.slug === p.l.enseigne) (p.doublons ??= []).push(`${f.nom} à ${dist(d)}`)
    else if (d < DOUBLON_M && !f.douteuse) (p.voisines ??= []).push({ nom: f.nom, d, meme: f.slug === p.l.enseigne })
  }
  const lieux = await situer(plan.filter(p => p.relevee).map(p => ({ k: p.k, lat: p.l.lat, lng: p.l.lng })))
  for (const p of plan) {
    if (!p.relevee) continue
    p.lieu = lieux.get(p.k) ?? null
    if (p.l.delegationImposee && p.lieu) p.lieu = { ...p.lieu, code: p.l.delegationImposee, gouvernorat: /TN-\d{2}/.exec(p.l.delegationImposee)[0], imposee: true }
    if (!p.lieu && !simulation) { p.sansLieu = true; continue }
    if (p.conflits || p.doublons) continue
    if (!p.s) { p.creer = true; continue }
    const identique = p.deplacement < IDENTIQUE_M, aConfirmer = !identique || confirmerIdentiques.has(p.l.enseigne)
    p.position = aConfirmer && (!identique || p.s.territoryCheck !== CONFIRMEE || (p.lieu?.imposee && p.s.delegationCode !== p.lieu.code))
  }
  for (const p of plan) {
    const e = p.l.statut ? ETATS[p.l.statut] : null
    if (p.l.statut && !e) p.etatIllisible = p.l.statut
    else if (e && p.s && (p.s.status !== e || p.s.source?.unknownFields?.includes('status'))) p.etat = e
    else if (e && p.creer) p.etat = e
  }

  const meres = plan.filter(p => serviceGpl(p.l)).map(p => ({ point: p.ref, mere: parCode.get(p.l.stationMere) }))
  const aEquiper = [...new Map(meres.filter(x => !x.mere.gpl).map(x => [x.mere.id, x.mere])).values()]

  for (const slug of [...new Set(lignes.map(l => l.enseigne))]) {
    const X = plan.filter(p => p.l.enseigne === slug), D = X.filter(p => p.position), t = (a, b) => D.filter(p => p.deplacement > a && p.deplacement <= b).length
    titre(`${slug.toUpperCase()} : ${X.length} lignes`)
    console.log(`  positions écrites ${D.length} (jusqu’à 10 m ${D.filter(p => p.deplacement <= 10).length} · 10 à 50 m ${t(10, 50)} · 50 à 200 m ${t(50, 200)} · 200 m à 1 km ${t(200, 1000)} · plus de 1 km ${t(1000, Infinity)})`)
    console.log(`  identiques à la base, non réécrites ${X.filter(p => p.relevee && p.s && !p.position && !p.conflits && !p.sansLieu).length} · sans position relevée ${X.filter(p => !p.relevee).length} · nouvelles ${X.filter(p => p.creer).length} · mises de côté ${X.filter(p => p.conflits || p.doublons || p.sansLieu).length}`)
    const E = {}; for (const p of X) if (p.etat) E[p.etat] = (E[p.etat] ?? 0) + 1
    console.log(`  états écrits : ${Object.entries(E).map(([k, v]) => `${k} ${v}`).join(' · ') || 'aucun'}`)
  }
  const liste = (t, f, texte) => { const r = plan.filter(f); if (r.length) { titre(`${t} (${r.length})`); for (const p of r) console.log('  ' + texte(p)) } }
  if (erreurs.length) { titre(`REFUSÉES (${erreurs.length})`); erreurs.forEach(e => console.log('  ' + e)) }
  liste('MISES DE CÔTÉ : même point qu’une autre station, position non écrite', p => p.conflits, p => `${p.ref} ← ${p.conflits.join(' ; ')}`)
  liste('MISES DE CÔTÉ : nouvelle, doublon probable', p => p.doublons, p => `${p.ref} ← ${p.doublons.join(' ; ')}`)
  liste('MISES DE CÔTÉ : aucune délégation à 2 km', p => p.sansLieu, p => p.ref)
  liste('POSITIONS EN ATTENTE DE RELEVÉ', p => !p.relevee && !absente(p.l) && !serviceGpl(p.l) && !doublon(p.l), p => p.ref)
  liste('AUCUNE STATION PHYSIQUE : passe à « fermée », position non confirmée', p => absente(p.l), p => p.ref)
  liste('MÊME STATION QU’UNE AUTRE : passe à « fermée »', p => doublon(p.l), p => `${p.ref} → on garde ${p.l.memeStationQue} ${parCode.get(p.l.memeStationQue).name}`)
  if (meres.length) { titre(`POINTS GPL : service de la station mère, pas une station (${meres.length})`); for (const x of meres) console.log(`  ${x.point} → service GPL de ${x.mere.code} ${x.mere.name}${x.mere.gpl ? ' (déjà enregistré)' : ''}`) }
  liste('VOISINES À RELEVER : jamais vérifiées, au même point qu’une station relevée', p => p.suspectes?.length, p => `${p.suspectes.join(' ; ')} ← ${p.ref}`)
  liste('ÉTAT NON ÉCRIT', p => p.etatIllisible, p => `${p.ref} : « ${p.l.statut} »`)
  liste('STATIONS ÉCARTÉES RÉINTÉGRÉES par ce relevé', p => p.position && p.s.ecarteeLe, p => `${p.ref} · ${p.s.ecarteeMotif}`)
  liste('NOUVELLES STATIONS', p => p.creer, p => `${p.ref} (${p.l.enseigne}) · ${nom(p.lieu?.code)} / ${nom(p.lieu?.gouvernorat)} · ${p.l.lat.toFixed(6)}, ${p.l.lng.toFixed(6)}`)
  liste('DÉPLACEMENTS DE PLUS DE 200 m', p => p.position && p.deplacement > 200, p => `${p.ref} : ${dist(p.deplacement)}`)
  liste('LIEU QUI CHANGE', p => p.position && p.lieu && p.lieu.code !== p.s.delegationCode, p => `${p.ref} : ${nom(p.s.delegationCode)} / ${nom(p.s.governorateCode)} → ${nom(p.lieu.code)} / ${nom(p.lieu.gouvernorat)}${p.lieu.imposee ? ' · délégation décidée par l’utilisateur' : ''}${p.lieu.limite < LIMITE_M ? ` · à ${dist(p.lieu.limite)} de la limite` : ''}`)
  liste('ÉTATS AUTRES QUE « EN SERVICE »', p => p.etat && p.etat !== 'ACTIVE', p => `${p.ref} : ${p.s?.status ?? 'nouvelle'} → ${p.etat}`)
  liste('À CONFIRMER : à moins de 100 m d’une limite de délégation', p => (p.position || p.creer) && p.lieu && !p.lieu.imposee && p.lieu.limite < LIMITE_M, p => `${p.ref} : ${nom(p.lieu.code)}, limite à ${dist(p.lieu.limite)}`)
  liste('VOISINES À MOINS DE 150 m (information, écrites)', p => (p.position || p.creer) && p.voisines, p => `${p.ref} ← ${p.voisines.map(v => `${v.nom} à ${dist(v.d)}${v.meme ? ' (même enseigne)' : ''}`).join(' ; ')}`)
  liste('NOMS DIFFÉRENTS (information, noms non modifiés)', p => p.s && cle(p.s.name) !== cle(p.l.nom), p => `${p.s.code} « ${p.s.name} » · relevé « ${p.l.nom} »`)

  const touches = plan.filter(p => p.position || p.etat || p.creer)
  if (aEquiper.length) console.log(`\nService GPL à ajouter à ${aEquiper.length} station(s) mère(s) : ${aEquiper.map(x => x.code).join(', ')}.`)
  if (simulation) { console.log(`\nSIMULATION : ${touches.length} stations seraient touchées (délégations non calculées).`); return }
  if (!appliquer) { console.log(`\n${touches.length} stations seraient touchées. Aucune écriture. Relancez avec --appliquer.`); return }
  if (erreurs.length) { console.log('\nDes lignes sont refusées : corrigez-les ou excluez-les avant d’appliquer. Rien n’est écrit.'); process.exitCode = 1; return }

  const jour = new Date(`${releve.date}T12:00:00Z`), dossier = 'local-recovery', copie = path.join(dossier, `avant-releve-${releve.date}-${Date.now()}.json`)
  fs.mkdirSync(dossier, { recursive: true }); fs.writeFileSync(copie, JSON.stringify([...touches.filter(p => p.s).map(p => p.s), ...aEquiper.filter(x => !touches.some(p => p.s?.id === x.id))], null, 1))
  await db.$transaction(async tx => {
    const histoire = [], evenements = []
    const sources = new Map() // source à jour de chaque station touchée : une seule ligne SOURCE_IMPORT par passage
    for (const p of touches) {
      const { l, s, lieu } = p
      if (p.creer) {
        const marque = base.find(b => b.slug === l.enseigne).brandId
        const n = await tx.station.create({ data: { code: 'BB-' + randomUUID().slice(0, 12), name: l.nom, brandId: marque, address: l.adresse, gouvernorat: noms.get(lieu.gouvernorat) ?? l.gouvernorat, delegation: noms.get(lieu.code) ?? '',
          governorateCode: lieu.gouvernorat, delegationCode: lieu.code, territoryCheck: CONFIRMEE, lat: l.lat, lng: l.lng, status: p.etat ?? 'UNKNOWN', lastVerified: jour, verifiedBy: AUTEUR } })
        histoire.push({ stationId: n.id, field: 'SOURCE_IMPORT', oldValue: '', author: AUTEUR, source: 'Agent terrain', newValue: JSON.stringify({ provider: 'Relevé terrain', file: l.fichier, row: l.ligne, deliveryDate: releve.date, fieldVerified: true, coordinateQuality: 'Relevée sur le terrain', sharedCoordinates: 'Non', unknownFields: ['traffic', 'rating', 'services', 'open24', 'open7j', ...(p.etat ? [] : ['status'])] }) })
        if (p.etat) evenements.push({ stationId: n.id, tenantId: null, previousStatus: 'UNKNOWN', status: p.etat })
        continue
      }
      const data = { lastVerified: jour, verifiedBy: AUTEUR }, note = (field, a, b) => { if (String(a ?? '—') !== String(b ?? '—')) histoire.push({ stationId: s.id, field, oldValue: String(a ?? '—'), newValue: String(b ?? '—'), author: AUTEUR, source: 'Agent terrain' }) }
      if (p.position) {
        Object.assign(data, { lat: l.lat, lng: l.lng, governorateCode: lieu.gouvernorat, delegationCode: lieu.code, territoryCheck: CONFIRMEE })
        if (s.ecarteeLe) { Object.assign(data, { ecarteeLe: null, ecarteeMotif: null }); histoire.push({ stationId: s.id, field: 'ecartee', oldValue: s.ecarteeMotif ?? '—', newValue: 'Réintégrée par un relevé', author: AUTEUR, source: 'Console' }) }
        note('lat', s.lat, l.lat); note('lng', s.lng, l.lng); note('delegationCode', s.delegationCode, lieu.code); note('territoryCheck', s.territoryCheck, CONFIRMEE)
      }
      if (p.etat) { data.status = p.etat; note('status', s.status, p.etat); evenements.push({ stationId: s.id, tenantId: null, previousStatus: s.status, status: p.etat, ...(l.statut === 'INACTIF' ? { note: `Inactive au relevé terrain ${periode}, état réel à confirmer` } : {}), ...(serviceGpl(l) ? { note: `Point GPL de la station ${l.stationMere} : un service, pas une station (enquête terrain du 22/12/2026)` } : {}), ...(absente(l) ? { note: `Aucune station physique constatée au relevé terrain ${periode}` } : {}), ...(doublon(l) ? { note: `Même station que ${l.memeStationQue} ${parCode.get(l.memeStationQue).name} (réponse de l’utilisateur, 23/12/2026)` } : {}) }) }
      await tx.station.update({ where: { id: s.id }, data })
      if (s.source) sources.set(s.id, { ...s.source,
        ...(p.position ? { fieldVerified: true, coordinateQuality: `Relevée sur le terrain (${releve.date})`, sharedCoordinates: 'Non' } : {}),
        unknownFields: (s.source.unknownFields ?? []).filter(f => f !== 'lastVerified' && !(p.etat && f === 'status')) })
    }
    if (aEquiper.length) {
      const gpl = await tx.service.upsert({ where: { slug: 'gpl' }, update: {}, create: { slug: 'gpl', name: 'GPL', icon: 'flame' } })
      await tx.stationService.createMany({ data: aEquiper.map(x => ({ stationId: x.id, serviceId: gpl.id })), skipDuplicates: true })
      for (const x of aEquiper) {
        histoire.push({ stationId: x.id, field: 'services', oldValue: '—', newValue: 'GPL', author: AUTEUR, source: 'Agent terrain' })
        const source = sources.get(x.id) ?? x.source
        if (source) sources.set(x.id, { ...source, serviceKnowledge: { ...source.serviceKnowledge, gpl: true } })
      }
    }
    for (const [stationId, source] of sources) histoire.push({ stationId, field: 'SOURCE_IMPORT', oldValue: '', author: AUTEUR, source: 'Agent terrain', newValue: JSON.stringify(source) })
    await tx.stationHistory.createMany({ data: histoire })
    await tx.stationEvent.createMany({ data: evenements.map(e => ({ note: `Relevé terrain ${periode}`, ...e, occurredOn: new Date(`${releve.date}T00:00:00Z`), source: 'TERRAIN', actorId: 'releve-terrain', actorName: AUTEUR })) })
  }, { timeout: 300_000, maxWait: 20_000 })
  console.log(`\nÉCRIT : ${touches.length} stations. Sauvegarde : ${copie}\nRedémarrez le serveur pour que les écrans relisent les stations.`)
})().catch(e => { console.error('ÉCHEC, rien n’est écrit : ' + e.message); process.exitCode = 1 }).finally(() => db?.$disconnect())
