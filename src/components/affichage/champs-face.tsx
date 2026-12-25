'use client'

import styles from '@/components/shell/carte-fiche.module.css'
import { ECLAIRAGES, ORIENTATIONS, type SaisieFace } from '@/lib/affichage'

export const faceVide = (id: string): SaisieFace => ({ id, orientation: null, direction: '', eclairage: null, basM: null })
/** Ce qu'on relève devant une face, en console comme chez une enseigne. Vide : pas encore relevé. */
export function ChampsFace({ titre, face, onChange }: { titre?: string; face: SaisieFace; onChange: (f: SaisieFace) => void }) {
  const mettre = (patch: Partial<SaisieFace>) => onChange({ ...face, ...patch })
  return <fieldset className={styles.page} style={{ gap: 9 }}>{titre && <legend className="mb-1 text-[13px] font-semibold">{titre}</legend>}
    <label>La face regarde vers…<select value={face.orientation ?? ''} onChange={e => mettre({ orientation: (e.target.value || null) as SaisieFace['orientation'] })}><option value="">À relever</option>{Object.entries(ORIENTATIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label>Le conducteur qui la voit va vers…<input maxLength={120} value={face.direction} placeholder="Kairouan centre" onChange={e => mettre({ direction: e.target.value })} /></label>
    <div className={styles.paire}><label>Éclairage<select value={face.eclairage ?? ''} onChange={e => mettre({ eclairage: (e.target.value || null) as SaisieFace['eclairage'] })}><option value="">À relever</option>{Object.entries(ECLAIRAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>Bas du panneau (m)<input type="number" min={0} max={30} step={0.1} value={face.basM ?? ''} placeholder="À relever" onChange={e => mettre({ basM: e.target.value === '' ? null : Number(e.target.value) })} /></label></div>
  </fieldset>
}
