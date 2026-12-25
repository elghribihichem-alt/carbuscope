/**
 * Dossiers de terrain, pour une station (Opportunity Radar, 24/12/2026) ou pour un hub (Mobility Hubs, 25/12/2026) : le même parcours.
 * Un propriétaire propose son terrain, ou l'enseigne repère un lieu. L'enseigne ouvre le dossier au rendez-vous, regarde les mesures, recueille les avis, visite, puis décide avec un motif. L'objet central est le terrain, pas la personne.
 * Aucune distance minimale imposée, aucun chiffre prérempli : l'enseigne remplit et assume.
 */
import { z } from 'zod'
import type { Cote } from './cote-route'
import type { FichePoint, ObjectifPoint } from './fiche-point-types'
import { ORDRE_SERVICES, type Service } from './registre-terrain'
import { distance, kmEntre, nombre, type Point } from './stations-carte'

export const TITRES = { PROPRIETAIRE: 'Un seul propriétaire', HERITAGE: 'Héritage, plusieurs ayants droit', LOCATION: 'Terrain loué ou sous bail', AUTRE: 'Autre situation', A_PRECISER: 'À préciser' } as const
export const ORIGINES = { SIEGE: 'Venu au siège', CONTACT: 'Appel ou courrier', TERRAIN: 'Repéré par l’enseigne', AUTRE: 'Autre' } as const
export const SENS_AVIS = { POUR: 'Favorable', RESERVE: 'Avec réserve', CONTRE: 'Défavorable' } as const
export const SENS_DECISION = { A_VISITER: 'À visiter', FAVORABLE: 'Accord', REFUSEE: 'Refus' } as const
export const ETATS = { A_ETUDIER: 'À étudier', A_VISITER: 'À visiter', FAVORABLE: 'Accord', REFUSEE: 'Refus', SIGNEE: 'Contrat signé' } as const
export type Etat = keyof typeof ETATS

/** Ce que l'enseigne veut construire : les surfaces et façades courantes en dépendent. */
export const ACTIVITES = { A_PRECISER: 'À préciser', DISTRIBUTION: 'Carburant seulement', LAVAGE_1: 'Carburant, lavage et graissage, un pont', LAVAGE_2: 'Carburant, lavage et graissage, deux ponts' } as const
export const LIEUX_HUB = { A_PRECISER: 'À préciser', STATION: 'Dans une de vos stations', TERRAIN: 'Terrain à construire', LOCAL: 'Local existant à aménager' } as const

/**
 * La fiche de visite : ce qui se vérifie sur place ou auprès de l'administration. Textes lus le 24/12/2026 : règlements d'urbanisme de
 * communes (voir REPERES) et cahier des charges environnemental (JORT n° 22 du 17 mars 2006). Aucun ne donne de distance aux écoles,
 * aux hôpitaux ou aux habitations : la fiche dit à qui la demander, elle n'en invente pas.
 */
