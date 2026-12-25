/**
 * Registre de terrain (25/12/2026) : des lieux relevés, avec leurs constats datés. Deux registres, un seul moteur.
 *   INFORMEL : points de vente informels (Shadow Market).  GARAGE : garages, ateliers et hubs de l'enseigne (Mobility Hubs).
 * Trois états, tirés des relevés : repéré à distance, vu sur place, disparu ou fermé. SEULS les lieux vus sur place entrent dans les
 * calculs : une fiche trouvée en ligne dit où aller voir, elle ne prouve rien.
 * Décision de l'utilisateur (25/12/2026) : seuls comptent le point et son influence. Aucun volume n'est demandé ni gardé.
 * On note un lieu, jamais une personne : un numéro de téléphone ou une plaque est refusé à la saisie.
 */
import { z } from 'zod'
import { enCsv } from './csv'
import { distance, kmEntre, lirePosition, mesurables, type Point, type StationCarte } from './stations-carte'

const constat = (vu: string, disparu: string, aideDisparu: string) => ({
  REPERE: { libelle: 'Repéré à distance', aide: 'Vu en ligne ou signalé. À vérifier sur place, hors calcul.' },
  VU: { libelle: 'Vu sur place', aide: vu },
  DISPARU: { libelle: disparu, aide: aideDisparu },
})
/** Tout ce qui distingue un registre de l'autre : ses mots, ses types, et ce qu'on y relève. */
export const REGISTRES = {
  INFORMEL: {
    titre: 'Points informels', module: 'Shadow Market', un: 'point', des: 'points', prefixe: 'PI', fichier: 'points-informels', services: false, produits: true, defaut: 'BIDONS', fin: 'qui ne vend plus',
    types: { BIDONS: 'Bidons au bord de la route', KIOSQUE: 'Kiosque', GARAGE: 'Garage', EPICERIE: 'Épicerie', CAMION_CITERNE: 'Camion-citerne', AUTRE: 'Autre' },
    etats: constat('Vente constatée sur le terrain. Compte dans les calculs.', 'Disparu', 'Plus de vente constatée sur place. Hors calcul.'),
    exemple: ['Sortie de ville, côté droit vers Sbikha', 'Bidons au bord de la route', '35.674684, 10.094902', 'Repéré en ligne', '2026-12-24', 'Après le rond-point'],
  },
  GARAGE: {
    titre: 'Garages et ateliers', module: 'Mobility Hubs', un: 'garage', des: 'garages', prefixe: 'GA', fichier: 'garages', services: true, produits: false, defaut: 'GARAGE', fin: 'fermé',
    types: { GARAGE: 'Garage de mécanique', PNEUMATIQUES: 'Pneumatiques', VIDANGE: 'Vidange et graissage', LAVAGE: 'Lavage', CENTRE_AUTO: 'Centre auto', CONCESSION: 'Concession, agent de marque', AUTRE: 'Autre atelier', HUB: 'Hub de votre enseigne' },
    etats: constat('Activité constatée sur le terrain. Compte dans les calculs.', 'Fermé', 'Plus d’activité constatée sur place. Hors calcul.'),
    exemple: ['Route de Sousse, face au marché', 'Pneumatiques', '35.674684, 10.094902', 'Passage', '2026-12-24', 'Grande enseigne bleue', '', 'Pneus, Équilibrage'],
  },
} as const
export type Registre = keyof typeof REGISTRES
export type TypePoint = { [R in Registre]: keyof (typeof REGISTRES)[R]['types'] }[Registre]
export type Etat = 'REPERE' | 'VU' | 'DISPARU'
export const ORDRE_ETATS: Etat[] = ['REPERE', 'VU', 'DISPARU']
/** Un hub appartient à l'enseigne : il ne s'ajoute pas au socle commun et ne se propose pas. */
export const typesDe = (r: Registre, socle = false) => (Object.entries(REGISTRES[r].types) as [TypePoint, string][]).filter(([k]) => !socle || k !== 'HUB')
export const direType = (r: Registre, type: TypePoint) => (REGISTRES[r].types as Partial<Record<TypePoint, string>>)[type] ?? 'Autre'
export const direEtat = (r: Registre, etat: Etat) => REGISTRES[r].etats[etat]
export const SERVICES = { PNEUS: 'Pneus', EQUILIBRAGE: 'Équilibrage et géométrie', VIDANGE: 'Vidange', FREINS: 'Freins', BATTERIE: 'Batterie', DIAGNOSTIC: 'Diagnostic électronique', CLIMATISATION: 'Climatisation', MECANIQUE: 'Mécanique générale', CARROSSERIE: 'Carrosserie', LAVAGE: 'Lavage', DEPANNAGE: 'Dépannage' } as const
export type Service = keyof typeof SERVICES
export const ORDRE_SERVICES = Object.keys(SERVICES) as Service[]
/** Les mots d'un relevé papier, à côté des noms affichés. */
const AUTREMENT_DIT: Record<string, Service> = { pneumatique: 'PNEUS', geometrie: 'EQUILIBRAGE', parallelisme: 'EQUILIBRAGE', graissage: 'VIDANGE', huile: 'VIDANGE', freinage: 'FREINS', scanner: 'DIAGNOSTIC', moteur: 'MECANIQUE', tolerie: 'CARROSSERIE', peinture: 'CARROSSERIE', remorquage: 'DEPANNAGE' }
const lettres = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '')
/** « Pneus, vidange » : les services reconnus, et les mots qui ne le sont pas, à montrer plutôt qu'à perdre. */
export function reconnaitreServices(t: string): { services: Service[]; inconnus: string[] } {
  const trouves = new Set<Service>(), inconnus: string[] = []
  for (const mot of t.split(/[,;/+]/).map(m => m.trim()).filter(Boolean)) {
    const m = lettres(mot), s = m.length < 3 ? undefined : ORDRE_SERVICES.find(k => lettres(SERVICES[k]).startsWith(m) || lettres(k).startsWith(m)) ?? Object.entries(AUTREMENT_DIT).find(([dit]) => m.startsWith(dit))?.[1]
    if (s) trouves.add(s); else inconnus.push(mot)
  }
  return { services: ORDRE_SERVICES.filter(s => trouves.has(s)), inconnus }
}
/** « Face au marché ; pneus, vidange » : la dernière partie n'est lue comme des services que si l'un d'eux y est reconnu. */
export function separerServices(repere: string): { repere: string; services: Service[]; inconnus: string[] } {
  const i = repere.lastIndexOf(';'), lu = i < 0 ? null : reconnaitreServices(repere.slice(i + 1))
  return lu?.services.length ? { repere: repere.slice(0, i).trim(), ...lu } : { repere, services: [], inconnus: [] }
}
export const PRODUITS = { ESSENCE: 'Essence', GAZOLE: 'Gazole', GPL: 'GPL' } as const
export const DOUBLON_KM = 0.05
export const MAX_AJOUT = 100

