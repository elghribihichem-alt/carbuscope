'use client'
import { ECLAIRAGES, ORIENTATIONS, type SaisieFace } from '@/lib/affichage'

export type EtatFace = Pick<SaisieFace, 'orientation' | 'eclairage' | 'basM'>
export const enNombre = (t: string) => t.trim() === '' ? null : Number(t.replace(/\s/g, '').replace(',', '.'))
/** Ce qu'une régie sait de sa face et que l'enseigne ne voit pas de son bureau. */
export function ChampsEtat({ etat, mettre }: { etat: EtatFace; mettre: (e: EtatFace) => void }) {
  return <>
    <label>La face regarde vers…<select className="tx-champ" value={etat.orientation ?? ''} onChange={e => mettre({ ...etat, orientation: (e.target.value || null) as EtatFace['orientation'] })}><option value="">Choisir</option>{Object.entries(ORIENTATIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label>Éclairage<select className="tx-champ" value={etat.eclairage ?? ''} onChange={e => mettre({ ...etat, eclairage: (e.target.value || null) as EtatFace['eclairage'] })}><option value="">Choisir</option>{Object.entries(ECLAIRAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label>Hauteur du bas du panneau, en mètres<input className="tx-champ" type="number" min={0} max={30} step={0.1} value={etat.basM ?? ''} onChange={e => mettre({ ...etat, basM: e.target.value === '' ? null : Number(e.target.value) })} /></label>
  </>
}