export type GroupeVisite = { groupe: string; points: { id: string; libelle: string; aide: string }[] }
export const VISITE: GroupeVisite[] = [
  { groupe: 'Route et accès', points: [
    { id: 'visibilite', libelle: 'La station se verra de loin, dans les deux sens', aide: 'Regarder depuis la route : arbres, bâtiments, virage.' },
    { id: 'entrees', libelle: 'Entrée et sortie séparées, un camion peut manœuvrer', aide: 'Mesurer la façade utile et la profondeur.' },
    { id: 'voie', libelle: 'La route fait au moins 20 m de large', aide: 'Règle courante des règlements d’urbanisme. Celui de la commune décide.' },
    { id: 'carrefour', libelle: 'Le terrain n’est pas à un carrefour', aide: 'Interdit dans les règlements d’urbanisme lus.' },
    { id: 'acces', libelle: 'Accès à la route autorisable', aide: 'Route nationale, régionale ou autoroute : demander au ministère de l’Équipement.' }] },
  { groupe: 'Terrain et autorisations', points: [
    { id: 'urbanisme', libelle: 'Le plan d’aménagement permet une station dans cette zone', aide: 'Demander en mairie le règlement de la zone et le certificat de vocation.' },
    { id: 'titre', libelle: 'Titre de propriété clair, accord de tous les ayants droit', aide: 'Demander une copie du titre.' },
    { id: 'permis', libelle: 'Permis de bâtir possible', aide: 'Commune, ou gouvernorat hors zone communale.' },
    { id: 'voisinage', libelle: 'Voisinage compatible : habitations, école, hôpital, ligne à haute tension', aide: 'Noter les distances, puis demander celles exigées à la Protection civile et à la commune.' }] },
  { groupe: 'Raccordements et environnement', points: [
    { id: 'electricite', libelle: 'Électricité suffisante', aide: 'STEG.' },
    { id: 'eau', libelle: 'Eau et défense contre l’incendie', aide: 'SONEDE ; plans à faire valider par la Protection civile.' },
    { id: 'eaux_usees', libelle: 'Eaux usées vers le réseau public, sinon fosse étanche', aide: 'Cahier des charges environnemental, article 6.' },
    { id: 'deshuileur', libelle: 'Place pour un déshuileur-désableur', aide: 'Obligatoire : cahier des charges environnemental, article 7.' },
    { id: 'huiles', libelle: 'Endroit couvert et accessible pour les huiles usagées', aide: 'Cahier des charges environnemental, article 11.' },
    { id: 'telecom', libelle: 'Réseau téléphonique pour le paiement et la surveillance', aide: 'Essayer les opérateurs sur place.' }] },
  { groupe: 'Marché', points: [
    { id: 'passage', libelle: 'Passage observé sur la route', aide: 'Compter aux heures de pointe, et noter le jour et l’heure.' },
    { id: 'concurrents', libelle: 'Concurrents proches observés', aide: 'Affluence, horaires, services.' },
    { id: 'accord', libelle: 'Intention du propriétaire confirmée par écrit', aide: 'Vente, location ou gérance : ce qu’il attend.' }] },
]
/** Un hub ne vend pas de carburant : aucun règlement n'a été lu pour lui, la fiche dit donc seulement à qui demander. */
export const VISITE_HUB: GroupeVisite[] = [
  { groupe: 'Accès et place', points: [
    { id: 'visibilite', libelle: 'Le hub se verra depuis la route', aide: 'Regarder dans les deux sens : arbres, bâtiments, virage.' },
    { id: 'entrees', libelle: 'Entrée et sortie faciles', aide: 'Un véhicule remorqué doit pouvoir entrer.' },
    { id: 'attente', libelle: 'Place pour les voitures qui attendent', aide: 'Compter les places, sans gêner la rue ni les pompes.' },
    { id: 'atelier', libelle: 'Place et hauteur pour les ponts élévateurs', aide: 'Mesurer la hauteur libre et la longueur des postes.' }] },
  { groupe: 'Lieu et autorisations', points: [
    { id: 'urbanisme', libelle: 'La zone permet un atelier', aide: 'Demander en mairie le règlement de la zone.' },
    { id: 'titre', libelle: 'Titre ou bail clair, accord de tous les ayants droit', aide: 'Demander une copie.' },
    { id: 'permis', libelle: 'Travaux autorisables', aide: 'Commune, ou gouvernorat hors zone communale.' },
    { id: 'voisinage', libelle: 'Voisinage compatible avec le bruit', aide: 'Habitations, école, hôpital : noter les distances.' }] },
  { groupe: 'Raccordements et environnement', points: [
    { id: 'electricite', libelle: 'Électricité suffisante pour les ponts et le compresseur', aide: 'STEG.' },
    { id: 'eau', libelle: 'Eau suffisante, surtout avec un lavage', aide: 'SONEDE.' },
    { id: 'eaux_usees', libelle: 'Évacuation des eaux huileuses prévue', aide: 'Demander à l’ANPE et à l’ONAS ce qui est exigé.' },
    { id: 'huiles', libelle: 'Endroit couvert pour les huiles, batteries et pneus usagés', aide: 'Demander à l’ANPE comment les faire collecter.' }] },
  { groupe: 'Marché', points: [
    { id: 'garages', libelle: 'Garages voisins observés', aide: 'Services, affluence, horaires. Ajoutez-les dans l’onglet Garages et ateliers.' },
    { id: 'passage', libelle: 'Passage observé', aide: 'Compter aux heures de pointe, et noter le jour et l’heure.' },
    { id: 'equipe', libelle: 'Mécaniciens qualifiés trouvables sur place', aide: 'Demander aux centres de formation de la région.' },
    { id: 'accord', libelle: 'Intention du propriétaire confirmée par écrit', aide: 'Vente, location ou gérance. Sans objet dans une de vos stations.' }] },
]
/** Tout ce qui distingue un dossier de station d'un dossier de hub. */
export const OBJETS = {
  station: { module: 'Opportunity Radar', prefixe: 'DT', api: '/api/radar/demandes', apiPoint: '/api/radar/fiche-point', activites: ACTIVITES as Record<string, string>, visite: VISITE, prevu: 'Station prévue',
    mots: { titre: 'Demandes de terrain', pdf: 'Demande de terrain', nouveau: 'Nouvelle demande', tous: 'Toutes les demandes', liste: 'Liste des demandes', le: 'la demande', recu: 'Demande reçue le', carte: 'Terrains proposés', demandeur: 'Propriétaire ou demandeur', deja: 'Terrain déjà proposé', saisie: 'Le terrain proposé', vide: 'Aucune demande pour le moment.', selection: 'Aucune demande dans cette sélection.', ouvrir: 'Ouvrez une demande sur la carte ou dans la liste.',
      aide: 'Un propriétaire propose son terrain : ouvrez sa demande pendant le rendez-vous, avec la position du terrain. Les mesures, les avis, la visite et la décision restent dans le même dossier, visible par votre enseigne seulement.' } },
  hub: { module: 'Mobility Hubs', prefixe: 'DH', api: '/api/hubs/dossiers', apiPoint: '/api/hubs/fiche-point', activites: LIEUX_HUB as Record<string, string>, visite: VISITE_HUB, prevu: 'Lieu prévu',
    mots: { titre: 'Dossiers de hub', pdf: 'Dossier de hub', nouveau: 'Nouveau dossier', tous: 'Tous les dossiers', liste: 'Liste des dossiers', le: 'le dossier', recu: 'Ouvert le', carte: 'Emplacements de hub', demandeur: 'Propriétaire ou contact (facultatif)', deja: 'Emplacement déjà étudié', saisie: 'L’emplacement du hub', vide: 'Aucun dossier pour le moment.', selection: 'Aucun dossier dans cette sélection.', ouvrir: 'Ouvrez un dossier sur la carte ou dans la liste.',
      aide: 'Un hub peut s’ouvrir dans une de vos stations, dans un local existant ou sur un terrain. Les mesures, les avis, la visite, le compte et la décision restent dans le même dossier, visible par votre enseigne seulement.' } },
} as const
export const ETATS_POINT = { CONFORME: 'Conforme', VIGILANCE: 'À surveiller', BLOQUANT: 'Bloquant' } as const

