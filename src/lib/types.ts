// CarbuScope — Types partagés (contrats d'API et DTO)

export type BrandDTO = {
  id: string
  slug: string
  name: string
  color: string
  stationCount: number
  isIndependents: boolean
}

export type ServiceDTO = {
  slug: string
  name: string
  icon: string
}

export type StationStatus = "ACTIVE" | "RENOVATION" | "PROJECT" | "CLOSED" | "UNKNOWN" | "BRAND_CHANGE"

export type StationDTO = {
  source?: import('./station-source').StationSource
  roadLinks?: import('./station-roads').StationRoadLink[]
  editVersion?: string
  classification?: import('./station-classification').StationClassification | null
  id: string
  code: string
  name: string
  brandId: string | null
  brandSlug: string | null
  brandName: string
  brandColor: string
  gouvernorat: string
  delegation: string
  /** Codes officiels posés par la position (référentiel administratif). Absents : on retombe sur les noms. */
  governorateCode?: string | null
  delegationCode?: string | null
  /** Noms affichés pour l'enseigne connectée (référentiel territorial, lot R4c) ; absents : gouvernorat et delegation. */
  gouvernoratNom?: string
  delegationNom?: string | null
  /** Contrôle territorial : CONCORDANT, NOM_DIFFERENT, HORS_TERRITOIRE, POSITION_PAR_DEFAUT, POSITION_A_VERIFIER. */
  territoryCheck?: string | null
  /** Situation du référentiel commun (src/lib/situation.ts) : code, PROPOSEE ou CONFIRMEE, repères proches. */
  situation?: import('./situation').Situation | null
  situationEtat?: import('./situation').EtatSituation | null
  reperes?: import('./situation').Repere[]
  address: string
  lat: number
  lng: number
  status: StationStatus
  traffic: number
  open24: boolean
  open7j: boolean
  rating: number
  reviewsCount: number
  photoUrl: string | null
  lastVerified: string
  verifiedBy: string
  services: string[]
}

export type HistoryDTO = {
  id: string
  field: string
  oldValue: string
  newValue: string
  author: string
  source: string
  createdAt: string
}

export type StationDetail = {
  district?: string | null
  station: StationDTO
  history: HistoryDTO[]
  nearby: (StationDTO & { distanceKm: number })[]
}

export type MarketShareRow = {
  brand: string
  slug: string
  color: string
  stations: number
  sharePct: number
}

export type CompetitionStats = {
  competitorsTotal: number
  competitorsInZone: number
  saturationIndex: number
  avgCompetitorsPerStation: number
  underservedZones: { gouvernorat: string; stations: number; expected: number; deficit: number }[]
  marketShare: MarketShareRow[]
  servicesDensity: { service: string; competitorsPct: number; minePct: number }[]
  openingsEvolution: { months: string[]; values: number[] }
  nearby: {
    myStation: string
    myCode: string
    nearestCompetitor: string
    competitorBrand: string
    competitorColor: string
    distanceKm: number
    differentiators: string[]
    status: "TENSION" | "WATCH" | "OK"
  }[]
}

export type GovernoratRow = {
  name: string
  population: number
  vehicles: number
  motorizationRate: number
  avgFleetAge: number
  delegationCount: number
  stations: number
}

export type RoadDTO = {
  id: string
  code: string
  name: string
  type: "AUTOROUTE" | "RN" | "RR" | "RL" | string
  /** null : aucun comptage sourcé (jamais de valeur inventée). */
  tmj: number | null
  heavyVehiclePct: number | null
  /** Tronçons distincts (MultiLineString) : ne jamais les relier entre eux. */
  lignes: [number, number][][]
  famille: string | null
  source: string | null
}

export type ProjectDTO = {
  id: string
  name: string
  type: string
  status: "CONSTRUCTION" | "PLANIFIE" | string
  budget: string
  targetDate: string
  description: string
  lat: number
  lng: number
}

export type ReportDTO = {
  id: string
  name: string
  type: "CONCURRENCE" | "IMPLANTATION" | "PERFORMANCE" | "VEILLE" | string
  period: string
  scope: string
  format: "PDF" | "Excel" | "PowerPoint" | string
  status: string
  generatedBy: string
  sizeKb: number
  createdAt: string
}

export type ReportScheduleDTO = {
  id: string
  name: string
  type: "WEEKLY" | "MONTHLY" | "REALTIME" | string
  target: string
  channel: string
  active: boolean
  createdAt: string
}

export type ContributionDTO = {
  id: string
  stationCode: string | null
  type: string
  comment: string
  photoUrl: string | null
  author: string
  status: "PENDING" | "VALIDATED" | "REJECTED" | string
  validationCount: number
  lat: number | null
  lng: number | null
  createdAt: string
}

// ---------- Libellés / helpers d'affichage ----------

export const STATUS_LABELS: Record<string, string> = {
  UNKNOWN: "État non renseigné",
  ACTIVE: "Active",
  RENOVATION: "En rénovation",
  PROJECT: "En projet",
  CLOSED: "Fermée",
  BRAND_CHANGE: "Changement d’enseigne",
}

