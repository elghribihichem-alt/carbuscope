import type { Etat } from '@/lib/demandes-terrain'

export const COULEUR_ETAT: Record<Etat, string> = { A_ETUDIER: '#0f7d8c', A_VISITER: '#b26a12', FAVORABLE: '#1d6b45', REFUSEE: '#9b2c2c', SIGNEE: '#14181f' }
/** « 45 000 » et « 3,8 » sont acceptés ; vide : non renseigné ; illisible : NaN, refusé par le schéma. */
export const lireNombre = (t: string) => t.trim() === '' ? null : Number(t.replace(/\s/g, '').replace(',', '.'))
export const ecrireNombre = (v: number | null | undefined) => v === null || v === undefined ? '' : String(v).replace('.', ',')
export const jourDit = (iso: string) => new Date(iso).toLocaleDateString('fr-FR')
export const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

export async function envoyer(method: 'POST' | 'PATCH', corps: unknown): Promise<{ numero?: string }> {
  const r = await fetch('/api/radar/demandes', { method, cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }), d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error ?? 'Enregistrement indisponible.')
  return d
}