const texte = (max: number) => z.string().trim().max(max)
const obligatoire = (max: number, message: string) => texte(max).min(2, message)
const jour = (nom: string) => z.iso.date(`${nom} : date attendue.`).refine(d => d <= new Date(Date.now() + 36e5).toISOString().slice(0, 10), `${nom} : la date est dans le futur.`)
const positif = (nom: string, max: number) => z.number(`${nom} : nombre attendu.`).min(0, `${nom} : nombre positif attendu.`).max(max, `${nom} : valeur trop grande.`).nullable()
const dossierDe = (o: ObjectifPoint) => z.object({
  demandeur: o === 'station' ? obligatoire(120, 'Indiquez le nom du propriétaire ou du demandeur.') : texte(120), telephone: texte(30).regex(/^[+\d\s().-]*$/, 'Téléphone : chiffres seulement.'),
  lieu: obligatoire(160, 'Décrivez l’emplacement en quelques mots.'), point: z.tuple([z.number().min(7).max(12.5), z.number().min(30).max(38)], 'Placez le terrain sur la carte.'),
  surfaceM2: positif('Surface', 1_000_000), facadeM: positif('Façade', 5_000), profondeurM: positif('Profondeur', 5_000), activite: z.enum(Object.keys(OBJETS[o].activites) as [keyof typeof ACTIVITES | keyof typeof LIEUX_HUB]),
  /** Services prévus, pour un hub. */
  services: z.array(z.enum(ORDRE_SERVICES as [Service])).max(o === 'hub' ? ORDRE_SERVICES.length : 0).default([]),
  titre: z.enum(Object.keys(TITRES) as [keyof typeof TITRES]), origine: z.enum(Object.keys(ORIGINES) as [keyof typeof ORIGINES]), recueLe: jour('Date de la demande'), note: texte(1000),
}).strict()
export type Dossier = z.infer<ReturnType<typeof dossierDe>>
export const avisSchema = z.object({ auteur: obligatoire(120, 'Indiquez qui donne cet avis.'), fonction: texte(120), sens: z.enum(['POUR', 'RESERVE', 'CONTRE']), texte: texte(600) }).strict()
const visiteDe = (o: ObjectifPoint) => z.object({
  le: jour('Date de la visite'), par: obligatoire(120, 'Indiquez qui a visité.'),
  points: z.partialRecord(z.enum(OBJETS[o].visite.flatMap(g => g.points.map(p => p.id)) as [string]), z.object({ etat: z.enum(['CONFORME', 'VIGILANCE', 'BLOQUANT']).nullable(), note: texte(300) }).strict()),
}).strict()
const commun = { autresRevenus: positif('Autres revenus', 100_000_000), charges: positif('Charges', 100_000_000), credit: positif('Crédit', 100_000_000), investissement: positif('Investissement', 10_000_000_000) }
const COMPTES = {
  station: z.object({ litresJour: positif('Litres par jour', 1_000_000), margeLitre: positif('Marge par litre', 10), ...commun }).strict(),
  hub: z.object({ vehiculesJour: positif('Véhicules par jour', 10_000), margeVehicule: positif('Marge par véhicule', 100_000), joursMois: positif('Jours ouverts par mois', 31), ...commun }).strict(),
}
export const decisionSchema = z.object({ sens: z.enum(['A_VISITER', 'FAVORABLE', 'REFUSEE']), par: obligatoire(120, 'Indiquez qui a décidé.'), motif: texte(600).min(5, 'Le motif est obligatoire.') }).strict()
export const contratSchema = z.object({ reference: texte(60).min(1, 'Indiquez la référence du contrat.'), signeLe: jour('Date de signature') }).strict()

