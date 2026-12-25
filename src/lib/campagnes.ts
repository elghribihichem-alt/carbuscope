/**
 * Campagnes d'affichage (lot 15, 25/12/2026) : choisir des faces chez une ou plusieurs régies, chiffrer, comparer, proposer.
 *   - La face est l'unité louée ; la durée se compte en semaines de 7 jours (décisions de l'utilisateur, 23 et 25/12/2026).
 *   - Les prix sont ceux que l'enseigne ou son agence saisit, hors taxes. Chaque campagne garde les siens.
 *   - Aucun avis sans l'orientation de la face. Aucune audience calculée, aucun passage additionné.
 */
import { z } from 'zod'
import { formatDe, texte, type Face, type Panneau } from './affichage'
import { factureSchema } from './factures'
import { lireFace, sensProbable, type Acces, type Arrivee, type Reseau, type Sens } from './conduite'
import { casseNomStation } from './libelles-station'
import { distance, type StationCarte } from './stations-carte'

const montant = z.number('Indiquez un prix.').min(0, 'Le prix ne peut pas être négatif.').max(1_000_000, 'Prix trop élevé.')
const remise = z.object({ regie: z.string().max(80), pct: z.number().min(0, 'La remise va de 0 à 100 %.').max(100, 'La remise va de 0 à 100 %.') }).strict()
const remises = z.array(remise).max(100).refine(l => new Set(l.map(r => r.regie)).size === l.length, 'Une seule remise par régie.')
export const campagneSchema = z.object({
  nom: texte(80, 3, 'Donnez un nom à la campagne (3 caractères au moins).'), message: texte(60),
  debut: z.iso.date('Date de début invalide.').nullable(), semaines: z.number('Indiquez une durée.').int('La durée se compte en semaines entières.').min(1, 'Une semaine au moins.').max(52, '52 semaines au plus.'),
  budget: montant.nullable(), remises,
  faces: z.array(z.object({ panneauId: z.string().min(1).max(80), faceId: z.string().min(1).max(80), code: z.string().max(80), regie: z.string().max(80), prix: montant,
    /** Première et dernière semaine louées, comptées depuis 0. `a` vide : jusqu'à la fin. Une face peut entrer ou sortir en cours de campagne. */
    de: z.number().int().min(0).max(51).default(0), a: z.number().int().min(0).max(51).nullable().default(null) }).strict().refine(f => f.a === null || f.a >= f.de, 'La dernière semaine d’une face vient avant la première.')).max(300, '300 faces au plus.').refine(l => new Set(l.map(cleFace)).size === l.length, 'Une face est déjà dans la campagne.'),
  factures: z.array(factureSchema).max(100).default([]),
}).strict()
export type SaisieCampagne = z.infer<typeof campagneSchema>
export type FaceRetenue = SaisieCampagne['faces'][number]
export type Campagne = SaisieCampagne & { id: string; version: number; auteur: string; modifieeLe: string }
export const grilleSchema = z.object({
  defaut: montant.nullable(), remises,
  lignes: z.array(z.object({ regie: z.string().max(80), format: z.string().max(40), prix: montant }).strict()).max(500).refine(l => new Set(l.map(x => `${x.regie}|${x.format}`)).size === l.length, 'Un seul prix par régie et par format.'),
}).strict()
export type SaisieGrille = z.infer<typeof grilleSchema>
export type Grille = SaisieGrille & { version: number }
/** Hypothèse de départ fixée avec l'utilisateur le 23/12/2026 : 600 DT par face et par semaine, à remplacer par les vrais prix. */
export const GRILLE_DEPART: Grille = { version: 0, defaut: 600, lignes: [], remises: [] }
export type EspaceCampagnes = { campagnes: Campagne[]; grille: Grille }

