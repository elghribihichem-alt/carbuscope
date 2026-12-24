// Cache mémoire du socle commun.
//
// Le socle — stations, faces publicitaires et leurs rattachements — est identique
// pour toutes les enseignes. Il était rechargé intégralement à chaque requête, ce
// qui coûtait plus d'une seconde par appel. Il est désormais conservé quelques
// dizaines de secondes.
//
// Aucune donnée privée d'une enseigne n'entre ici : les personnalisations et les
// créations propres à un tenant continuent d'être lues à chaque requête. Le cache
// ne peut donc pas faire franchir la frontière entre deux espaces.

const DUREE_MS = Number(process.env.BLACK_BARIL_SOCLE_TTL_MS ?? 45_000)

type Entree = { expire: number; valeur: Promise<unknown> }
// Le rechargement à chaud du serveur de développement réinstancie les modules :
// l'état vit sur globalThis pour ne pas repartir de zéro à chaque modification.
const global = globalThis as unknown as { socleBlackBaril?: Map<string, Entree> }
const entrees = (global.socleBlackBaril ??= new Map<string, Entree>())

/** Lecture du socle, mise en cache pour la durée configurée. */
export function socle<T>(cle: string, charger: () => Promise<T>): Promise<T> {
  if (!(DUREE_MS > 0)) return charger()
  const maintenant = Date.now()
  const existante = entrees.get(cle)
  if (existante && existante.expire > maintenant) return existante.valeur as Promise<T>
  // Un échec ne doit pas être mémorisé : l'entrée est retirée avant de propager.
  const valeur = charger().catch(erreur => { entrees.delete(cle); throw erreur })
  entrees.set(cle, { expire: maintenant + DUREE_MS, valeur })
  return valeur
}

/** À appeler après toute écriture plateforme sur le socle. */
export function invalidateSocle(cle?: string) {
  if (cle) entrees.delete(cle)
  else entrees.clear()
}

export const SOCLE_STATIONS = 'stations'
export const SOCLE_FACES = 'faces-publicitaires'
export const SOCLE_LIENS_ROUTIERS = 'liens-routiers'
export const SOCLE_POPULATION = 'population-administrative'