const TELEPHONE = /(?<![\d.,])(?:\+?216[ .-]?)?(?:\d{2}[ -]?\d{3}[ -]?\d{3}|\d{2}\.\d{3}\.\d{3})(?![\d.,]*\d)/
const PLAQUE = /\d{1,3}\s*(?:تونس|TUN(?:IS)?|TU)\s*\d{1,4}(?!\d)/i
export const contientPersonnel = (t: string) => TELEPHONE.test(t) || PLAQUE.test(t)
const texte = (max: number, min = 0) => z.string().trim().min(min, 'Décrivez le lieu en quelques mots (3 caractères au moins).').max(max)
  .refine(t => !contientPersonnel(t), 'Pas de numéro de téléphone ni de plaque : on note un lieu, jamais une personne.')
const aujourdhui = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' })

export const releveSchema = z.object({
  etat: z.enum(['REPERE', 'VU', 'DISPARU']),
  le: z.iso.date('Indiquez la date du constat.').refine(d => d <= aujourdhui(), 'La date du constat est dans le futur.'),
  source: texte(120), note: texte(300),
  produits: z.array(z.object({ produit: z.enum(['ESSENCE', 'GAZOLE', 'GPL']), prixMillimes: z.number().int().min(100, 'Le prix se donne en millimes par litre.').max(10000).nullable() }).strict()).max(3),
}).strict()
  .refine(r => r.etat === 'VU' || !r.produits.length, 'Un produit et son prix se relèvent sur place.')
  .refine(r => new Set(r.produits.map(p => p.produit)).size === r.produits.length, 'Un seul relevé par produit.')
