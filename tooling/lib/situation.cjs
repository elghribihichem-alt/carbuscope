// Situation d'une station : PROPOSITION automatique, à confirmer dans la console. Module pur (ni base, ni réseau).
// Mesures reprises de situation-stations.cjs : localités OSM, axes numérotés, contours bâtis corroborés, densité de la délégation.
//   AUTOROUTE · PORTE_DE_VILLE · GRANDE_ROUTE · CENTRE_VILLE · QUARTIER · VILLAGE  (libellés : src/lib/situation.ts)
// Les mots relevés sur le terrain (nom, adresse) passent avant la géométrie quand ils sont explicites.
const fs = require('node:fs')
const SEUIL = { city: 1500, town: 800, village: 300 }, CENTRE = { city: 700, town: 400 }, PORTE = { city: 4000, town: 2000 }
const RANG = { city: 'ville', town: 'petite ville', village: 'village' }
const SURFACE_MAX_KM2 = 8, CORROBORATION_M = 1000, DENSE = 1500, SUR_AXE_M = 80, BANLIEUE_M = 5000, BANLIEUE_DENSE_M = 8000
const K = 110540, kx = lat => Math.cos(lat * Math.PI / 180) * 111320
const dist = (a, b) => { const k = kx((a[1] + b[1]) / 2); return Math.hypot((a[0] - b[0]) * k, (a[1] - b[1]) * K) }
const segM = (p, a, b) => { const k = kx(p[1]), ax = a[0] * k, ay = a[1] * K, dx = b[0] * k - ax, dy = b[1] * K - ay, px = p[0] * k, py = p[1] * K, l = dx * dx + dy * dy, t = Math.max(0, Math.min(1, l ? ((px - ax) * dx + (py - ay) * dy) / l : 0)); return Math.hypot(px - ax - t * dx, py - ay - t * dy) }
const dansAnneau = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) c = !c } return c }
const polys = f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
const dansPoly = (p, f) => polys(f).some(pl => dansAnneau(p, pl[0]) && !pl.slice(1).some(h => dansAnneau(p, h)))
const auBord = (p, f) => { let m = Infinity; for (const pl of polys(f)) for (const r of pl) for (let i = 1; i < r.length; i++) m = Math.min(m, segM(p, r[i - 1], r[i])); return m }
const aire = f => { let s = 0; for (const pl of polys(f)) { const r = pl[0], k = kx(r[0][1]); let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] * k) * (r[i][1] * K) - (r[i][0] * k) * (r[j][1] * K); s += Math.abs(a) / 2 } return s / 1e6 }
const boite = pts => { const b = { o: 1e9, s: 1e9, e: -1e9, n: -1e9 }; for (const [x, y] of pts) { b.o = Math.min(b.o, x); b.e = Math.max(b.e, x); b.s = Math.min(b.s, y); b.n = Math.max(b.n, y) } return b }
const pres = (b, p, m) => { const d = m / 90000; return p[0] >= b.o - d && p[0] <= b.e + d && p[1] >= b.s - d && p[1] <= b.n + d }
const net = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
const m0 = v => v < 1000 ? `${Math.round(v)} m` : `${(v / 1000).toFixed(1).replace('.', ',')} km`

// Anciens codes d'axes encore présents dans les fiches : GP et P → RN, MC et C → RR (même règle que src/lib/station-roads.ts).
const canoniser = c => { const m = /^(GP|P|N|MC|RC|C|A|RN|RR|RL|X|Z)0*(\d*)(.*)$/.exec(String(c).toUpperCase().replace(/[\s.]/g, '')); return m ? `${({ GP: 'RN', P: 'RN', N: 'RN', MC: 'RR', RC: 'RR', C: 'RR' })[m[1]] ?? m[1]}${m[2]}${m[3]}` : String(c) }
const cle = t => net(t).toLowerCase().replace(/^(la|le|les|el|al|l)\s+/, '').replace(/[^a-z0-9]/g, '')
const ecart = (a, b) => { let l = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(l[j] + 1, n[j - 1] + 1, l[j - 1] + (a[i - 1] !== b[j - 1])); l = n } return l[b.length] }
/** Même lieu malgré l'écriture : Jemmal / Jemmel, Skhira / Shkira, Cherarda / Echrarda. */
const memeLieu = (a, b) => { const x = cle(a), y = cle(b); return x.length > 2 && y.length > 2 && (x === y || (Math.min(x.length, y.length) >= 5 && ecart(x, y) <= 2)) }