/**
 * Suivi des autorisations, après un accord. Étapes données par l'utilisateur le 24/12/2026 (synthèse, ordre et liste à confirmer auprès
 * de l'administration) : rien n'est obligatoire dans l'écran, aucun ordre n'est imposé, une étape non remplie n'est jamais « en retard ».
 */
export const AUTORISATIONS = [
  { id: 'principe', libelle: 'Accord de principe', aide: 'Direction générale des hydrocarbures' },
  { id: 'protection_civile', libelle: 'Avis de la Protection civile', aide: 'Plans et sécurité incendie' },
  { id: 'anpe', libelle: 'Avis de l’ANPE', aide: 'Cahier des charges ou étude d’impact' },
  { id: 'equipement', libelle: 'Accès à la route', aide: 'Ministère de l’Équipement' },
  { id: 'permis', libelle: 'Permis de bâtir', aide: 'Commune, ou gouvernorat hors zone communale' },
  { id: 'reception', libelle: 'Réception et autorisation d’exploiter', aide: 'Visite de conformité avant l’ouverture' },
] as const
export const ETATS_AUTORISATION = { DEPOSEE: 'Demande déposée', OBTENUE: 'Obtenue', REFUSEE: 'Refusée' } as const
export const autorisationsSchema = z.partialRecord(z.enum(AUTORISATIONS.map(a => a.id)), z.object({
  etat: z.enum(['DEPOSEE', 'OBTENUE', 'REFUSEE']), le: jour('Date de l’étape').nullable(), reference: texte(60),
}).strict())
export type Autorisations = z.infer<typeof autorisationsSchema>
export const autorisationsObtenues = (a: Autorisations | null) => AUTORISATIONS.filter(x => a?.[x.id]?.etat === 'OBTENUE').length

