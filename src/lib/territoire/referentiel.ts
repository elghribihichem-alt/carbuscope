/**
 * Référentiel territorial unique (lot R2). Le code officiel est la seule référence ; le nom affiché est celui que
 * l'enseigne a choisi (TerritoireNomEnseigne), sinon le nom par défaut validé (TerritoireNom).
 *   nomsEnseigne(tenantId)            code → nom affiché pour cette enseigne (toute la liste, 303 lieux)
 *   nomLieu(tenantId, code)           le nom affiché d'un lieu, ou null si le code est inconnu
 *   reconnaitreLieu(texte, options)   une écriture quelconque → le code, ou « inconnu » / « ambigu » avec les candidats
 * Les variantes reconnues sont celles de la plateforme plus les noms que l'enseigne a choisis.
 */
import { platformDb } from '@/lib/db'
import { cleLieu } from './cle'

export type NiveauLieu = 'GOUVERNORAT' | 'DELEGATION'
export type Lieu = { code: string; niveau: NiveauLieu; parentCode: string | null; district: string; nomDefaut: string; variantes: string[] }
type Referentiel = { lieux: Lieu[]; parCode: Map<string, Lieu>; parCle: Map<string, Set<string>> }
type NomsEnseigne = { noms: Map<string, string>; personnalises: Map<string, { nom: string; updatedAt: Date; updatedBy: string }>; parCle: Map<string, Set<string>> }

const DUREE = 10 * 60_000
let referentielEnCache: { at: number; valeur: Promise<Referentiel> } | null = null
const nomsEnCache = new Map<string, { at: number; valeur: Promise<NomsEnseigne> }>()

/** À appeler après toute écriture : sans tenantId, vide aussi le référentiel de la plateforme. */
export function invaliderNomsLieux(tenantId?: string) {
  if (tenantId) { nomsEnCache.delete(tenantId); return }
  nomsEnCache.clear(); referentielEnCache = null
}

const ajouter = (index: Map<string, Set<string>>, cle: string, code: string) => { if (!cle) return; const s = index.get(cle) ?? new Set<string>(); s.add(code); index.set(cle, s) }

async function chargerReferentiel(): Promise<Referentiel> {
  const [lignes, variantes] = await Promise.all([
    platformDb.territoireNom.findMany({ orderBy: { code: 'asc' }, select: { code: true, niveau: true, parentCode: true, district: true, nom: true } }),
    platformDb.territoireVariante.findMany({ select: { code: true, variante: true, cle: true } }),
  ])
  const parCode = new Map<string, Lieu>(), parCle = new Map<string, Set<string>>()
  for (const l of lignes) parCode.set(l.code, { code: l.code, niveau: l.niveau as NiveauLieu, parentCode: l.parentCode, district: l.district, nomDefaut: l.nom, variantes: [] })
  for (const v of variantes) { parCode.get(v.code)?.variantes.push(v.variante); ajouter(parCle, v.cle, v.code) }
  for (const l of parCode.values()) ajouter(parCle, cleLieu(l.nomDefaut), l.code)
  return { lieux: [...parCode.values()], parCode, parCle }
}

export function referentielTerritorial(): Promise<Referentiel> {
  if (!referentielEnCache || Date.now() - referentielEnCache.at > DUREE) {
    const valeur = chargerReferentiel(); referentielEnCache = { at: Date.now(), valeur }
    valeur.catch(() => { referentielEnCache = null })
  }
  return referentielEnCache.valeur
}

async function chargerNoms(tenantId: string | null): Promise<NomsEnseigne> {
  const ref = await referentielTerritorial()
  const noms = new Map(ref.lieux.map(l => [l.code, l.nomDefaut])), personnalises: NomsEnseigne['personnalises'] = new Map(), parCle = new Map<string, Set<string>>()
  if (tenantId) {
    const lignes = await platformDb.territoireNomEnseigne.findMany({ where: { tenantId }, select: { code: true, nom: true, updatedAt: true, updatedBy: true } })
    for (const l of lignes) if (ref.parCode.has(l.code)) { noms.set(l.code, l.nom); personnalises.set(l.code, l); ajouter(parCle, cleLieu(l.nom), l.code) }
  }
  return { noms, personnalises, parCle }
}

export function nomsEnseigne(tenantId: string | null | undefined): Promise<NomsEnseigne> {
  const cle = tenantId ?? ''
  const c = nomsEnCache.get(cle)
  if (c && Date.now() - c.at <= DUREE) return c.valeur
  const valeur = chargerNoms(tenantId ?? null); nomsEnCache.set(cle, { at: Date.now(), valeur })
  valeur.catch(() => nomsEnCache.delete(cle))
  return valeur
}

export async function nomLieu(tenantId: string | null | undefined, code: string | null | undefined): Promise<string | null> {
  if (!code) return null
  return (await nomsEnseigne(tenantId)).noms.get(code) ?? null
}

export type Reconnaissance = { code: string } | { code: null; raison: 'INCONNU' | 'AMBIGU'; candidats: string[] }

/**
 * Reconnaît une écriture : variantes de la plateforme, noms par défaut et noms choisis par l'enseigne.
 * `niveau` et `parentCode` restreignent la recherche (une délégation dans tel gouvernorat) : « Ezzouhour » existe à Tunis
 * et à Kasserine, seul le gouvernorat tranche.
 */
export async function reconnaitreLieu(texte: string | null | undefined, options: { niveau?: NiveauLieu; parentCode?: string | null; tenantId?: string | null } = {}): Promise<Reconnaissance> {
  return (await reconnaisseurLieux(options.tenantId)).reconnaitre(texte, options)
}

/**
 * Version SYNCHRONE pour les traitements en série (import d'une liste) : charge une fois le référentiel et les noms de
 * l'enseigne, puis reconnaît sans requête. `nom(code)` donne le nom affiché pour l'enseigne.
 */
export async function reconnaisseurLieux(tenantId?: string | null) {
  const [ref, ens] = await Promise.all([referentielTerritorial(), nomsEnseigne(tenantId)])
  const reconnaitre = (texte: string | null | undefined, options: { niveau?: NiveauLieu; parentCode?: string | null } = {}): Reconnaissance => {
    const cle = cleLieu(texte ?? '')
    if (!cle) return { code: null, raison: 'INCONNU', candidats: [] }
    const codes = new Set([...(ref.parCle.get(cle) ?? []), ...(ens.parCle.get(cle) ?? [])])
    const candidats = [...codes].filter(code => {
      const l = ref.parCode.get(code)
      return l && (!options.niveau || l.niveau === options.niveau) && (options.parentCode === undefined || l.parentCode === options.parentCode)
    })
    if (candidats.length === 1) return { code: candidats[0] }
    return { code: null, raison: candidats.length ? 'AMBIGU' : 'INCONNU', candidats: candidats.sort() }
  }
  const nom = (code: string | null | undefined) => (code ? ens.noms.get(code) ?? ref.parCode.get(code)?.nomDefaut ?? null : null)
  return { reconnaitre, nom, lieux: ref.lieux }
}
