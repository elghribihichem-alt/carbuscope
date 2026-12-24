/**
 * Couleurs d'enseigne — source unique.
 *
 * Elles vivaient dans la table Brand, en couleurs Tailwind par défaut
 * (#dc2626, #9333ea, #d9a514, #059669, #ea580c). Trois problèmes : le rouge
 * d'Agil entrait en collision avec la couleur de danger, l'orange de
 * TotalEnergies et l'ambre de Shell étaient deux voisins sur un graphique à
 * cinq séries, et aucune n'avait été choisie pour tenir sur fond sombre.
 *
 * Ces valeurs reprennent les jetons --enseigne-* de black-baril-jetons.css
 * (thème clair unique, 12 déc. 2026 : les anciennes teintes pour fond sombre
 * — jaune Shell, etc. — étaient illisibles sur blanc).
 * Elles sont volontairement dupliquées ici plutôt que lues du CSS : le rendu
 * d'une carte ou d'un PDF côté serveur n'a pas de feuille de style.
 *
 * RÈGLE : une couleur suit l'entité, jamais le spectateur. Un thème de tenant
 * ne les surcharge pas. Si Agil repeignait TotalEnergies dans sa propre
 * teinte, deux lecteurs du même graphique concurrentiel verraient deux
 * vérités différentes.
 */

/** Marque BLACK BARIL (jeton --bb-brand) : habillage de tous les PDF et couleur de « mon réseau » face aux autres. */
export const MARQUE = '#0f7d8c'
export const MARQUE_RGB: [number, number, number] = [15, 125, 140]
/** « Les autres enseignes » réunies en une seule série. */
export const AUTRES_ENSEIGNES = '#a55330'

export const COULEURS_ENSEIGNE: Record<string, string> = {
  agil: '#4b3bd4',
  shell: '#8a5a08',
  total: '#c42a52',
  totalenergies: '#c42a52',
  ola: '#2a62c0',
  'ola-energy': '#2a62c0',
  olaenergy: '#2a62c0',
  staroil: '#1d7a52',
}

/**
 * La sarcelle #0f7d8c est RÉSERVÉE À L'INTERFACE : bouton d'action principale,
 * liens, focus, sélection, et « mon réseau » quand on l'oppose à tous les autres. Aucune enseigne ne le porte, sinon une barre Shell
 * aurait la couleur du bouton posé juste au-dessus d'elle. Les cinq teintes
 * ci-dessus s'en écartent toutes.
 */

/** Teinte neutre des stations sans enseigne identifiée. */
export const ENSEIGNE_NEUTRE = '#5f6b78'

/** Palette des séries libres, au-delà des cinq enseignes. */
export const SERIES_LIBRES = ['#7a3fb0', '#b5531c', '#5f6b78', '#3d4fa8']

function normalise(valeur: string | null | undefined): string {
  return (valeur ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '')
}

/**
 * Résout la couleur d'une enseigne à partir de son code.
 * @param slug  code de l'enseigne (agil, shell, ola-energy…)
 * @param repli couleur stockée en base, utilisée seulement pour une enseigne
 *              inconnue des jetons — une nouvelle enseigne ajoutée plus tard.
 */
export function couleurEnseigne(slug: string | null | undefined, repli?: string | null): string {
  const cle = normalise(slug)
  if (cle && COULEURS_ENSEIGNE[cle]) return COULEURS_ENSEIGNE[cle]
  const direct = COULEURS_ENSEIGNE[(slug ?? '').toLowerCase()]
  if (direct) return direct
  return repli || ENSEIGNE_NEUTRE
}
