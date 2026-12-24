import { z } from 'zod'

/**
 * Situation d'une station (24/12/2026) : où elle est placée, avec les mots du terrain. C'est un fait COMMUN du référentiel,
 * le même pour toutes les enseignes ; seule la classe A à D appartient à chaque enseigne.
 * Une proposition vient du calcul (tooling/lib/situation.cjs) ; elle reste « à confirmer » tant que la console ne l'a pas validée.
 */
export const SITUATIONS = {
  AUTOROUTE: { libelle: 'Autoroute', aide: 'Accès direct depuis l’autoroute' },
  PORTE_DE_VILLE: { libelle: 'Porte de ville', aide: 'Entrée ou sortie d’agglomération' },
  GRANDE_ROUTE: { libelle: 'Grande route', aide: 'Route nationale ou régionale, hors ville' },
  CENTRE_VILLE: { libelle: 'Centre-ville', aide: 'Cœur commerçant' },
  QUARTIER: { libelle: 'Quartier', aide: 'Cité ou zone habitée, hors du centre' },
  VILLAGE: { libelle: 'Village', aide: 'Petite localité' },
} as const
export type Situation = keyof typeof SITUATIONS
export const SITUATION_CODES = Object.keys(SITUATIONS) as [Situation, ...Situation[]]
export const situationSchema = z.enum(SITUATION_CODES)

export const REPERES = {
  ROND_POINT: 'Rond-point', CARREFOUR: 'Carrefour', GARE_LOUAGES: 'Gare de louages', PORT: 'Port', AEROPORT: 'Aéroport',
  ZONE_INDUSTRIELLE: 'Zone industrielle', ZONE_TOURISTIQUE: 'Zone touristique', FRONTIERE: 'Frontière',
} as const
export type Repere = keyof typeof REPERES
export const REPERE_CODES = Object.keys(REPERES) as [Repere, ...Repere[]]
export const reperesSchema = z.array(z.enum(REPERE_CODES)).max(REPERE_CODES.length).transform(r => REPERE_CODES.filter(c => r.includes(c)))

export type EtatSituation = 'PROPOSEE' | 'CONFIRMEE'
type Porteur = { situation?: string | null; situationEtat?: string | null; reperes?: unknown }

/** Lecture tolérante : une valeur inconnue vaut « à établir », jamais une erreur d'écran. */
export const lireSituation = (s: Porteur): Situation | null => situationSchema.safeParse(s.situation).data ?? null
export const lireReperes = (valeur: unknown): Repere[] => Array.isArray(valeur) ? REPERE_CODES.filter(c => valeur.includes(c)) : []
export const situationConfirmee = (s: Porteur) => s.situationEtat === 'CONFIRMEE'
export function libelleSituation(s: Porteur): string {
  const code = lireSituation(s)
  return code ? `${SITUATIONS[code].libelle}${situationConfirmee(s) ? '' : ' (à confirmer)'}` : 'À établir'
}
/** Filtre commun : un code, « a-etablir » ou « all ». */
export const memeSituation = (s: Porteur, valeur: string) => valeur === 'all' || (valeur === 'a-etablir' ? !lireSituation(s) : lireSituation(s) === valeur)