const pointSchema = z.tuple([z.number().min(7).max(12.5), z.number().min(30).max(38)], 'Placez le point sur la carte ou collez sa position.')
/** La position relevée sur place remplace celle d'un repérage à distance. */
const surPlace = (v: { releve: { etat: Etat }; point: unknown }) => !v.point || v.releve.etat === 'VU'
function schemas(r: Registre) {
  const { services, produits, types } = REGISTRES[r]
  const releve = releveSchema.refine(v => produits || !v.produits.length, 'Aucun prix ne se relève ici.')
  const fiche = z.object({
    type: z.enum(Object.keys(types) as [TypePoint]), repere: texte(120, 3), acces: texte(200), point: pointSchema,
    services: z.array(z.enum(ORDRE_SERVICES as [Service])).max(services ? ORDRE_SERVICES.length : 0).refine(l => new Set(l).size === l.length, 'Un service est coché deux fois.').default([]),
    reseau: texte(services ? 80 : 0).default(''),
  }).strict()
  const operation = z.discriminatedUnion('action', [
    z.object({ action: z.literal('FICHE'), data: fiche }).strict(),
    z.object({ action: z.literal('RELEVE'), data: z.object({ releve, point: pointSchema.nullable() }).strict().refine(surPlace, 'Seul un passage sur place change la position.') }).strict(),
    z.object({ action: z.literal('RETIRER_RELEVE'), data: z.object({ id: z.string().max(60) }).strict() }).strict(),
    z.object({ action: z.literal('PROPOSER') }).strict(),
  ])
  return { fiche, releve, ajout: z.object({ points: z.array(fiche.extend({ releve })).min(1).max(MAX_AJOUT) }).strict(), modification: z.object({ id: z.string().min(1).max(60), version: z.number().int().positive(), operation }).strict() }
}
export const SCHEMAS: Record<Registre, ReturnType<typeof schemas>> = { INFORMEL: schemas('INFORMEL'), GARAGE: schemas('GARAGE') }
export const decisionSchema = z.object({ id: z.string().min(1).max(60), version: z.number().int().positive(), accepter: z.boolean() }).strict()

export type FichePoint = z.infer<(typeof SCHEMAS)[Registre]['fiche']>
export type SaisieReleve = z.infer<typeof releveSchema>
export type Releve = SaisieReleve & { id: string; saisiPar: string; saisiLe: string }
export type Operation = z.infer<(typeof SCHEMAS)[Registre]['modification']>['operation']
export type PointTerrain = FichePoint & {
  id: string; code: string; version: number; gouvernorat: string; delegation: string; releves: Releve[]
  /** COMMUN : socle BLACK BARIL ; COMPLETE : point du socle repris par l'enseigne ; PRIVE : à l'enseigne seule. */
  origine: 'COMMUN' | 'COMPLETE' | 'PRIVE'; proposition: 'PROPOSE' | 'REFUSE' | null
}
export type Droits = { creer: boolean; modifier: boolean; supprimer: boolean; exporter: boolean }
export type EspacePoints = { registre: Registre; enseigne: string; auteur: string; points: PointTerrain[]; stations: StationCarte[]; stationsDisponibles: boolean; droits: Droits }
export type Proposition = PointTerrain & { enseigne: string }
export type EspaceSocle = EspacePoints & { propositions: Proposition[] }

/** Un atelier de pneus fait les pneus, même si personne n'a coché la case. */
const EVIDENTS: Partial<Record<TypePoint, Service>> = { PNEUMATIQUES: 'PNEUS', VIDANGE: 'VIDANGE', LAVAGE: 'LAVAGE' }
export const servicesDe = (p: Pick<PointTerrain, 'type' | 'services'>) => ORDRE_SERVICES.filter(s => p.services.includes(s) || EVIDENTS[p.type] === s)
export const lireServices = (v: unknown): Service[] => Array.isArray(v) ? ORDRE_SERVICES.filter(s => v.includes(s)) : []
export const direServices = (l: readonly Service[]) => l.map(s => SERVICES[s]).join(', ')
const relevesStockes = z.array(z.object({ etat: z.enum(['REPERE', 'VU', 'DISPARU']), le: z.string(), source: z.string(), note: z.string(), id: z.string(), saisiPar: z.string(), saisiLe: z.string(),
  produits: z.array(z.object({ produit: z.enum(['ESSENCE', 'GAZOLE', 'GPL']), prixMillimes: z.number().nullable() })) }))
