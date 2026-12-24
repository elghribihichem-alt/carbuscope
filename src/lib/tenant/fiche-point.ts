/**
 * Moteur « fiche d'un point » : tout se mesure DEPUIS le point (hub de services ou nouvelle station).
 *
 * Un seul moteur, deux lectures :
 *   - hub     : une station de l'enseigne proche = SYNERGIE ; un autre hub de l'enseigne proche = cannibalisation.
 *   - station : les mesures seules, sans note ni verdict (décision du 24/12/2026), avec les stations de la même route et leur côté.
 * Jamais de note sur une donnée inventée.
 */
import { nomsEnseigne } from '@/lib/territoire/referentiel'
import { gouvernoratDeDelegation } from '@/lib/territoire/perimetre'
import { Prisma } from '@prisma/client'
import { platformDb } from '@/lib/db'
import { hubsWorkspace } from './hubs-workspace'
import type { SessionUser, StationDTO } from '@/lib/types'
import { compteDansLeReseau } from '@/lib/statut-station'
import { stationFieldKnown } from '@/lib/station-source'
import { positionPrecise } from '@/lib/proximite-stations'
import { lignesAxe } from '@/lib/road-axes'
import { loadCompetitionReference } from './competition-reference'
import { coteDe, memeCote, placeSurRoute } from '@/lib/cote-route'
import { CERCLES_KM, type CritereFiche, type Evaluation, type FichePoint, type ObjectifPoint, type QualiteDonnee, type RouteDuPoint } from '@/lib/fiche-point-types'

/** Poids d'un hub, par défaut (réglables dans une étape suivante). */
const POIDS_HUB: Record<CritereFiche['cle'], number> = { population: 30, acces: 20, reseau: 20, concurrence: 20, hubs: 10, parc: 0 }
const RAYON_ROUTE_KM = 10
const DENSE = 1500, PERIURBAIN = 300

