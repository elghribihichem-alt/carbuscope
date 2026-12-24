/**
 * Comptages routiers (24/12/2026). Un comptage = un nombre de véhicules par jour, en un point d'un axe, une année donnée.
 * - BLACK BARIL fournit les comptages officiels, communs à toutes les enseignes ;
 * - une enseigne peut ajouter les siens et des hypothèses pour simuler, visibles d'elle seule (option pilotée dans la console).
 * Une hypothèse n'est jamais mêlée à un comptage : autre dessin, autre libellé, stations calculées à part.
 * Une station est reliée au poste le plus proche SUR LE MÊME AXE, à 10 km au plus : un axe comme la RN1 traverse neuf gouvernorats,
 * un seul nombre ne peut pas le décrire en entier.
 */
import { z } from 'zod'
import { haversineKm } from './geo'
import { roadCodeSchema } from './station-roads'

export const NATURES = { COMPTAGE: 'Comptage', HYPOTHESE: 'Hypothèse' } as const
export type Nature = keyof typeof NATURES
export const RAYON_COMPTAGE_KM = 10

/** Du plus calme au plus chargé : une seule progression, du clair au foncé. Mêmes teintes sur la carte et dans le PDF. */
export const TRANCHES = [
  { max: 5_000, libelle: 'moins de 5 000', couleur: '#f2c14e' },
  { max: 20_000, libelle: '5 000 à 20 000', couleur: '#e8913a' },
  { max: 40_000, libelle: '20 000 à 40 000', couleur: '#d4572f' },
  { max: 80_000, libelle: '40 000 à 80 000', couleur: '#a62044' },
  { max: Infinity, libelle: '80 000 et plus', couleur: '#5b1230' },
] as const
export const rangTranche = (vehicules: number) => TRANCHES.findIndex(t => vehicules < t.max)
export const couleurTrafic = (vehicules: number) => TRANCHES[rangTranche(vehicules)].couleur

const texte = (max: number) => z.string().trim().max(max)
export const pointSchema = z.tuple([z.number().min(7.3).max(12.1), z.number().min(30).max(37.8)])
/** [longitude, latitude] */
export type Point = z.infer<typeof pointSchema>
const champs = z.object({
  nature: z.enum(['COMPTAGE', 'HYPOTHESE']),
  axe: roadCodeSchema,
  lieu: texte(120).min(2, 'Indiquez le lieu ou le poste, par exemple « PK 12, sortie de Msaken ».'),
  point: pointSchema,
  annee: z.number().int().min(1990, 'Année attendue entre 1990 et 2100.').max(2100, 'Année attendue entre 1990 et 2100.'),
  vehicules: z.number().int().min(1, 'Indiquez le nombre de véhicules par jour.').max(400_000, 'Plus de 400 000 véhicules par jour : vérifiez le nombre saisi.'),
  poidsLourds: z.number().min(0).max(100).nullable(),
  source: texte(240),
  url: z.union([z.literal(''), z.url({ protocol: /^https?$/, message: 'Lien attendu : https://…' }).max(800)]),
  note: texte(300),
}).strict()
const coherent = (c: { nature: Nature; annee: number; source: string }, ctx: z.RefinementCtx) => {
  if (c.nature !== 'COMPTAGE') return
  if (c.source.length < 2) ctx.addIssue({ code: 'custom', path: ['source'], message: 'Un comptage a besoin de sa source. Sans source, enregistrez-le comme hypothèse.' })
  if (c.annee > new Date().getFullYear()) ctx.addIssue({ code: 'custom', path: ['annee'], message: 'Un comptage ne peut pas dater d’une année à venir. Pour le futur, choisissez Hypothèse.' })
}
export const comptageSchema = champs.superRefine(coherent)
/** Fiche enregistrée : le gouvernorat est déduit de la position par le serveur. */
export const comptageStocke = champs.extend({ gouvernorat: z.string().regex(/^TN-\d{2}$/) })
export type ComptageSaisi = z.infer<typeof comptageSchema>
export type Comptage = z.infer<typeof comptageStocke> & { id: string; version: number; partage: boolean }
export const comptageEntree = z.object({ data: comptageSchema, fiche: z.object({ id: z.string().min(1).max(80), version: z.number().int().min(1) }).optional() }).strict()

export type TraceRoute = { id: string; axe: string; nom: string; gouvernorat: string; source: string; geometrie: Point[][] }
export type StationTrafic = {
  id: string; code: string; name: string; brandSlug: string | null; brandName: string; brandColor: string; own: boolean
  gouvernorat: string
  /** Axes desservis (sur l'axe ou par un accès) ; « à proximité » ne compte pas. */
  axes: string[]
  point: Point | null
  /** Position à relever : dessinée, jamais mesurée. */
  aRelever: boolean
  /** Ni fermée, ni en projet. */
  ouverte: boolean
}
export type EspaceTrafic = {
  enseigne: string
  gouvernorats: string[]
  comptages: Comptage[]
  traces: TraceRoute[]
  stations: StationTrafic[]
  stationsDisponibles: boolean
  /** Saisie de l'enseigne : `active` vient de la console, le reste de la Matrice. */
  saisie: { active: boolean; creer: boolean; modifier: boolean; supprimer: boolean }
  exporter: boolean
}

