'use client'

import styles from '@/components/shell/carte-fiche.module.css'
import { ORDRE_SERVICES, SERVICES, type Service } from '@/lib/registre-terrain'

/** Ce qu'un garage propose, et la marque qu'il affiche. */
export function ChampsServices({ services, reseau, onServices, onReseau }: { services: Service[]; reseau: string; onServices: (s: Service[]) => void; onReseau: (r: string) => void }) {
  return <><label>Réseau ou marque (facultatif)<input maxLength={80} value={reseau} placeholder="Marque affichée" onChange={e => onReseau(e.target.value)} /></label>
    <p>Services (facultatif)</p><div className={styles.couches}>{ORDRE_SERVICES.map(s => <label key={s}><input type="checkbox" checked={services.includes(s)} onChange={e => onServices(e.target.checked ? [...services, s] : services.filter(x => x !== s))} />{SERVICES[s]}</label>)}</div></>
}
