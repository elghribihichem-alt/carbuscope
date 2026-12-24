/**
 * Tracé d'un axe routier : toujours rendu comme une liste de lignes (MultiLineString GeoJSON).
 * Accepte l'ancien format d'une seule ligne [[lng, lat], ...] des axes de démonstration.
 * Ne jamais relier deux lignes entre elles : ce sont des tronçons distincts (deux chaussées, bretelles…).
 */
export type Ligne = [number, number][]
export function lignesAxe(segments: unknown): Ligne[] {
  if (!Array.isArray(segments) || !segments.length) return []
  const point = (p: unknown): p is [number, number] => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])
  if (point(segments[0])) return [segments.filter(point)]
  return segments.filter(Array.isArray).map(l => (l as unknown[]).filter(point)).filter(l => l.length >= 2)
}
/** Tous les sommets d'un axe, pour les calculs par point (répartition par gouvernorat). */
export function sommetsAxe(segments: unknown): [number, number][] {
  return lignesAxe(segments).flat()
}
