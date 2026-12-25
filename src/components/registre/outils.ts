import type { Etat, Operation, Registre } from '@/lib/registre-terrain'

export const COULEURS: Record<Registre, Record<Etat, string>> = { INFORMEL: { REPERE: '#b26a12', VU: '#9b2c2c', DISPARU: '#5f6b78' }, GARAGE: { REPERE: '#b26a12', VU: '#3d4f8a', DISPARU: '#5f6b78' } }
export const COULEUR_HUB = '#0f7d8c'
/** Triangle ou hexagone : un lieu relevé ne se confond ni avec une station, ronde, ni avec une gare, carrée. */
export const FORMES: Record<Registre, string> = { INFORMEL: 'M12 2.5 22 20.5H2z', GARAGE: 'M12 2 20.7 7v10L12 22 3.3 17V7z' }
export const jourDit = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/')
export const aujourdhui = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' })

export type Corps = { points: unknown[] } | { id: string; version: number; operation: Operation } | { id: string; version: number; accepter: boolean }
/** Même écran, deux adresses : l'espace de l'enseigne, ou le socle commun dans la console. */
export async function envoyer(url: string, method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', corps?: Corps): Promise<unknown> {
  const r = await fetch(url, { method, cache: 'no-store', ...(corps ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) } : {}) }), d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error ?? 'Enregistrement indisponible.')
  return d.resultat
}
