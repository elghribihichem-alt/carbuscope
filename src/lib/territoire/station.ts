/**
 * Lieu d'une station pour l'affichage, les filtres et les regroupements (lot R4c). Utilisable côté serveur et côté écran.
 *   Le CODE sert de clé (filtres, regroupements, populations) ; le NOM affiché est celui de l'enseigne connectée,
 *   posé par le serveur (gouvernoratNom, delegationNom), à défaut l'ancienne colonne.
 *   Les valeurs anciennes (un nom dans un filtre enregistré) restent acceptées par `memeGouvernorat` / `memeDelegation`.
 */
import { cleLieu } from './cle'
import { cleGouvernorat, codeGouvernorat } from './gouvernorats'

type LieuStation = { gouvernorat: string; delegation?: string | null; governorateCode?: string | null; delegationCode?: string | null; gouvernoratNom?: string; delegationNom?: string | null; territoryCheck?: string | null }

export const codeGouvStation = (s: LieuStation) => s.governorateCode ?? codeGouvernorat(s.gouvernorat)
/** Clé de regroupement d'une station par gouvernorat : le code, sinon une clé à part. */
export const cleGouvStation = (s: LieuStation) => s.governorateCode ?? cleGouvernorat(s.gouvernorat)
export const nomGouvStation = (s: LieuStation) => s.gouvernoratNom || s.gouvernorat || ''
/**
 * Délégation « à établir » : pas de code et position livrée par défaut. Le nom saisi est alors celui du chef-lieu
 * (« Nabeul » pour Oum Dhouil) : il est faux, on ne l'affiche nulle part.
 */
export const delegationAEtablir = (s: LieuStation) => !s.delegationCode && (s.territoryCheck ?? '').startsWith('POSITION_')
export const nomDelegStation = (s: LieuStation) => delegationAEtablir(s) ? '' : (s.delegationNom ?? s.delegation) || ''

/** Clé de regroupement d'une station par délégation : le code ; sans code, une clé qui ne rejoint aucune population ni aucun contour. */
export const cleDelegStation = (s: LieuStation) => s.delegationCode || `sans-code|${codeGouvStation(s) ?? ''}|${cleLieu(nomDelegStation(s))}`

/** Filtre gouvernorat : un code (TN-52), ou un ancien nom enregistré. */
export function memeGouvernorat(s: LieuStation, valeur: string) {
  const code = codeGouvStation(s)
  return code === valeur || (!!code && code === codeGouvernorat(valeur))
}
/** Filtre délégation : un code, ou un ancien nom enregistré. */
export const memeDelegation = (s: LieuStation, valeur: string) => s.delegationCode === valeur || (!!s.delegation && !delegationAEtablir(s) && s.delegation === valeur)

/** District qui contient la station : par code quand le district en porte, sinon par nom. */
export function dansDistrict(s: LieuStation, d: { gouvernorats: string[]; codes?: string[] }) {
  const code = codeGouvStation(s)
  if (d.codes?.length) return !!code && d.codes.includes(code)
  return d.gouvernorats.some(g => codeGouvernorat(g) === code)
}