export const ALERT_TYPE_LABELS: Record<string, string> = {
  OPENING: "Ouverture concurrente",
  RENOVATION: "Rénovation",
  REBRAND: "Changement d'enseigne",
  INFRA: "Projet d'infrastructure",
  REGULATORY: "Évolution réglementaire",
}

export const SERVICE_LABELS: Record<string, string> = {
  restauration: "Restauration",
  boulangerie: "Boulangerie",
  lavage_jet: "Lavage au jet",
  mecanicien: "Mécanicien",
  lubrifiants: "Lubrifiants",
  gaz_bouteille: "Gaz en bouteille",
  gpl: "GPL",
  toilettes_gratuites: "Toilettes gratuites",
  eau: "Eau",
  parking: "Parking",
  paiement_cb: "Paiement par carte bancaire",
  carte_carburant: "Carte carburant",
  paiement_mobile: "Paiement mobile",
  paiement_pompe: "Paiement à la pompe",
  wifi: "Wi-Fi",
  assistance_pmr: "Assistance PMR",
  parking_pmr: "Parking PMR",
  espace_bebe: "Espace bébé",
  aire_jeux: "Aire de jeux",
  service_complet: "Service complet",
  personnel_present: "Personnel présent",
  telephonie: "Téléphonie",
  restaurant: "Restaurant",
  pneumatique: "Pneumatique",
  diagnostic: "Diagnostic automobile",
  boutique: "Boutique",
  gonflage: "Gonflage (air/eau)",
  toilettes: "Toilettes",
  atm: "DAB / Retrait",
  cafe: "Café / Snack",
  lavage: "Lavage",
  vidange: "Vidange",
  atelier: "Atelier mécanique",
  recharge: "Borne de recharge",
}

export const REPORT_TYPE_LABELS: Record<string, string> = {
  CONCURRENCE: "Analyse concurrentielle",
  IMPLANTATION: "Potentiel d'implantation",
  PERFORMANCE: "Performance réseau",
  VEILLE: "Veille",
}

export const CONTRIBUTION_TYPE_LABELS: Record<string, string> = {
  CLOSED: "Station fermée",
  SERVICE_UNAVAILABLE: "Service indisponible",
  PRICE_ABNORMAL: "Prix anormal",
  PUMP_BROKEN: "Panne de pompe",
  QUEUE: "File d'attente",
  CLEANLINESS: "Propreté",
}

// ---- Notifications in-app enseigne (C.2.6+, portail) ----

export type NotificationDTO = {
  id: string
  brandSlug: string
  kind: string // WATCHLIST | SYSTEM | DECREE
  title: string
  body: string
  stationLabel: string | null
  deltaPoints: number | null
  alertRunId: string | null
  read: boolean
  createdAt: string
}

export type NotificationsResponse = {
  notifications: NotificationDTO[]
  unread: number
  total: number
}

// ---- Observatoire des prix du carburant (T22, B2B + mobile B2C) ----

export type FuelType = "ESSENCE" | "GAZOLE" | "GPL"

export type FuelPriceDTO = {
  id: string
  fuelType: FuelType
  priceMillimes: number // prix pompe (millimes/L, ou /kg pour le GPL)
  marginMillimes: number // marge détaillant réglementée
  effectiveAt: string
  decreeNote: string | null
}

export type FuelPriceCurrent = {
  fuelType: FuelType
  priceMillimes: number
  marginMillimes: number
  effectiveAt: string
  decreeNote: string | null
  daysSince: number
  // Variation vs décret précédent
  prevPriceMillimes: number | null
  deltaMillimes: number | null // +X millimes (négatif si baisse)
  deltaPct: number | null
}

export type FuelPricesResponse = {
  fetchedAt: string
  current: FuelPriceCurrent[]
  history: FuelPriceDTO[] // ordre chronologique, tous carburants
  totals: {
    decrees: number
    lastChangeAt: string | null // décret le plus récent (tous carburants)
    nextReviewLabel: string // « révision mensuelle — début du mois prochain »
  }
}

// ---- Back-office : statistiques plateforme réelles (D.2.5 étendu) ----

export type PlatformStats = {
  fetchedAt: string
  stations: {
    total: number; rated: number; wellRated: number; fresh: number; h24: number; withAddress: number
    servicesTotal: number; avgServicesPerStation: number; qualityScore: number
  }
  reviews: {
    total: number; avgRating: number; distinctAuthors: number
    trend: { month: string; reviews: number; authors: number }[]
    topReviewers: { author: string; count: number }[]
  }
  moderation: {
    total: number
    byStatus: Record<string, number>
    byType: Record<string, number>
    resolutionRate: number
    avgDelayHours: number | null // délai moyen de traitement (createdAt → updatedAt)
    resolvedCount: number
    topContributors: { author: string; count: number }[]
  }
  alerts: {
    total: number
    bySeverity: Record<string, number>
    byType: { type: string; count: number }[]
  }
  users: {
    total: number; active: number
    byRole: { role: string; count: number }[]
  }
  reports: {
    total: number
    byStatus: { status: string; count: number }[]
  }
}