export const filtresSchema = z.object({ gouvernorat: z.string().max(10).default(''), axe: z.string().max(12).default(''), enseigne: z.string().max(80).default('') })
export type FiltresTrafic = z.infer<typeof filtresSchema>
export const nombre = (n: number, decimales = 0) => n.toLocaleString('fr-FR', { maximumFractionDigits: decimales }).replace(/\u202f/g, '\u00a0')
export const kmEntre = (a: Point, b: Point) => haversineKm(a[1], a[0], b[1], b[0])

export type Desserte = { station: StationTrafic; km: number }
/** Stations reliées à chaque comptage. Comptages et hypothèses sont traités séparément : simuler ne retire aucune station à une mesure. */
export function rattacherStations(comptages: Comptage[], stations: StationTrafic[]): Map<string, Desserte[]> {
  const resultat = new Map<string, Desserte[]>(comptages.map(c => [c.id, []]))
  const mesurables = stations.filter(s => s.point && !s.aRelever && s.ouverte)
  for (const nature of Object.keys(NATURES) as Nature[]) {
    const parAxe = new Map<string, Comptage[]>()
    for (const c of comptages) if (c.nature === nature) parAxe.set(c.axe, [...(parAxe.get(c.axe) ?? []), c])
    for (const station of mesurables) for (const axe of station.axes) {
      const proches = (parAxe.get(axe) ?? []).map(c => ({ c, km: kmEntre(station.point!, c.point) })).filter(x => x.km <= RAYON_COMPTAGE_KM)
        // Même endroit, à 50 m près : le comptage le plus récent l'emporte.
        .sort((a, b) => Math.round(a.km * 20) - Math.round(b.km * 20) || b.c.annee - a.c.annee)
      if (proches[0]) resultat.get(proches[0].c.id)!.push({ station, km: proches[0].km })
    }
  }
  for (const liste of resultat.values()) liste.sort((a, b) => a.km - b.km)
  return resultat
}

export type LigneComptage = { comptage: Comptage; stations: Desserte[]; miennes: number; autres: number; parStation: number | null }
export function analyserTrafic(espace: EspaceTrafic, filtres: FiltresTrafic) {
  const ici = (gouvernorat: string) => !filtres.gouvernorat || gouvernorat === filtres.gouvernorat
  const liens = rattacherStations(espace.comptages, espace.stations)
  const lignes: LigneComptage[] = espace.comptages.filter(c => ici(c.gouvernorat) && (!filtres.axe || c.axe === filtres.axe)).map(comptage => {
    const stations = liens.get(comptage.id) ?? [], miennes = stations.filter(s => s.station.own).length
    return { comptage, stations, miennes, autres: stations.length - miennes, parStation: stations.length ? Math.round(comptage.vehicules / stations.length) : null }
  }).sort((a, b) => (a.comptage.nature === b.comptage.nature ? 0 : a.comptage.nature === 'COMPTAGE' ? -1 : 1) || b.comptage.vehicules - a.comptage.vehicules)
  return {
    lignes,
    traces: espace.traces.filter(t => ici(t.gouvernorat) && (!filtres.axe || t.axe === filtres.axe)),
    stations: espace.stations.filter(s => ici(s.gouvernorat) && (!filtres.axe || s.axes.includes(filtres.axe)) && (!filtres.enseigne || (s.brandSlug ?? '') === filtres.enseigne)),
  }
}
export type AnalyseTrafic = ReturnType<typeof analyserTrafic>
/** Comptages et hypothèses reliés à une station, axe par axe. */
export function traficDeStation(espace: EspaceTrafic, station: StationTrafic) {
  const liens = rattacherStations(espace.comptages, [station])
  return station.axes.map(axe => ({ axe, valeurs: espace.comptages.filter(c => c.axe === axe && liens.get(c.id)?.length).map(c => ({ comptage: c, km: liens.get(c.id)![0].km })) }))
}
/** Tous les axes connus, dans l'ordre A, RN, RR, RL, voies express puis numéro. */
export function axesConnus(espace: Pick<EspaceTrafic, 'stations' | 'comptages' | 'traces'>): string[] {
  const rang = (code: string) => ['A', 'RN', 'RR', 'RL'].indexOf(/^[A-Z]+/.exec(code)?.[0] ?? '') + 1 || 9
  const numero = (code: string) => Number(/\d+/.exec(code)?.[0] ?? 0)
  return [...new Set([...espace.stations.flatMap(s => s.axes), ...espace.comptages.map(c => c.axe), ...espace.traces.map(t => t.axe)])]
    .sort((a, b) => rang(a) - rang(b) || numero(a) - numero(b) || a.localeCompare(b, 'fr'))
}
