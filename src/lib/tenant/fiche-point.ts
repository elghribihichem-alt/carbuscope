/**
 * Moteur « fiche d'un point » : tout se mesure DEPUIS le point, pour une nouvelle station ou pour un hub de services.
 * Les mesures seules, sans note ni verdict (décisions des 24 et 25/12/2026) :
 *   - station : les stations de la même route et leur côté.
 *   - hub     : les garages et ateliers autour, et les hubs de l'enseigne.
 */
import { nomsEnseigne } from '@/lib/territoire/referentiel'
import { gouvernoratDeDelegation } from '@/lib/territoire/perimetre'
import { Prisma } from '@prisma/client'
import { platformDb } from '@/lib/db'
import { compteDansLesCalculs, etatDe, ORDRE_SERVICES, servicesDe, type PointTerrain } from '@/lib/registre-terrain'
import { allows } from './matrix-policy'
import { pointsAccessibles } from './registre-terrain'
import type { SessionUser, StationDTO } from '@/lib/types'
import { compteDansLeReseau } from '@/lib/statut-station'
import { stationFieldKnown } from '@/lib/station-source'
import { positionPrecise } from '@/lib/proximite-stations'
import { lignesAxe } from '@/lib/road-axes'
import { loadCompetitionReference } from './competition-reference'
import { coteDe, memeCote, placeSurRoute } from '@/lib/cote-route'
import { CERCLES_KM, type FichePoint, type GaragesDuPoint, type ObjectifPoint, type RouteDuPoint } from '@/lib/fiche-point-types'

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

/** Garages à 5 km. Un hub de l'enseigne n'est pas un concurrent : il est mesuré à part. */
function garagesDuPoint(lat: number, lng: number, points: PointTerrain[]): GaragesDuPoint {
  const max = CERCLES_KM[CERCLES_KM.length - 1]
  const proches = points.filter(g => g.type !== 'HUB' && etatDe(g) !== 'DISPARU').map(g => ({ g, vu: compteDansLesCalculs(g), d: km(lat, lng, g.point[1], g.point[0]) })).filter(x => x.d <= max).sort((a, b) => a.d - b.d)
  const vus3 = proches.filter(x => x.vu && x.d <= 3)
  return {
    cercles: CERCLES_KM.map(k => ({ km: k, vus: proches.filter(x => x.vu && x.d <= k).length, aVerifier: proches.filter(x => !x.vu && x.d <= k).length })),
    services: ORDRE_SERVICES.map(service => ({ service, nombre: vus3.filter(x => servicesDe(x.g).includes(service)).length })).filter(s => s.nombre),
    proches: proches.slice(0, 200).map(({ g, vu, d }) => ({ lat: g.point[1], lng: g.point[0], repere: g.repere, type: g.type, vu, distanceKm: Math.round(d * 100) / 100 })),
  }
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

/** Contexte chargé une fois pour un lot de points : stations, et garages si l'enseigne a accès à Mobility Hubs. */
export type ContexteFiche = { ref: Awaited<ReturnType<typeof loadCompetitionReference>>; garages: PointTerrain[] | null }
export async function contexteFiche(actor: SessionUser): Promise<ContexteFiche> {
  const [ref, garages] = await Promise.all([loadCompetitionReference(actor), actor.tenantId && allows(actor.matrix, 'hubs') ? pointsAccessibles('GARAGE', actor, actor.tenantId) : null])
  return { ref, garages }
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
  // ---- Garages autour, et hubs ouverts de l'enseigne ----
  const releves = objectif === 'hub' ? ctx.garages : null
  const hubsDist = releves?.filter(g => g.type === 'HUB' && compteDansLesCalculs(g)).map(h => ({ h, d: km(lat, lng, h.point[1], h.point[0]) })).sort((a, b) => a.d - b.d)
  if (ref.restricted) avertissements.push(`Votre périmètre est restreint (${ref.scopeLabel}) : des stations hors périmètre ne sont pas comptées.`)
  return {
    objectif, point: { lat, lng },
    territoire: { gouvernorat: ici?.gouv ?? null, delegation: ici?.nom ?? null, delegationCode: ici?.code ?? null, densite: densite ? Math.round(densite) : null, milieu, milieuSource: 'Densité de la délégation (population 2024) et stations voisines, en attendant la couche des cités' },
    population, traces, axes: proches.slice(0, 4), stations,
    voisines: dist.filter(x => x.d <= 5).slice(0, 120).map(({ s, d }) => ({ lat: s.lat, lng: s.lng, nom: s.name, enseigne: s.brandName, couleur: s.brandColor, propre: s.brandSlug === ancre, distanceKm: Math.round(d * 100) / 100 })),
    plusProcheEnseigne: pe ? { code: pe.s.code, nom: pe.s.name, distanceKm: Math.round(pe.d * 100) / 100 } : null,
    plusProcheConcurrente: pc ? { code: pc.s.code, nom: pc.s.name, enseigne: pc.s.brandName, distanceKm: Math.round(pc.d * 100) / 100 } : null,
    corridor,
    garages: releves && garagesDuPoint(lat, lng, releves),
    hubs: hubsDist ? { total: hubsDist.length, plusProche: hubsDist[0] ? { code: hubsDist[0].h.code, nom: hubsDist[0].h.repere, distanceKm: Math.round(hubsDist[0].d * 10) / 10, lat: hubsDist[0].h.point[1], lng: hubsDist[0].h.point[0] } : null } : null,
    route: objectif === 'station' ? routeDuPoint(p, proches[0], await axes(), dist, ancre) : null,
    avertissements, calculeLe: new Date().toISOString(),
  }
}
