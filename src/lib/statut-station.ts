/**
 * Règle unique : une station compte-t-elle dans le réseau en service ?
 *
 * Utilisée par les DEUX moteurs du Radar (src/lib/radar-scoring.ts derrière
 * /api/radar/zones, et src/app/api/radar/_lib.ts derrière /api/radar/scoring).
 * Avant, chacun avait sa condition et ils divergeaient : le même gouvernorat
 * obtenait deux dénombrements selon l'onglet. Une règle écrite deux fois finit
 * toujours par diverger ; elle n'est écrite qu'ici.
 *
 * Décision (11 décembre 2026) : présomption d'existence, avec transparence.
 *   - On exclut ce qui est CONNU pour ne pas opérer : CLOSED, PROJECT.
 *   - Un statut inconnu n'est pas une fermeture. Sur le terrain tunisien, une
 *     station ne disparaît pas : elle est ouverte, fermée, en rénovation, ou a
 *     changé d'enseigne. 381 des 809 stations étaient en UNKNOWN ; les exclure
 *     rendait la moitié du réseau invisible et faussait chaque ratio.
 *   - Mais l'incertitude se déclare : chaque moteur compte à part les stations
 *     non vérifiées, pour que l'écran puisse l'afficher.
 *
 * Le remède durable n'est pas ici : c'est d'établir le statut des stations
 * inconnues depuis l'administration, chaque correction devenant un événement
 * daté du journal du réseau.
 */

/** Statuts qui disent, avec certitude, que la station n'opère pas. */
/** BRAND_CHANGE : la station n'appartient plus à cette enseigne (journal d'état, 13 déc. 2026). */
export const STATUTS_HORS_SERVICE = ['CLOSED', 'PROJECT', 'BRAND_CHANGE'] as const

/**
 * @param statut     valeur stockée du statut
 * @param statutConnu faux si le statut n'a jamais été établi (UNKNOWN, ou
 *                    champ marqué inconnu dans le catalogue du tenant)
 */
export function compteDansLeReseau(statut: string | null | undefined, statutConnu = true): boolean {
  if (!statutConnu || !statut || statut === 'UNKNOWN') return true
  return !(STATUTS_HORS_SERVICE as readonly string[]).includes(statut)
}

/** Vrai si le statut n'a jamais été établi : à déclarer comme non vérifié. */
export function statutNonVerifie(statut: string | null | undefined, statutConnu = true): boolean {
  return !statutConnu || !statut || statut === 'UNKNOWN'
}