function km(aLat: number, aLng: number, bLat: number, bLng: number) {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)))
}
function segM(p: [number, number], a: [number, number], b: [number, number]) {
  const k = Math.cos(p[1] * Math.PI / 180) * 111320, K = 110540
  const ax = a[0] * k, ay = a[1] * K, bx = b[0] * k, by = b[1] * K, px = p[0] * k, py = p[1] * K, dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy
  let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0; t = Math.max(0, Math.min(1, t))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

// Axes : 269 tracés, mis en cache 10 minutes (le référentiel change rarement).
let cacheAxes: { at: number; axes: { code: string; famille: string | null; lignes: [number, number][][] }[] } | null = null
async function axes() {
  if (cacheAxes && Date.now() - cacheAxes.at < 600_000) return cacheAxes.axes
  const rows = await platformDb.roadAxis.findMany({ select: { code: true, famille: true, segments: true } })
  cacheAxes = { at: Date.now(), axes: rows.map(r => ({ code: r.code, famille: r.famille, lignes: lignesAxe(r.segments) })) }
  return cacheAxes.axes
}

// Par code : « Ezzouhour » existe à Tunis et à Kasserine, le nom seul pouvait donner le parc de l'autre.
async function parcDelegation(code: string | undefined): Promise<{ vehicules: number | null; qualite: QualiteDonnee }> {
  const rows = code ? await platformDb.demographicDelegation.findMany({ where: { delegationCode: code }, select: { vehiclesLight: true, vehiclesUtility: true, vehiclesHeavy: true, vehiclesBuses: true, vehiclesMotorcycles: true, demonstration: true } }).catch(() => []) : []
  const vehicules = rows.flatMap(r => [r.vehiclesLight, r.vehiclesUtility, r.vehiclesHeavy, r.vehiclesBuses, r.vehiclesMotorcycles]).reduce<number | null>((t, v) => v == null ? t : (t ?? 0) + v, null)
  return { vehicules, qualite: vehicules == null ? 'INDISPONIBLE' : rows.some(r => r.demonstration) ? 'DEMONSTRATION' : 'REEL' }
}

/** Note d'un hub : seules les mesures réelles ou estimées depuis une source réelle comptent, les poids restants sont rééchelonnés. */
function evaluerHub({ pop3, proches, enseigne3, hubs, parc, habitants }: {
  pop3: number; proches: FichePoint['axes']; enseigne3: number; hubs: { h: { code: string; name: string }; d: number }[]; parc: { vehicules: number | null; qualite: QualiteDonnee }; habitants: number | null
}): Evaluation {
  const accesNote = !proches.length ? 25 : (() => { const a = proches[0], f = a.famille ?? ''
    const classe = f === 'A' ? 70 : f === 'RN' || f === 'X' ? 100 : f === 'RR' ? 80 : 60   // autoroute : peu accessible pour un hub urbain
    return Math.round(classe * (a.relation === 'SUR_AXE' ? 1 : a.distanceM <= 300 ? 0.8 : 0.6)) })()
  const criteres: CritereFiche[] = [
    { cle: 'population', libelle: 'Population à 3 km', note: Math.min(100, Math.round(pop3 / 800)), poids: POIDS_HUB.population, qualite: 'ESTIME',
      explication: `${pop3.toLocaleString('fr-FR')} habitants estimés à 3 km (population 2024 des délégations, répartie à la surface). 100 dès 80 000.` },
    { cle: 'acces', libelle: 'Accès routier', note: accesNote, poids: POIDS_HUB.acces, qualite: 'REEL',
      explication: proches.length ? `${proches[0].code} à ${proches[0].distanceM} m (${proches[0].relation === 'SUR_AXE' ? 'sur l’axe' : 'à proximité'}).` : 'Aucun axe numéroté à 600 m : voirie urbaine.' },
    { cle: 'reseau', libelle: 'Synergie avec le réseau', note: [20, 60, 80, 100][Math.min(3, enseigne3)], poids: POIDS_HUB.reseau, qualite: 'REEL', explication: `${enseigne3} station(s) de l’enseigne à 3 km : elles orientent leurs clients vers le hub.` },
    { cle: 'concurrence', libelle: 'Concurrence des services (garages)', note: null, poids: POIDS_HUB.concurrence, qualite: 'INDISPONIBLE', explication: 'Garages et centres auto non relevés dans ce secteur : critère exclu du score (modèle garages-services-auto.xlsx).' },
    { cle: 'hubs', libelle: 'Éloignement des autres hubs', note: !hubs.length ? 100 : hubs[0].d < 3 ? 0 : hubs[0].d < 10 ? 50 : 100, poids: POIDS_HUB.hubs, qualite: 'REEL',
      explication: hubs.length ? `Hub le plus proche : ${hubs[0].h.name}, à ${hubs[0].d.toFixed(1).replace('.', ',')} km.` : 'Aucun autre hub enregistré dans votre espace.' },
    { cle: 'parc', libelle: 'Parc automobile', note: parc.qualite === 'REEL' && parc.vehicules != null && habitants ? Math.min(100, Math.round(parc.vehicules / habitants * 250)) : null, poids: POIDS_HUB.parc, qualite: parc.qualite,
      explication: parc.qualite === 'REEL' ? `${parc.vehicules!.toLocaleString('fr-FR')} véhicules dans la délégation.` : parc.qualite === 'DEMONSTRATION' ? 'Parc de démonstration : affiché, jamais noté.' : 'Parc de la délégation non disponible.' },
  ]
  const notes = criteres.filter(c => c.note != null && c.poids > 0), poidsAppliques = notes.reduce((t, c) => t + c.poids, 0)
  const score = poidsAppliques ? Math.round(notes.reduce((t, c) => t + c.note! * c.poids, 0) / poidsAppliques) : null
  return { criteres, score, poidsAppliques, verdict: score == null || poidsAppliques < 40 ? 'INSUFFISANT' : score >= 70 ? 'FAVORABLE' : score >= 45 ? 'A_ETUDIER' : 'DEFAVORABLE' }
}

/** Route numérotée du terrain et stations posées dessus, avec leur côté. */
function routeDuPoint(p: [number, number], axe: FichePoint['axes'][number] | undefined, tracesAxes: { code: string; lignes: [number, number][][] }[], dist: { s: StationDTO; d: number }[], ancre: string): RouteDuPoint | null {
  if (!axe || axe.distanceM > 300) return null
  const lignes = tracesAxes.filter(a => a.code === axe.code).flatMap(a => a.lignes), ici = placeSurRoute(p, lignes)
  if (!ici) return null
  return { axe: axe.code, distanceM: axe.distanceM, cote: coteDe(ici),
    stations: dist.filter(({ s, d }) => d <= RAYON_ROUTE_KM && (s.roadLinks ?? []).some(l => l.code === axe.code && l.relation !== 'NEARBY')).map(({ s, d }) => {
      const point: [number, number] = [s.lng, s.lat], place = placeSurRoute(point, lignes)
      return { nom: s.name, enseigne: s.brandName, couleur: s.brandColor, propre: s.brandSlug === ancre, distanceKm: Math.round(d * 100) / 100, memeCote: place && place.metres <= 300 ? memeCote(p, ici, point, place) : null }
    }) }
}

type Zone = { code: string; nom: string; gouv: string | null; pop: number | null; aire: number; inter1: number; inter3: number; inter5: number; contient: boolean }

/** Contexte chargé une fois pour un lot de points : référentiel des stations et hubs de l'espace. */
export type ContexteFiche = { ref: Awaited<ReturnType<typeof loadCompetitionReference>>; ws: Awaited<ReturnType<typeof hubsWorkspace>> | null }
export async function contexteFiche(actor: SessionUser): Promise<ContexteFiche> {
  const [ref, ws] = await Promise.all([loadCompetitionReference(actor), hubsWorkspace(actor, { context: false }).catch(() => null)])
  return { ref, ws }
}

export async function fichePoint(actor: SessionUser, lat: number, lng: number, objectif: ObjectifPoint, contexte?: ContexteFiche): Promise<FichePoint> {
  const ctx = contexte ?? await contexteFiche(actor)
  const avertissements: string[] = []
  const p: [number, number] = [lng, lat]
  // ---- Territoire et population (répartition surfacique des délégations, population 2024 réelle) ----
  const zones = await platformDb.$queryRaw<Zone[]>(Prisma.sql`
    WITH pt AS (SELECT ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326) AS g), ds AS (SELECT id FROM "AdministrativeDataset" WHERE active LIMIT 1)
    SELECT a.code, a.name AS nom, g.name AS gouv,
      NULLIF(regexp_replace(coalesce(a.properties->>'population_2024',''),'[^0-9]','','g'),'')::int AS pop,
      ST_Area(a.geometry::geography) AS aire,
      ST_Area(ST_Intersection(a.geometry::geography, ST_Buffer(pt.g::geography, 1000))) AS inter1,
      ST_Area(ST_Intersection(a.geometry::geography, ST_Buffer(pt.g::geography, 3000))) AS inter3,
      ST_Area(ST_Intersection(a.geometry::geography, ST_Buffer(pt.g::geography, 5000))) AS inter5,
      ST_Covers(a.geometry, pt.g) AS contient
    FROM "AdministrativeArea" a JOIN ds ON a."datasetId" = ds.id CROSS JOIN pt
    LEFT JOIN "AdministrativeArea" g ON g."datasetId" = a."datasetId" AND g.code = a."parentCode"
    WHERE a.level = 'delegation' AND ST_DWithin(a.geometry::geography, pt.g::geography, 5000)`)
  const trouvee = zones.find(z => z.contient) ?? null, { noms } = await nomsEnseigne(actor.tenantId)
  // Noms de l'enseigne, retrouvés par le code de la délégation et de son gouvernorat.
  const ici = trouvee && { ...trouvee, nom: noms.get(trouvee.code) ?? trouvee.nom, gouv: noms.get(gouvernoratDeDelegation(trouvee.code) ?? '') ?? trouvee.gouv }
  if (!ici) avertissements.push('Le point n’est dans aucune délégation du référentiel (mer, frontière ou coordonnées à vérifier).')
  const population = CERCLES_KM.map(k => ({ km: k, habitants: Math.round(zones.reduce((t, z) => t + (z.pop && z.aire ? z.pop * Number(k === 1 ? z.inter1 : k === 3 ? z.inter3 : z.inter5) / Number(z.aire) : 0), 0)) }))
  const densite = ici?.pop && ici.aire ? ici.pop / (Number(ici.aire) / 1e6) : null
  // ---- Axes à 600 m ----
  const proches: FichePoint['axes'] = []
  for (const a of await axes()) {
    let best = Infinity
    for (const l of a.lignes) for (let i = 1; i < l.length; i++) { const [x0, y0] = l[i - 1], [x1, y1] = l[i]; if (Math.abs(x0 - lng) > 0.02 && Math.abs(x1 - lng) > 0.02) continue; if (Math.abs(y0 - lat) > 0.02 && Math.abs(y1 - lat) > 0.02) continue; best = Math.min(best, segM(p, l[i - 1], l[i])) }
    if (best <= 600) proches.push({ code: a.code, famille: a.famille, distanceM: Math.round(best), relation: best <= 60 ? 'SUR_AXE' : 'PROCHE' })
  }
  proches.sort((a, b) => a.distanceM - b.distanceM)
  // Tracés : axes numérotés passant à 2 km, coupés à ~6 km du point (pour vérifier le tracé à l'œil).
  const traces: FichePoint['traces'] = []
  for (const a of await axes()) {
    const lignes = a.lignes.flatMap(l => { const out: [number, number][][] = []; let cur: [number, number][] = []
      for (const c of l) { if (Math.abs(c[0] - lng) < 0.07 && Math.abs(c[1] - lat) < 0.055) cur.push(c); else { if (cur.length > 1) out.push(cur); cur = [] } }
      if (cur.length > 1) out.push(cur); return out })
    if (lignes.some(l => l.some((c, i) => i > 0 && segM(p, l[i - 1], c) <= 2000))) traces.push({ code: a.code, famille: a.famille, lignes })
  }
  // ---- Stations (référentiel accessible à l'espace, positions fiables, en service ou état non établi) ----
  const ref = ctx.ref
  const ancre = ref.ownBrand
  const enService = ref.stations.filter(s => positionPrecise(s) && compteDansLeReseau(s.status, stationFieldKnown(s, 'status')))
  const dist = enService.map(s => ({ s, d: km(lat, lng, s.lat, s.lng) })).sort((a, b) => a.d - b.d)
  const stations = CERCLES_KM.map(k => { const dans = dist.filter(x => x.d <= k); const pe: Record<string, number> = {}; for (const { s } of dans) pe[s.brandSlug ?? '?'] = (pe[s.brandSlug ?? '?'] ?? 0) + 1
    return { km: k, enseigne: pe[ancre] ?? 0, concurrentes: dans.length - (pe[ancre] ?? 0), parEnseigne: pe } })
  const pe = dist.find(x => x.s.brandSlug === ancre), pc = dist.find(x => x.s.brandSlug !== ancre)
  // ---- Milieu (en attendant la couche des cités : densité de la délégation et voisinage bâti) ----
  // Une délégation vaste et peu dense peut contenir une ville : 3 stations ou plus à 1 km signalent un tissu urbain.
  const milieu: FichePoint['territoire']['milieu'] = (densite ?? 0) >= DENSE || stations[0].enseigne + stations[0].concurrentes >= 3 ? 'AGGLOMERATION' : (densite ?? 0) >= PERIURBAIN || stations[1].enseigne + stations[1].concurrentes >= 3 ? 'PERIURBAIN' : 'LIAISON'
  const aireKm2 = ici ? Number(ici.aire) / 1e6 : 0
  if (milieu === 'AGGLOMERATION' && (densite ?? 0) < DENSE && aireKm2 > 100)
    avertissements.push(`Le point est en ville, mais la délégation ${ici?.nom} est vaste (${Math.round(aireKm2)} km²) et peu dense : la répartition à la surface sous-estime nettement la population. Chiffre à remplacer par la couche des cités.`)
  // ---- Corridor (hors agglomération, sur un axe) : stations à 10 km, rattachées au même axe ----
  let corridor: FichePoint['corridor'] = null
  const axePrincipal = proches.find(a => a.relation === 'SUR_AXE' || a.distanceM <= 300)
  if (objectif === 'hub' && milieu === 'LIAISON' && axePrincipal) {
    const surAxe = (s: StationDTO) => (s.roadLinks ?? []).some(l => l.code === axePrincipal.code && l.relation !== 'NEARBY')
    const c = dist.filter(x => x.d <= 10 && surAxe(x.s))
    corridor = { axe: axePrincipal.code, enseigne: c.filter(x => x.s.brandSlug === ancre).length, concurrentes: c.filter(x => x.s.brandSlug !== ancre).length }
  }
  // ---- Hubs de l'enseigne ----
  // Hubs existants de l'espace (sites « hub existant » non archivés, cloisonnés par tenant) ; ceux du jeu de démonstration sont écartés.
  const ws = ctx.ws
  const hubsSites = (ws?.sites ?? []).filter(x => x.kind === 'EXISTING_HUB' && !x.archived && Number.isFinite(x.lat) && Number.isFinite(x.lng))
  const hubsDemo = hubsSites.filter(x => x.dataMode === 'DEMO').length
  if (hubsDemo) avertissements.push(`${hubsDemo} hub(s) de démonstration ignoré(s) dans le calcul d’éloignement.`)
  const hubsDist = hubsSites.filter(x => x.dataMode !== 'DEMO').map(x => ({ h: { code: x.code, name: x.name }, d: km(lat, lng, x.lat as number, x.lng as number) })).sort((a, b) => a.d - b.d)
  // ---- Parc automobile de la délégation, pour un hub (noté seulement s'il n'est pas de démonstration) ----
  const parc = objectif === 'hub' ? await parcDelegation(ici?.code) : null
  const evaluation = parc && evaluerHub({ pop3: population[1].habitants, proches, enseigne3: stations[1].enseigne, hubs: hubsDist, parc, habitants: ici?.pop ?? null })
  if (evaluation && evaluation.poidsAppliques < 60) avertissements.push(`Seuls ${evaluation.poidsAppliques} points de poids sur 100 reposent sur des données réelles : score indicatif.`)
  if (ref.restricted) avertissements.push(`Votre périmètre est restreint (${ref.scopeLabel}) : des stations hors périmètre ne sont pas comptées.`)
  return {
    objectif, point: { lat, lng },
    territoire: { gouvernorat: ici?.gouv ?? null, delegation: ici?.nom ?? null, delegationCode: ici?.code ?? null, densite: densite ? Math.round(densite) : null, milieu, milieuSource: 'Densité de la délégation (population 2024) et stations voisines, en attendant la couche des cités' },
    population, traces, axes: proches.slice(0, 4), stations,
    voisines: dist.filter(x => x.d <= 5).slice(0, 120).map(({ s, d }) => ({ lat: s.lat, lng: s.lng, nom: s.name, enseigne: s.brandName, couleur: s.brandColor, propre: s.brandSlug === ancre, distanceKm: Math.round(d * 100) / 100 })),
    plusProcheEnseigne: pe ? { code: pe.s.code, nom: pe.s.name, distanceKm: Math.round(pe.d * 100) / 100 } : null,
    plusProcheConcurrente: pc ? { code: pc.s.code, nom: pc.s.name, enseigne: pc.s.brandName, distanceKm: Math.round(pc.d * 100) / 100 } : null,
    corridor,
    hubs: { total: hubsDist.length, plusProche: hubsDist[0] ? { code: hubsDist[0].h.code, nom: hubsDist[0].h.name, distanceKm: Math.round(hubsDist[0].d * 10) / 10 } : null },
    route: objectif === 'station' ? routeDuPoint(p, proches[0], await axes(), dist, ancre) : null,
    evaluation, avertissements, calculeLe: new Date().toISOString(),
  }
}
