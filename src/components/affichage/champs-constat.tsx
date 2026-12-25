'use client'

import styles from '@/components/shell/carte-fiche.module.css'
import { HORS_ENSEIGNE, type SaisieConstat } from '@/lib/affichage'
import { NETWORK_BRANDS } from '@/lib/station-statistics'

export const aujourdhui = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' })
export type BrouillonConstat = Omit<SaisieConstat, 'vu'> & { vu: string }
export const constatVide = (faceId: string): BrouillonConstat => ({ faceId, vu: '', sujet: '', note: '', le: aujourdhui() })
export function ChampsConstat({ constat, faces, marque, onChange }: { constat: BrouillonConstat; faces: { id: string; code: string }[]; marque: string | null; onChange: (c: BrouillonConstat) => void }) {
  const mettre = (patch: Partial<BrouillonConstat>) => onChange({ ...constat, ...patch }), enseignes = Object.entries(NETWORK_BRANDS).sort(([a], [b]) => Number(b === marque) - Number(a === marque)), publicite = constat.vu && !['VIDE', 'RETIRE'].includes(constat.vu)
  return <>
    {faces.length > 1 && <label>Quelle face ?<select value={constat.faceId} onChange={e => mettre({ faceId: e.target.value })}>{faces.map(f => <option key={f.id} value={f.id}>{f.code}</option>)}</select></label>}
    <label>Ce qui est affiché<select value={constat.vu} onChange={e => mettre({ vu: e.target.value })}><option value="">Choisir…</option>{enseignes.map(([k, v]) => <option key={k} value={k}>{v}{k === marque ? ' (nous)' : ''}</option>)}{Object.entries(HORS_ENSEIGNE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    {publicite && <label>Sujet de l’affiche (facultatif)<input maxLength={80} value={constat.sujet} placeholder="Huile moteur" onChange={e => mettre({ sujet: e.target.value })} /></label>}
    <div className={styles.paire}><label>Vu le<input type="date" max={aujourdhui()} value={constat.le} onChange={e => mettre({ le: e.target.value })} /></label>
      <label>Note (facultatif)<input maxLength={300} value={constat.note} placeholder="Affiche déchirée" onChange={e => mettre({ note: e.target.value })} /></label></div>
  </>
}
