/**
 * Les 24 gouvernorats (codes ISO 3166-2:TN), en table fixe, pour les comparaisons SYNCHRONES : périmètres de la matrice,
 * districts, filtres. Générée depuis data/referentiel/territoire-2026-12-18.json (lot R4a) ; les codes ne changent pas.
 * Les noms d'affichage restent ceux du référentiel (nomLieu / useLieux), qui tiennent compte du choix de l'enseigne.
 */
import { cleLieu } from './cle'

/** [code, nom par défaut, district officiel, clés reconnues] */
const GOUVERNORATS: readonly (readonly [string, string, string, readonly string[]])[] = [
  ['TN-11', "Tunis", "Nord Est", ["tunis"]],
  ['TN-12', "Ariana", "Nord Est", ["ariana"]],
  ['TN-13', "Ben Arous", "Nord Est", ["benarous"]],
  ['TN-14', "Manouba", "Nord Est", ["manouba"]],
  ['TN-21', "Nabeul", "Nord Est", ["nabeul"]],
  ['TN-22', "Zaghouan", "Nord Est", ["zaghouan"]],
  ['TN-23', "Bizerte", "Nord Est", ["bizerte"]],
  ['TN-31', "Beja", "Nord Ouest", ["beja"]],
  ['TN-32', "Jendouba", "Nord Ouest", ["jendouba"]],
  ['TN-33', "Le Kef", "Nord Ouest", ["kef"]],
  ['TN-34', "Siliana", "Nord Ouest", ["siliana"]],
  ['TN-41', "Kairouan", "Centre Ouest", ["kairouan"]],
  ['TN-42', "Kasserine", "Centre Ouest", ["kasserine"]],
  ['TN-43', "Sidi Bouzid", "Centre Ouest", ["sidibouzaid", "sidibouzid"]],
  ['TN-51', "Sousse", "Centre Est", ["sousse"]],
  ['TN-52', "Monastir", "Centre Est", ["monastir", "munastir"]], // « Al Munastir » : ajouté le 19/12 (validé par l'utilisateur)
  ['TN-53', "Mahdia", "Centre Est", ["mahdia"]],
  ['TN-61', "Sfax", "Centre Est", ["sfax"]],
  ['TN-71', "Gafsa", "Sud Ouest", ["gafsa"]],
  ['TN-72', "Tozeur", "Sud Ouest", ["tozeur"]],
  ['TN-73', "Kebili", "Sud Ouest", ["kebelli", "kebili"]],
  ['TN-81', "Gabes", "Sud Est", ["gabes"]],
  ['TN-82', "Medenine", "Sud Est", ["medenin", "medenine", "mednine"]],
  ['TN-83', "Tataouine", "Sud Est", ["tataouine"]],
]

const PAR_CLE = new Map<string, string>()
for (const [code, , , cles] of GOUVERNORATS) for (const k of cles) PAR_CLE.set(k, code)

export const CODES_GOUVERNORATS: readonly string[] = GOUVERNORATS.map(g => g[0])
export const NOM_GOUVERNORAT_DEFAUT: ReadonlyMap<string, string> = new Map(GOUVERNORATS.map(g => [g[0], g[1]]))
export const DISTRICT_GOUVERNORAT: ReadonlyMap<string, string> = new Map(GOUVERNORATS.map(g => [g[0], g[2]]))

/** Clé de regroupement d'un gouvernorat : son code ; une écriture non reconnue garde une clé à part, jamais celle d'un autre lieu. */
export const cleGouvernorat = (valeur: string | null | undefined): string => codeGouvernorat(valeur) ?? (cleLieu(valeur ?? '') ? `inconnu|${cleLieu(valeur ?? '')}` : '__unknown__')

/** Un code (TN-52) ou une écriture connue (« Al Munastir », « Kef », « Béja ») → le code ; sinon null. */
export function codeGouvernorat(valeur: string | null | undefined): string | null {
  const v = (valeur ?? '').trim()
  if (NOM_GOUVERNORAT_DEFAUT.has(v)) return v
  return PAR_CLE.get(cleLieu(v)) ?? null
}