export const lireReleves = (v: unknown): Releve[] => { const lu = relevesStockes.safeParse(v); return lu.success ? lu.data : [] }
/** Du plus récent au plus ancien. */
export const trierReleves = (releves: Releve[]) => [...releves].sort((a, b) => b.le.localeCompare(a.le) || b.saisiLe.localeCompare(a.saisiLe))
type AvecReleves = { releves: Releve[] }
/** Dernier passage sur le terrain. Un repérage en ligne, même plus récent, ne l'efface pas. */
export const dernierPassage = (p: AvecReleves) => trierReleves(p.releves).find(r => r.etat !== 'REPERE') ?? null
export const etatDe = (p: AvecReleves): Etat => dernierPassage(p)?.etat ?? 'REPERE'
export const compteDansLesCalculs = (p: AvecReleves) => etatDe(p) === 'VU'

export const voisins = (point: Point, points: PointTerrain[], km = DOUBLON_KM) => points.map(p => ({ point: p, km: kmEntre(point, p.point) })).filter(v => v.km <= km).sort((a, b) => a.km - b.km)
export const stationsProches = (point: Point, stations: StationCarte[], combien = 5) => mesurables(stations).map(station => ({ station, km: kmEntre(point, station.point!) })).sort((a, b) => a.km - b.km).slice(0, combien)

export type LigneCollee = { point: Point; repere: string }
/** Une ligne par point : « 36.71, 10.37 », ou un lien complet, puis éventuellement « ; repère ». */
export function lireListe(saisie: string): { lignes: LigneCollee[]; rejets: string[] } {
  const lignes: LigneCollee[] = [], rejets: string[] = []
  for (const brut of saisie.split(/\r?\n/)) {
    const ligne = brut.trim()
    if (!ligne) continue
    const entier = lirePosition(ligne)
    if (entier) { lignes.push({ point: entier, repere: '' }); continue }
    const coupes = [...ligne.matchAll(/\s*[;\t|]\s*|\s+[-–]\s+/g)].map(m => [ligne.slice(0, m.index).trim(), ligne.slice(m.index + m[0].length).trim()])
    const trouve = coupes.flatMap(([a, b]) => { const g = lirePosition(a), d = lirePosition(b); return g ? [{ point: g, repere: b }] : d ? [{ point: d, repere: a }] : [] })[0]
    if (trouve) lignes.push(trouve); else rejets.push(ligne.length > 60 ? `${ligne.slice(0, 60)}…` : ligne)
  }
  return { lignes, rejets }
}

export const direProduits = (r: SaisieReleve) => r.produits.map(p => [PRODUITS[p.produit], p.prixMillimes === null ? '' : `${p.prixMillimes} millimes/L`].filter(Boolean).join(', ')).join(' ; ')
export const ORIGINES = { COMMUN: 'Socle commun', COMPLETE: 'Socle commun, complété par vous', PRIVE: 'Votre enseigne seulement' } as const
export function pointsCsv(registre: Registre, points: PointTerrain[], stations: StationCarte[], nom: (code: string) => string) {
  const { services, produits } = REGISTRES[registre]
  return enCsv([
    ['Code', 'Repère', 'Type', 'État', 'Gouvernorat', 'Délégation', 'Accès', 'Latitude', 'Longitude', 'Dernier constat', 'Source', ...(produits ? ['Produits relevés'] : []), ...(services ? ['Services', 'Réseau ou marque'] : []), 'Station la plus proche', 'Distance', 'Origine'],
    ...points.map(p => { const [dernier] = trierReleves(p.releves), passage = dernierPassage(p) ?? dernier, [proche] = stationsProches(p.point, stations, 1), vendus = trierReleves(p.releves).find(r => r.produits.length)
      return [p.code, p.repere, direType(registre, p.type), direEtat(registre, etatDe(p)).libelle, nom(p.gouvernorat), nom(p.delegation), p.acces, p.point[1], p.point[0], passage?.le ?? '', passage?.source ?? '', ...(produits ? [vendus ? direProduits(vendus) : ''] : []), ...(services ? [direServices(servicesDe(p)), p.reseau] : []),
        proche ? `${proche.station.brandName} ${proche.station.name}` : '', proche ? distance(proche.km) : '', ORIGINES[p.origine]] }),
  ])
}