export type Avis = z.infer<typeof avisSchema> & { id: string; le: string; saisiPar: string; saisiParId: string }
export type Visite = z.infer<ReturnType<typeof visiteDe>>
export type Compte = z.infer<(typeof COMPTES)[ObjectifPoint]>
export type Contrat = z.infer<typeof contratSchema>
/** Les chiffres du jour de la décision : ils ne bougent plus, même si le réseau change. */
export type Chiffres = {
  population3: number; stations: { km: number; miennes: number; autres: number }[]; mienne: { nom: string; km: number } | null; autre: { nom: string; km: number } | null
  route: { axe: string; cote: Cote | null; miennes: number; autres: number } | null
  /** Pour un hub, si le registre des garages est ouvert à l'enseigne. */
  garages?: { km: number; vus: number; aVerifier: number }[] | null
}
export type Decision = z.infer<typeof decisionSchema> & { le: string; saisiPar: string; chiffres: Chiffres }
export type Demande = Dossier & {
  numero: string; version: number; gouvernorat: string; delegation: string; creeLe: string; creePar: string
  avis: Avis[]; visite: Visite | null; compte: Compte | null; decisions: Decision[]; autorisations: Autorisations | null; contrat: Contrat | null
}
export type EspaceDemandes = { objet: ObjectifPoint; enseigne: string; auteur: string; auteurId: string; demandes: Demande[]; droits: { creer: boolean; modifier: boolean; supprimer: boolean; exporter: boolean } }

/** Ce qui est enregistré, relu avec tolérance : une demande partielle reste lisible. */
const stockeeDe = (o: ObjectifPoint) => dossierDe(o).extend({
  gouvernorat: z.string(), delegation: z.string(), creeLe: z.string(), creePar: z.string(), recueLe: z.string(),
  avis: z.array(z.custom<Avis>(v => avisSchema.strip().safeParse(v).success)).default([]), visite: z.custom<Visite>(v => !!v && typeof v === 'object').nullable().default(null),
  compte: (COMPTES[o] as z.ZodType<Compte>).nullable().default(null), decisions: z.array(z.custom<Decision>(v => decisionSchema.strip().safeParse(v).success)).default([]), autorisations: z.custom<Autorisations>(v => !!v && typeof v === 'object').nullable().default(null), contrat: z.custom<Contrat>(v => !!v && typeof v === 'object').nullable().default(null),
}).strip()

const operationDe = (o: ObjectifPoint) => z.discriminatedUnion('action', [
  z.object({ action: z.literal('DOSSIER'), data: dossierDe(o) }).strict(), z.object({ action: z.literal('AVIS'), data: avisSchema }).strict(), z.object({ action: z.literal('RETIRER_AVIS'), data: z.object({ id: z.string().max(60) }).strict() }).strict(),
  z.object({ action: z.literal('VISITE'), data: visiteDe(o) }).strict(), z.object({ action: z.literal('COMPTE'), data: COMPTES[o] as z.ZodType<Compte> }).strict(),
  z.object({ action: z.literal('DECISION'), data: decisionSchema }).strict(), z.object({ action: z.literal('AUTORISATIONS'), data: autorisationsSchema }).strict(), z.object({ action: z.literal('CONTRAT'), data: contratSchema.nullable() }).strict(),
])
export type Operation = z.infer<ReturnType<typeof operationDe>>
const schemas = (o: ObjectifPoint) => ({
  dossier: dossierDe(o), visite: visiteDe(o), compte: COMPTES[o] as z.ZodType<Compte>, stockee: stockeeDe(o),
  modification: z.object({ numero: z.string().regex(new RegExp(`^${OBJETS[o].prefixe}-\\d{4}-\\d{4,}$`)), version: z.number().int().min(1), operation: operationDe(o) }).strict(),
})
export const SCHEMAS: Record<ObjectifPoint, ReturnType<typeof schemas>> = { station: schemas('station'), hub: schemas('hub') }