// ---- Module veille terrain (T28) : agents de zone, missions, rapports ----

export type MissionType = "CONTROLE" | "VEILLE_CONCURRENT"
export type MissionStatus = "PLANIFIEE" | "EN_COURS" | "TERMINEE" | "ANNULEE"
export type MissionTaskStatus = "TODO" | "FAITE" | "ANOMALIE"

export type FieldAgentDTO = {
  id: string
  code: string
  name: string
  phone: string
  brandSlug: string
  zone: string
  active: boolean
  createdAt: string
  // statistiques dérivées
  missionsTotal: number
  missionsOpen: number
  missionsDone: number
  reportsCount: number
}

export type MissionTaskDTO = {
  id: string
  missionId: string
  stationCode: string | null
  stationName: string
  competitorSlug: string | null
  targetLabel: string
  lat: number | null
  lng: number | null
  taskType: string
  status: MissionTaskStatus
  order: number
  lastReport: VisitReportDTO | null
}

export type MissionDTO = {
  id: string
  title: string
  type: MissionType
  brandSlug: string
  agentId: string | null
  agentName: string | null
  agentCode: string | null
  zone: string
  status: MissionStatus
  dueDate: string | null
  instructions: string
  createdAt: string
  tasksTotal: number
  tasksDone: number
  tasksAnomaly: number
}

export type MissionDetailDTO = MissionDTO & {
  tasks: MissionTaskDTO[]
}

export type VisitReportDTO = {
  id: string
  taskId: string
  agentId: string
  agentName: string | null
  stationCode: string | null
  gazolePrice: number | null
  essencePrice: number | null
  gplPrice: number | null
  queueMinutes: number | null
  staffCount: number | null
  cleanliness: number | null
  complianceScore: number | null
  anomalies: string
  competitorPractices: string | null
  notes: string
  createdAt: string
}

export type MissionsResponse = {
  missions: MissionDTO[]
  total: number
  agents: FieldAgentDTO[]
}

export type FieldAgentsResponse = {
  agents: FieldAgentDTO[]
}

export type VisitReportInput = {
  taskId: string
  agentCode: string
  stationCode?: string | null
  gazolePrice?: number | null
  essencePrice?: number | null
  gplPrice?: number | null
  queueMinutes?: number | null
  staffCount?: number | null
  cleanliness?: number | null
  complianceScore?: number | null
  anomalies?: string
  competitorPractices?: string | null
  notes?: string
  anomaly?: boolean // true → la tâche passe en ANOMALIE au lieu de FAITE
}

// ---------- V7 : authentification réelle (session serveur + 2FA TOTP) ----------

/** Utilisateur connecté (cookie de session signé httpOnly, TTL 12 h). */
export interface SessionUser {
  platformMfa?: boolean
  platformCanWrite?: boolean
  matrix?: import('./tenant/matrix-policy').MatrixAccess | null
  /** Identifiant stable du tenant (Brand.id), fourni par la session serveur. */
  tenantId: string | null
  id: string
  email: string
  name: string
  /** SUPER_ADMIN | ADMIN | NETWORK | COMMERCIAL | EXPANSION | VIEWER */
  role: string
  brandSlug: string | null
  brandName: string | null
  /** Double authentification TOTP active sur le compte. */
  totpEnabled: boolean
  /** Espaces produit autorisés pour ce profil (Super Administration incluse pour la racine). */
  spaces: string[]
}

/** Compte de démonstration retourné par /api/auth/accounts (écran de connexion + changeur de compte). */
export interface DemoAccount {
  name: string
  email: string
  role: string
  brandSlug: string | null
  brandName: string | null
  totpEnabled: boolean
}

// ---------- T43 : relances de fraîcheur J+7 (cahier des charges §3.2) ----------

/** Station dont la fiche dépasse le seuil de re-vérification (délai de mise à jour < 7 jours). */
export interface RelanceStationDTO {
  code: string
  name: string
  brandSlug: string
  brandName: string
  brandColor: string
  gouvernorat: string
  delegation: string
  lastVerified: string
  daysLate: number
  verifiedBy: string
  /** Dernière relance envoyée pour cette fiche (notification RELANCE, null si jamais). */
  lastReminderAt: string | null
}

export interface RelancesKpis {
  /** Stations actives de l'enseigne (hors projets). */
  total: number
  /** Fiches au-delà du seuil. */
  overdue: number
  /** % de fiches vérifiées dans le délai (cible cahier des charges : > 90 % à 12 mois). */
  freshnessRate: number
  /** Retard moyen des fiches en retard (jours). */
  avgDaysLate: number
  /** Retard de la fiche la plus ancienne non revérifiée (jours). */
  oldestDays: number
  /** Fiches déjà relancées dans les dernières 24 h (anti-spam). */
  relanced24h: number
}

export interface RelancesResponse {
  seuil: number
  stations: RelanceStationDTO[]
  kpis: RelancesKpis
}

export interface RelancePostResponse {
  sent: number
  skipped: number
  notifiedBrand: string
}
