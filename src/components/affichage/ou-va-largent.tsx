import type { CSSProperties } from 'react'
import { ARGENT, AVIS, direRegie, type Avis, type Bilan, type Part } from '@/lib/campagnes'
import { dt } from '@/lib/affichage-exports'
import styles from './affichage.module.css'

const COULEURS: Record<string, string> = { [ARGENT[0]]: 'var(--c-green-strong)', [ARGENT[1]]: 'var(--c-terra-ink)', [ARGENT[2]]: 'var(--c-ink-muted)', [ARGENT[3]]: 'var(--c-amber-deep)' }
/** Une seule couleur par destination de l'argent, partout dans le module. */
export const teinteArgent = (nom: string) => ({ '--avis': COULEURS[nom] }) as CSSProperties
export const teinteAvis = (avis: Avis) => teinteArgent(AVIS[avis].argent)
const pluriel = (n: number) => `${n} face${n > 1 ? 's' : ''}`
/** Une barre par destination de l'argent ; la couleur est celle de l'avis. */
const MONTREES = 6
export function Parts({ parts: toutes, total, dire = p => p.nom, avis = false }: { parts: Part[]; total: number; dire?: (p: Part) => string; avis?: boolean }) {
  // Les plus grosses d'abord ; le reste tient en une ligne.
  const parts = toutes.length > MONTREES + 1 ? toutes.slice(0, MONTREES) : toutes, reste = toutes.slice(parts.length)
  return <ul className={styles.parts}>{parts.map(p => <li key={p.nom} style={avis ? teinteArgent(p.nom) : undefined}><span><span>{dire(p)}, {pluriel(p.faces)}</span><b>{dt(p.cout)}</b></span><i style={{ width: `${total ? Math.max(2, p.cout * 100 / total) : 2}%` }} /></li>)}{reste.length > 0 && <li><span><span>{reste.length} autres, {pluriel(reste.reduce((n, p) => n + p.faces, 0))}</span><b>{dt(reste.reduce((n, p) => n + p.cout, 0))}</b></span></li>}</ul>
}
export const direPartRegie = (p: Part) => direRegie(p.nom)
export const BarreArgent = ({ bilan }: { bilan: Bilan }) => <span className={styles.barre} role="img" aria-label={bilan.argent.map(p => `${p.nom} : ${dt(p.cout)}`).join(', ')} title={bilan.argent.map(p => `${p.nom} : ${dt(p.cout)}`).join('\n')}>{bilan.argent.map(p => <i key={p.nom} style={{ ...teinteArgent(p.nom), width: `${bilan.total ? p.cout * 100 / bilan.total : 100 / bilan.argent.length}%` }} />)}</span>