function charger(dossier = 'data/situation') {
  const emp = JSON.parse(fs.readFileSync(`${dossier}/emprises-tunisie.geojson`, 'utf8')).features
  const axes = JSON.parse(fs.readFileSync(`${dossier}/axes-tunisie.geojson`, 'utf8')).features
  return {
    contours: emp.filter(f => f.properties.type === 'AGGLOMERATION').map(f => ({ f, b: boite(polys(f).flatMap(pl => pl[0])), km2: aire(f) })),
    localites: emp.filter(f => f.properties.type === 'LOCALITE' && SEUIL[f.properties.place]).map(f => ({ nom: f.properties.nom, place: f.properties.place, p: f.geometry.coordinates })),
    axes: axes.flatMap(f => f.geometry.coordinates.map(l => ({ code: f.properties.code, l, b: boite(l) }))), corro: new Map(),
  }
}
function corrobore(ref, c) {
  if (!ref.corro.has(c)) ref.corro.set(c, ref.localites.some(l => pres(c.b, l.p, CORROBORATION_M) && (dansPoly(l.p, c.f) || auBord(l.p, c.f) <= CORROBORATION_M)))
  return ref.corro.get(c)
}
function reperesDuTexte(t) {
  const r = []
  if (/ROND.?POINT/.test(t)) r.push('ROND_POINT')
  if (/CARREFOUR|CROISEMENT/.test(t)) r.push('CARREFOUR')
  if (/\bLOUAGES?\b/.test(t)) r.push('GARE_LOUAGES')
  if (/\bPORT\b/.test(t)) r.push('PORT')
  if (/AEROPORT/.test(t)) r.push('AEROPORT')
  if (/ZONE INDUS|\bZ\.?I\b/.test(t)) r.push('ZONE_INDUSTRIELLE')
  if (/ZONE TOUR/.test(t)) r.push('ZONE_TOURISTIQUE')
  return r
}
/**
 * @param s {name,address,lat,lng,territoryCheck,roadLinks,densite,delegation}  → null si la position n'est pas fiable.
 * OpenStreetMap note « village » de vrais bourgs (Jemmal, Soliman, Sbiba) : le chef-lieu d'une délégation est traité comme une petite ville,
 * sauf aux portes d'une grande ville (Mnihla, Djebel Jelloud, Zarzouna), où c'est un quartier.
 */
