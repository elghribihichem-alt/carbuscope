// Réseau routier allégé pour l'affichage urbain : quelle route voit un panneau, et où elle mène ensuite.
//   node tooling/preparer-reseau-conduite.cjs     lit data/reseau routier tunisie.geojson, écrit public/donnees/reseau-conduite.json
// Source : OpenStreetMap (autoroutes, routes nationales, principales et secondaires), sens uniques et ronds-points compris.
// Coordonnées en entiers, 1 = 0,00001 degré, écrites en écarts. Une arête : [départ, arrivée, 0 double sens, 1 sens unique ou 2 rond-point, nom, écarts des points intermédiaires…].
const fs = require('node:fs'), path = require('node:path')
const source = process.argv[2] ?? 'data/reseau routier tunisie.geojson', sortie = process.argv[3] ?? 'public/donnees/reseau-conduite.json'
const lignes = JSON.parse(fs.readFileSync(source, 'utf8')).features.filter(f => f.geometry?.type === 'LineString' && f.geometry.coordinates.length > 1)
const cle = p => `${p[0]},${p[1]}`, entier = v => Math.round(v * 1e5), TOLERANCE_M = 3
const passages = new Map()
for (const f of lignes) { const c = f.geometry.coordinates; c.forEach((p, i) => passages.set(cle(p), (passages.get(cle(p)) ?? 0) + (i === 0 || i === c.length - 1 ? 2 : 1))) }
// Douglas-Peucker : la forme de la route est gardée à 3 m près.
function alleger(points) {
  const garder = new Uint8Array(points.length), pile = [[0, points.length - 1]], k = Math.cos(points[0][1] * Math.PI / 180) * 111320
  garder[0] = garder[points.length - 1] = 1
  while (pile.length) {
    const [a, b] = pile.pop(), dx = (points[b][0] - points[a][0]) * k, dy = (points[b][1] - points[a][1]) * 110540, l = dx * dx + dy * dy
    let pire = 0, ou = -1
    for (let i = a + 1; i < b; i++) {
      const x = (points[i][0] - points[a][0]) * k, y = (points[i][1] - points[a][1]) * 110540, t = l ? Math.max(0, Math.min(1, (x * dx + y * dy) / l)) : 0, d = Math.hypot(x - t * dx, y - t * dy)
      if (d > pire) { pire = d; ou = i }
    }
    if (pire > TOLERANCE_M) { garder[ou] = 1; pile.push([a, ou], [ou, b]) }
  }
  return points.filter((_, i) => garder[i])
}
const noeuds = new Map(), coordonnees = [], noms = [''], rangs = new Map([['', 0]]), aretes = []
const noeud = p => { const c = cle(p); if (!noeuds.has(c)) { noeuds.set(c, coordonnees.length); coordonnees.push([entier(p[0]), entier(p[1])]) } return noeuds.get(c) }
const nomDe = p => { const n = [p.ref, p['name:fr'] ?? p.name_1 ?? (/[A-Za-z]/.test(p.name ?? '') ? p.name : '')].filter(Boolean).join(' · ').slice(0, 90); if (!rangs.has(n)) { rangs.set(n, noms.length); noms.push(n) } return rangs.get(n) }
for (const f of lignes) {
  const p = f.properties, giratoire = ['roundabout', 'circular'].includes(p.junction), unique = ['yes', '-1'].includes(p.oneway) || (giratoire && p.oneway !== 'no') || (p.highway === 'motorway' && p.oneway !== 'no')
  const c = p.oneway === '-1' ? [...f.geometry.coordinates].reverse() : f.geometry.coordinates
  let debut = 0
  for (let i = 1; i < c.length; i++) if (i === c.length - 1 || passages.get(cle(c[i])) > 1) {
    const forme = alleger(c.slice(debut, i + 1)), a = noeud(forme[0]), b = noeud(forme.at(-1)), ecarts = []
    let [x, y] = coordonnees[a]
    for (const q of forme.slice(1, -1)) { const u = entier(q[0]), v = entier(q[1]); ecarts.push(u - x, v - y); x = u; y = v }
    if (a !== b || ecarts.length) aretes.push([a, b, giratoire && unique ? 2 : unique ? 1 : 0, nomDe(p), ...ecarts])
    debut = i
  }
}
const plats = []; let x = 0, y = 0
for (const [u, v] of coordonnees) { plats.push(u - x, v - y); x = u; y = v }
fs.mkdirSync(path.dirname(sortie), { recursive: true })
fs.writeFileSync(sortie, JSON.stringify({ source: 'OpenStreetMap', noms, noeuds: plats, aretes }))
console.log(`${coordonnees.length} carrefours et bouts de route, ${aretes.length} tronçons, ${noms.length - 1} noms · ${(fs.statSync(sortie).size / 1e6).toFixed(1)} Mo → ${sortie}`)