export function cleFace(f: { panneauId: string; faceId: string }) { return `${f.panneauId}|${f.faceId}` }
export const direRegie = (r: string) => r || 'Régie inconnue'
export const direTaille = (f: string) => f || 'Format inconnu'
export const prixDe = (g: SaisieGrille, regie: string, format: string) => g.lignes.find(l => l.regie === regie && l.format === format)?.prix ?? g.defaut
export const remiseDe = (r: SaisieCampagne['remises'], regie: string) => r.find(x => x.regie === regie)?.pct ?? 0
const millime = (n: number) => Math.round(n * 1000) / 1000
export const coutFace = (prix: number, semaines: number, pct: number) => millime(prix * semaines * (1 - pct / 100))
/** Les semaines vraiment louées pour une face : elles seules se paient et se prouvent. */
export function periodeDe(c: Pick<SaisieCampagne, 'semaines'>, f: Pick<FaceRetenue, 'de' | 'a'>) { const a = Math.min(f.a ?? c.semaines - 1, c.semaines - 1); return { de: f.de, a, n: Math.max(0, a - f.de + 1) } }
export const direPeriode = ({ de, a, n }: ReturnType<typeof periodeDe>) => !n ? 'aucune' : n === 1 ? `${de + 1}` : `${de + 1} à ${a + 1}`
/** Une face ajoutée quand la campagne a commencé compte à partir de la prochaine semaine entière. */
export const semaineDEntree = (c: Pick<SaisieCampagne, 'debut' | 'semaines'>, jour: string) => !c.debut || jour <= c.debut ? 0 : Math.min(c.semaines - 1, Math.ceil((Date.parse(jour) - Date.parse(c.debut)) / 604_800_000))
export function finDe(debut: string | null, semaines: number) {
  if (!debut) return null
  const d = new Date(`${debut}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + semaines * 7 - 1)
  return d.toISOString().slice(0, 10)
}

// ---- Avis sur une face ----
export const AVIS = {
  DIRECTE: { libelle: 'Station à droite', argent: 'Conduit à une de nos stations' }, TRAVERSER: { libelle: 'Station à gauche', argent: 'Conduit à une de nos stations' }, DETOUR: { libelle: 'Détour ou demi-tour', argent: 'Conduit à une de nos stations' },
  CONCURRENT: { libelle: 'Un concurrent passe avant', argent: 'Un concurrent passe avant nous' },
  LOIN: { libelle: 'Annonce lointaine', argent: 'Loin de nos stations' }, AUCUNE: { libelle: 'Aucune station à nous', argent: 'Loin de nos stations' }, HORS_ROUTE: { libelle: 'Route non connue', argent: 'À confirmer' }, A_CONFIRMER: { libelle: 'À confirmer', argent: 'À confirmer' },
} as const
export type Avis = keyof typeof AVIS
export const ARGENT = ['Conduit à une de nos stations', 'Un concurrent passe avant nous', 'Loin de nos stations', 'À confirmer'] as const
export const LOIN_KM = 3
/** Ce que vaut un sens de circulation pour l'enseigne. Un détour : bien plus long par la route qu'à vol d'oiseau. */
export function avisSens({ notre, avant }: Sens): Exclude<Avis, 'HORS_ROUTE' | 'A_CONFIRMER'> {
  return !notre ? 'AUCUNE' : avant.length ? 'CONCURRENT' : notre.km > LOIN_KM ? 'LOIN' : notre.km > notre.direct * 1.5 + 0.3 ? 'DETOUR' : notre.droite ? 'DIRECTE' : 'TRAVERSER'
}
export type Vue = { cle: string; panneau: Panneau; face: Face; regie: string; format: string; sens: Sens[]; /** Orientation inconnue : le sens que laisse penser la direction écrite par la régie. */ probable: Sens | null; avis: Avis }
export const vueDe = (panneau: Panneau, face: Face, sens: Sens[], probable: Sens | null = null): Vue => ({ cle: cleFace({ panneauId: panneau.id, faceId: face.id }), panneau, face, regie: panneau.regie, format: formatDe(panneau), sens, probable: face.orientation ? null : probable, avis: !face.orientation ? 'A_CONFIRMER' : sens[0] ? avisSens(sens[0]) : 'HORS_ROUTE' })
/** Les faces d'un panneau, lues ensemble : deux faces dos à dos se voient dans deux sens opposés, l'une renseigne donc l'autre. */
export function vuesDuPanneau(p: Panneau, r: { reseau: Reseau; acces: Acces } | null): Vue[] {
  const lues = p.faces.map(f => { const sens = r ? lireFace(r.reseau, r.acces, p.point, f.orientation) : []; return { f, sens, probable: r && !f.orientation ? sensProbable(r.reseau, p.point, sens, f.direction, p.gouvernorat) : null } })
  return lues.map(({ f, sens, probable }, i) => {
    const dos = lues.length === 2 ? lues[1 - i] : null, vers = dos && (dos.f.orientation ? dos.sens[0] : dos.probable)?.vers
    // Les deux faces dites vers le même côté : la régie se contredit, on ne déduit rien.
    const contredit = dos && !f.orientation && !dos.f.orientation && probable && dos.probable?.vers === probable.vers
    return vueDe(p, f, sens, contredit ? null : probable ?? (vers ? sens.find(s => s.vers !== vers) ?? null : null))
  })
}
/** Les sens à étudier : le bon, sinon le probable, sinon les deux. */
export const sensUtiles = (v: Vue) => v.probable ? [v.probable] : v.sens
/** Ce que l'on sait du sens : 0 relevé, 1 déduit de la régie, 2 rien. */
export const doute = (v: Vue) => v.face.orientation ? 0 : v.probable ? 1 : 2
/** Les stations autour d'une face, par la route. Sens inconnu : la plus courte des deux distances, à confirmer. */
export type Autour = { route: boolean; stations: Arrivee[]; notre: Arrivee | null; concurrent: Arrivee | null }
export function autourDe(v: Vue): Autour {
  const parId = new Map<string, Arrivee>()
  for (const s of sensUtiles(v)) for (const a of s.stations) if (a.km < (parId.get(a.station.id)?.km ?? Infinity)) parId.set(a.station.id, a)
  const stations = [...parId.values()].sort((a, b) => a.km - b.km)
  return { route: v.sens.length > 0, stations, notre: stations.find(a => a.station.own) ?? null, concurrent: stations.find(a => !a.station.own) ?? null }
}
export const RAYONS = [0.5, 1, 2, 3, 5] as const
export const VOISINAGES = { NOTRE: 'Une de nos stations', CONCURRENT_SEUL: 'Seulement des concurrents', AUCUNE: 'Aucune station', HORS_ROUTE: 'Route non connue' } as const
export type Voisinage = keyof typeof VOISINAGES
export const voisinage = (a: Autour, rayon: number): Voisinage => !a.route ? 'HORS_ROUTE' : (a.notre?.km ?? Infinity) <= rayon ? 'NOTRE' : (a.concurrent?.km ?? Infinity) <= rayon ? 'CONCURRENT_SEUL' : 'AUCUNE'
/** « OLA ENERGY Kairouan 1 » porte déjà son enseigne : elle n'est pas répétée. */
export function direStation({ brandName, name }: Pick<StationCarte, 'brandName' | 'name'>) {
  const n = casseNomStation(name), [b, t] = [brandName, n].map(x => x.toLowerCase())
  return t.startsWith(`${b} `) ? `${brandName} ${n.slice(brandName.length + 1)}` : `${brandName} ${n}`
}
/** Une phrase, sans chiffre inventé : ce que rencontre le conducteur. */
export function direSens(s: Sens) {
  const nous = s.notre && `${casseNomStation(s.notre.station.name)} à ${distance(s.notre.km)} par la route, ${s.notre.droite ? 'à droite' : 'à gauche, il faut traverser'}`
  const eux = s.avant.length ? `${s.avant.slice(0, 2).map(a => `${direStation(a.station)} (${distance(a.km)})`).join(', ')}${s.avant.length > 2 ? ` et ${s.avant.length - 2} autre${s.avant.length > 3 ? 's' : ''}` : ''}` : ''
  if (!nous) return `Aucune de nos stations dans les 8 km qui suivent.${eux ? ` Le conducteur passe devant ${eux}.` : ''}`
  return `${nous}.${eux ? ` Il passe d’abord devant ${eux}.` : avisSens(s) === 'DETOUR' ? ` Un détour ou un demi-tour : ${distance(s.notre!.direct)} seulement à vol d’oiseau.` : ''}`
}

// ---- Où va l'argent ----
export type Ligne = { retenue: FaceRetenue; vue: Vue | null; pct: number; semaines: number; cout: number }
export type Part = { nom: string; faces: number; cout: number }
export function bilan(c: Pick<SaisieCampagne, 'faces' | 'semaines' | 'remises'>, vues: Map<string, Vue>) {
  const lignes = c.faces.map((retenue): Ligne => { const pct = remiseDe(c.remises, retenue.regie), semaines = periodeDe(c, retenue).n; return { retenue, vue: vues.get(cleFace(retenue)) ?? null, pct, semaines, cout: coutFace(retenue.prix, semaines, pct) } }), louees = lignes.reduce((n, l) => n + l.semaines, 0), total = millime(lignes.reduce((n, l) => n + l.cout, 0))
  const parts = (nom: (l: Ligne) => string) => { const m = new Map<string, Part>(); for (const l of lignes) { const n = nom(l), p = m.get(n) ?? { nom: n, faces: 0, cout: 0 }; m.set(n, { nom: n, faces: p.faces + 1, cout: millime(p.cout + l.cout) }) } return [...m.values()].sort((a, b) => b.cout - a.cout || b.faces - a.faces || a.nom.localeCompare(b.nom, 'fr')) }
  const argent = parts(l => l.vue ? AVIS[l.vue.avis].argent : 'À confirmer')
  return {
    lignes, total, /** Par face et par semaine louée. */ moyenne: louees ? Math.round(total / louees) : null,
    argent: ARGENT.flatMap(nom => argent.find(p => p.nom === nom) ?? []),
    stations: parts(l => l.vue && l.vue.avis !== 'A_CONFIRMER' ? (n => n ? casseNomStation(n) : 'Aucune de nos stations')(l.vue.sens[0]?.notre?.station.name) : 'À confirmer'),
    regies: parts(l => l.retenue.regie), gouvernorats: parts(l => l.vue?.panneau.gouvernorat ?? ''),
  }
}
export type Bilan = ReturnType<typeof bilan>

// ---- Comparer les régies ----
export type LigneRegie = { regie: string; panneaux: number; faces: number; gouvernorats: string[]; orientees: number; utiles: number; prixMoyen: number | null; formats: { format: string; faces: number; utiles: number; orientees: number; passages: [number, number] | null; prix: number | null; saisi: boolean }[] }
/** « Utiles » : faces dont l'orientation est connue et qui conduisent à une de nos stations sans concurrent avant elle. */
export const estUtile = (v: Vue) => AVIS[v.avis].argent === ARGENT[0]
export function comparerRegies(vues: Vue[], grille: SaisieGrille): LigneRegie[] {
  const regies = [...new Set(vues.map(v => v.regie))].sort((a, b) => Number(!a) - Number(!b) || a.localeCompare(b, 'fr'))
  return regies.map(regie => {
    const siennes = vues.filter(v => v.regie === regie), chiffrees = siennes.flatMap(v => prixDe(grille, regie, v.format) ?? [])
    return { regie, panneaux: new Set(siennes.map(v => v.panneau.id)).size, faces: siennes.length, gouvernorats: [...new Set(siennes.map(v => v.panneau.gouvernorat))].filter(Boolean), orientees: siennes.filter(v => v.face.orientation).length, utiles: siennes.filter(estUtile).length,
      prixMoyen: chiffrees.length ? millime(chiffrees.reduce((n, p) => n + p, 0) / chiffrees.length * (1 - remiseDe(grille.remises, regie) / 100)) : null,
      formats: [...new Set(siennes.map(v => v.format))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })).map(format => { const f = siennes.filter(v => v.format === format), passages = f.flatMap(v => v.face.passages ?? []); return { format, faces: f.length, utiles: f.filter(estUtile).length, orientees: f.filter(v => v.face.orientation).length, passages: passages.length ? [Math.min(...passages), Math.max(...passages)] as [number, number] : null, prix: prixDe(grille, regie, format), saisi: grille.lignes.some(l => l.regie === regie && l.format === format) } }) }
  })
}

// ---- Proposer une campagne ----
export type Demande = { budget: number; semaines: number; kmMax: number; confirmees: boolean; /** Vide : toutes. */ regies: string[]; formats: string[]; stations: string[] }
export type Retenue = { vue: Vue; sens: Sens; prix: number; cout: number }
export const ECARTS = { PRIX: 'sans prix saisi', ORIENTATION: 'à l’orientation inconnue', STATION: 'qui ne mènent à aucune station demandée à cette distance', DOUBLON: 'vues par les mêmes voitures qu’une face déjà retenue', BUDGET: 'au-dessus du budget restant' } as const
const RANG: Record<ReturnType<typeof avisSens>, number> = { DIRECTE: 0, TRAVERSER: 1, DETOUR: 2, CONCURRENT: 3, LOIN: 4, AUCUNE: 9 }
/**
 * Règles, dans l'ordre : une face par station avant d'en donner deux à la même ; la station à droite avant celle à gauche, puis le détour,
 * puis la face où un concurrent passe avant nous ; une face orientée, puis celle dont la régie donne la direction, puis les autres ; enfin la plus proche.
 * Deux faces qui voient passer les mêmes voitures vers la même station : une seule est retenue.
 */
export function proposer(vues: Vue[], d: Demande, grille: SaisieGrille) {
  const ecarts: Record<keyof typeof ECARTS, number> = { PRIX: 0, ORIENTATION: 0, STATION: 0, DOUBLON: 0, BUDGET: 0 }, parStation = new Map<string, Retenue[]>()
  const demandees = vues.filter(v => (!d.regies.length || d.regies.includes(v.regie)) && (!d.formats.length || d.formats.includes(v.format)))
  for (const vue of demandees) {
    if (d.confirmees && !vue.face.orientation) { ecarts.ORIENTATION++; continue }
    const prix = prixDe(grille, vue.regie, vue.format)
    if (prix === null) { ecarts.PRIX++; continue }
    const sens = sensUtiles(vue).filter(s => s.notre && s.notre.km <= d.kmMax && (!d.stations.length || d.stations.includes(s.notre.station.id))).sort((a, b) => RANG[avisSens(a)] - RANG[avisSens(b)] || a.notre!.km - b.notre!.km)[0]
    if (!sens) { ecarts.STATION++; continue }
    const id = sens.notre!.station.id
    parStation.set(id, [...parStation.get(id) ?? [], { vue, sens, prix, cout: coutFace(prix, d.semaines, remiseDe(grille.remises, vue.regie)) }])
  }
  const ordre = (a: Retenue, b: Retenue) => RANG[avisSens(a.sens)] - RANG[avisSens(b.sens)] || doute(a.vue) - doute(b.vue) || a.sens.notre!.km - b.sens.notre!.km || a.vue.cle.localeCompare(b.vue.cle)
  const files = [...parStation.values()].map(l => l.sort(ordre)), retenues: Retenue[] = []; let total = 0
  while (files.some(f => f.length)) for (const file of files.filter(f => f.length).sort((a, b) => ordre(a[0], b[0]))) {
    // Un tour donne au plus une face à chaque station.
    for (let x = file.shift(); x; x = file.shift()) {
      const memes = retenues.some(r => r.sens.notre!.station.id === x!.sens.notre!.station.id && (r.sens.voies.includes(x!.sens.voies[0]) || x!.sens.voies.includes(r.sens.voies[0])))
      if (memes) { ecarts.DOUBLON++; continue }
      if (total + x.cout > d.budget) { ecarts.BUDGET++; continue }
      retenues.push(x); total = millime(total + x.cout); break
    }
  }
  return { retenues, total, ecarts, examinees: demandees.length }
}
export const enFace = (v: Vue, prix: number, de = 0): FaceRetenue => ({ panneauId: v.panneau.id, faceId: v.face.id, code: v.face.code, regie: v.regie, prix, de, a: null })