export const etatDe = (d: Pick<Demande, 'decisions' | 'contrat'>): Etat => d.contrat ? 'SIGNEE' : d.decisions.at(-1)?.sens ?? 'A_ETUDIER'

/** Une demande déjà vue tout près : l'enseigne retrouve sa décision d'alors. */
export const RAYON_MEMOIRE_KM = 1
export const demandesProches = (demandes: Demande[], point: Point, sauf?: string) => demandes.filter(d => d.numero !== sauf).map(demande => ({ demande, km: kmEntre(point, demande.point) })).filter(x => x.km <= RAYON_MEMOIRE_KM).sort((a, b) => a.km - b.km)

export function chiffresDe(f: FichePoint): Chiffres {
  return {
    population3: f.population.find(p => p.km === 3)?.habitants ?? 0, stations: f.stations.map(s => ({ km: s.km, miennes: s.enseigne, autres: s.concurrentes })),
    mienne: f.plusProcheEnseigne && { nom: f.plusProcheEnseigne.nom, km: f.plusProcheEnseigne.distanceKm }, autre: f.plusProcheConcurrente && { nom: `${f.plusProcheConcurrente.enseigne} ${f.plusProcheConcurrente.nom}`, km: f.plusProcheConcurrente.distanceKm },
    route: f.route && { axe: f.route.axe, cote: f.route.cote, miennes: f.route.stations.filter(s => s.propre).length, autres: f.route.stations.filter(s => !s.propre).length },
    ...(f.objectif === 'hub' ? { garages: f.garages && f.garages.cercles } : {}),
  }
}

/** « Si ce n'est pas nous, c'est une autre enseigne » : les deux cas, en nombre de stations à 3 km, jamais en ventes. */
export function deuxCas(c: Chiffres): { cas: 'AUJOURDHUI' | 'NOUS' | 'AUTRE'; miennes: number; total: number }[] {
  const { miennes, autres } = c.stations.find(s => s.km === 3) ?? { miennes: 0, autres: 0 }, total = miennes + autres
  return [{ cas: 'AUJOURDHUI', miennes, total }, { cas: 'NOUS', miennes: miennes + 1, total: total + 1 }, { cas: 'AUTRE', miennes, total: total + 1 }]
}

/**
 * Repères d'urbanisme : la même règle revient dans les règlements des communes lus le 24/12/2026 (Zéramdine, Sousse, Houmt Souk ; en
 * partie Radès, La Marsa, Monastir, Mhamdia, Tunis). Ce n'est pas une loi nationale : certaines communes diffèrent, et les stations
 * déjà construites ne sont pas visées (règlement de Sousse). L'écran compare, il ne dit jamais qu'une station est interdite.
 */
