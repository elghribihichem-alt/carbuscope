/**
 * Périmètre géographique (19/12/2026) : des gouvernorats entiers (`codes`, TN-52) et des délégations isolées
 * (`delegations`, DIS-03-TN-61-DE-14). Le gouvernorat d'une délégation se lit dans son code, sans requête.
 * Utilisable côté serveur et côté écran.
 */
export type Territoire = { codes: string[]; delegations: string[] }

/** « DIS-03-TN-61-DE-14 » → « TN-61 » ; null si le code n'a pas cette forme. */
export function gouvernoratDeDelegation(code: string | null | undefined): string | null {
  return /(TN-\d{2})-DE-\d+$/.exec(code ?? '')?.[1] ?? null
}

/** Un lieu (gouvernorat, délégation éventuelle) est-il dans le territoire ? Une délégation inconnue n'entre que par son gouvernorat entier. */
export function dansTerritoire(t: Territoire, gouvernorat: string | null | undefined, delegation?: string | null): boolean {
  if (!gouvernorat) return false
  if (t.codes.includes(gouvernorat)) return true
  return !!delegation && t.delegations.includes(delegation)
}

/** Ce qui, dans `demande`, sort du `plafond` (null : aucun plafond). Vide : la demande tient dans le plafond. */
export function horsPlafond(plafond: Territoire | null, demande: Territoire): string[] {
  if (!plafond) return []
  return [
    ...demande.codes.filter(c => !plafond.codes.includes(c)),
    ...demande.delegations.filter(d => !dansTerritoire(plafond, gouvernoratDeDelegation(d), d)),
  ]
}

/** Intersection de deux territoires (null : sans limite). */
export function intersecter(a: Territoire | null, b: Territoire | null): Territoire | null {
  if (!a) return b
  if (!b) return a
  const codes = a.codes.filter(c => b.codes.includes(c))
  const delegations = [...new Set([
    ...a.delegations.filter(d => dansTerritoire(b, gouvernoratDeDelegation(d), d)),
    ...b.delegations.filter(d => dansTerritoire(a, gouvernoratDeDelegation(d), d)),
  ])].filter(d => !codes.includes(gouvernoratDeDelegation(d) ?? ''))
  return { codes, delegations }
}

/** Lecture tolérante d'une valeur stockée (JSON). */
export function lireTerritoire(v: unknown): Territoire | null {
  if (!v || typeof v !== 'object') return null
  const o = v as { codes?: unknown; delegations?: unknown }
  const liste = (x: unknown) => Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : []
  return { codes: liste(o.codes), delegations: liste(o.delegations) }
}