function proposer(ref, s) {
  if (String(s.territoryCheck ?? '').startsWith('POSITION_')) return null
  const p = [s.lng, s.lat], t = `${net(s.name)} | ${net(s.address)}`, reperes = reperesDuTexte(t)
  const axes = new Map()
  for (const a of ref.axes) if (pres(a.b, p, 600)) for (let i = 1; i < a.l.length; i++) { const d = segM(p, a.l[i - 1], a.l[i]); if (d <= 600 && d < (axes.get(a.code) ?? 1e9)) axes.set(a.code, d) }
  const lies = (s.roadLinks ?? []).filter(l => l.relation === 'ON_AXIS').map(l => canoniser(l.code))
  const surAxe = [...new Set([...lies, ...[...axes].filter(([, d]) => d <= SUR_AXE_M).map(([c]) => c)])]
  const surAutoroute = lies.some(c => /^A\d/.test(c)), grand = surAxe.find(c => /^(RN|RR|A\d|X|Z)/.test(c))
  const brutes = ref.localites.map(l => ({ ...l, d: dist(p, l.p) })).sort((a, b) => a.d - b.d), banlieue = brutes.some(l => l.place === 'city' && l.d < ((s.densite ?? 0) >= DENSE ? BANLIEUE_DENSE_M : BANLIEUE_M))
  const locs = brutes.map(l => l.place === 'village' && l.d < 12000 && !banlieue && s.delegation && memeLieu(l.nom, s.delegation) ? { ...l, place: 'town', chefLieu: true } : l)
  const ville = locs.find(l => l.place !== 'village'), village = locs.find(l => l.place === 'village'), dense = (s.densite ?? 0) >= DENSE
  const contour = ref.contours.some(c => c.km2 < SURFACE_MAX_KM2 && pres(c.b, p, 0) && dansPoly(p, c.f) && corrobore(ref, c))
  const dit = { autoroute: /AUTOROUTE|HIGHWAY|\bA[134]\b/.test(t), porte: /\b(SORTIE|ENTREE)\b/.test(net(s.name)), centre: /CENTRE.?VILLE/.test(t), cite: /\bCITE\b/.test(t), pk: /\b(PK|KM) ?\d/.test(t) }
  const o = (situation, confiance, raison) => ({ situation, confiance, raison, reperes })
  const pv = ville ? `${ville.nom ?? 'localité'} (${ville.chefLieu ? 'chef-lieu' : RANG[ville.place]}) à ${m0(ville.d)}` : 'aucune ville proche'
  if (dit.porte) return o('PORTE_DE_VILLE', surAutoroute ? 'MOYENNE' : 'FORTE', `le nom dit « sortie » ou « entrée »${surAutoroute ? ', mais sur une autoroute' : ''}`)
  if (surAutoroute) return o('AUTOROUTE', dit.autoroute ? 'FORTE' : 'MOYENNE', `sur l’axe ${lies.find(c => /^A\d/.test(c))}`)
  if (dit.autoroute && !dit.centre) return o('AUTOROUTE', 'MOYENNE', 'l’adresse cite l’autoroute')
  if (ville && ville.d <= CENTRE[ville.place]) return o('CENTRE_VILLE', reperes.includes('ZONE_INDUSTRIELLE') ? 'FAIBLE' : dit.centre || (!ville.chefLieu && ville.d <= CENTRE[ville.place] / 2) ? 'FORTE' : 'MOYENNE', reperes.includes('ZONE_INDUSTRIELLE') ? `${pv}, mais l’adresse dit « zone industrielle »` : pv)
  const enVille = (ville && ville.d <= SEUIL[ville.place]) || dense
  if (enVille) {
    if (dit.centre && !dense) return o('CENTRE_VILLE', 'MOYENNE', `l’adresse dit « centre ville » · ${pv}`)
    return o('QUARTIER', contour || dense ? 'FORTE' : 'MOYENNE', dense ? `délégation dense, ${Math.round(s.densite)} hab/km² · ${pv}` : pv)
  }
  if (village && village.d <= SEUIL.village * 2 && !(ville && ville.d <= PORTE[ville.place])) return o('VILLAGE', village.d <= SEUIL.village && !/\bAV(ENUE)?\b/.test(t) ? 'FORTE' : 'MOYENNE', `${village.nom ?? 'village'} à ${m0(village.d)}`)
  if (ville && ville.d <= PORTE[ville.place]) {
    if (dit.centre) return o('CENTRE_VILLE', 'FAIBLE', `l’adresse dit « centre ville », mais ${pv}`)
    if (contour || dit.cite) return o('QUARTIER', 'FAIBLE', `zone habitée · ${pv}`)
    return o('PORTE_DE_VILLE', grand && !dit.pk ? 'MOYENNE' : 'FAIBLE', `${pv}${grand ? ` · sur ${grand}` : ''}`)
  }
  if (dit.centre || contour) return o('VILLAGE', 'FAIBLE', `${dit.centre ? 'l’adresse dit « centre ville »' : 'zone habitée'}, loin d’une ville · ${pv}`)
  return o('GRANDE_ROUTE', grand ? 'FORTE' : 'FAIBLE', grand ? `sur ${grand} · ${pv}` : `aucun axe numéroté à ${SUR_AXE_M} m · ${pv}`)
}
module.exports = { charger, proposer, reperesDuTexte, memeLieu, canoniser }