export const REPERES = { surface: { A_PRECISER: 1000, DISTRIBUTION: 1000, LAVAGE_1: 1500, LAVAGE_2: 2000 }, facade: { A_PRECISER: 40, DISTRIBUTION: 40, LAVAGE_1: 50, LAVAGE_2: 50 }, profondeur: 25, ecartKm: .2, voie: 20 } as const
export const ETATS_REPERE = { RESPECTE: 'Respecté', NON_RESPECTE: 'Non respecté', A_VERIFIER: 'À vérifier' } as const
export type LigneRepere = { cle: 'surface' | 'facade' | 'profondeur' | 'ecart' | 'voie' | 'carrefour'; libelle: string; mesure: string; etat: keyof typeof ETATS_REPERE }
export function comparerReperes(d: Pick<Demande, 'surfaceM2' | 'facadeM' | 'profondeurM' | 'activite' | 'visite'>, f: Pick<FichePoint, 'route' | 'plusProcheEnseigne' | 'plusProcheConcurrente'>): LigneRepere[] {
  const mesurer = (cle: LigneRepere['cle'], libelle: string, valeur: number | null, seuil: number, unite: string): LigneRepere =>
    ({ cle, libelle: `${libelle} : ${nombre(seuil)} ${unite} au moins`, mesure: valeur === null ? 'Non renseignée' : `${nombre(valeur, 1)} ${unite}`, etat: valeur === null ? 'A_VERIFIER' : valeur >= seuil ? 'RESPECTE' : 'NON_RESPECTE' })
  const vu = (cle: 'voie' | 'carrefour', libelle: string): LigneRepere => {
    const etat = (d.visite?.points as Record<string, { etat: keyof typeof ETATS_POINT | null }> | undefined)?.[cle]?.etat ?? null
    return { cle, libelle, mesure: etat ? `Fiche de visite : ${ETATS_POINT[etat].toLowerCase()}` : 'À regarder pendant la visite', etat: etat === 'CONFORME' ? 'RESPECTE' : etat === 'BLOQUANT' ? 'NON_RESPECTE' : 'A_VERIFIER' }
  }
  const memeRoute = f.route?.stations.length ? f.route.stations.reduce((a, b) => b.distanceKm < a.distanceKm ? b : a) : null
  const proche = [f.plusProcheEnseigne, f.plusProcheConcurrente].filter(x => x !== null).sort((a, b) => a.distanceKm - b.distanceKm)[0] ?? null
  // Trop près sur la même route : non respecté. Trop près, mais route non établie : à vérifier. Personne à 200 m : respecté dans tous les cas.
  const ecart: LigneRepere = { cle: 'ecart', libelle: '200 m au moins d’une autre station sur la même route',
    ...(memeRoute && memeRoute.distanceKm < REPERES.ecartKm ? { mesure: `${memeRoute.nom} (${memeRoute.enseigne}) à ${distance(memeRoute.distanceKm)}`, etat: 'NON_RESPECTE' as const }
      : proche && proche.distanceKm < REPERES.ecartKm ? { mesure: `${proche.nom} à ${distance(proche.distanceKm)} : même route ?`, etat: 'A_VERIFIER' as const }
        : { mesure: proche ? `La plus proche : ${proche.nom}, à ${distance(proche.distanceKm)}` : 'Aucune station relevée autour', etat: 'RESPECTE' as const }) }
  return [mesurer('surface', 'Surface', d.surfaceM2, REPERES.surface[d.activite as keyof typeof ACTIVITES], 'm²'), mesurer('facade', 'Façade', d.facadeM, REPERES.facade[d.activite as keyof typeof ACTIVITES], 'm'), mesurer('profondeur', 'Profondeur', d.profondeurM, REPERES.profondeur, 'm'), ecart,
    vu('voie', 'Route de 20 m de large au moins'), vu('carrefour', 'Terrain hors carrefour')]
}

const JOURS_PAR_MOIS = 365 / 12
/** Petit compte, avec les seuls chiffres de l'enseigne. Il manque l'activité, la marge ou les charges : pas de résultat. Un hub ferme certains jours : l'enseigne dit combien il ouvre. */
export function calculerCompte(c: Compte): { marge: number; resultat: number; moisRetour: number | null } | null {
  const [parJour, jours, margeUnite] = 'litresJour' in c ? [c.litresJour, JOURS_PAR_MOIS, c.margeLitre] : [c.vehiculesJour, c.joursMois, c.margeVehicule]
  if (parJour === null || jours === null || margeUnite === null || c.charges === null) return null
  const marge = parJour * jours * margeUnite, resultat = marge + (c.autresRevenus ?? 0) - c.charges - (c.credit ?? 0)
  return { marge, resultat, moisRetour: c.investissement && resultat > 0 ? Math.ceil(c.investissement / resultat) : null }
}
