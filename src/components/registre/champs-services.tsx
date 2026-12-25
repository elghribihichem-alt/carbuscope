'use client'

import styles from '@/components/shell/carte-fiche.module.css'
import { direServices, ORDRE_SERVICES, SERVICES, type Service } from '@/lib/registre-terrain'

/** Ce qu'un garage propose, et la marque qu'il affiche. Replié dans une liste d'ajout, pour garder les lignes courtes. */
export function ChampsServices({ services, reseau, onServices, onReseau, replie = false }: { services: Service[]; reseau: string; onServices: (s: Service[]) => void; onReseau: (r: string) => void; replie?: boolean }) {
  return <><label>Réseau ou marque (facultatif)<input maxLength={80} value={reseau} placeholder="Marque affichée" onChange={e => onReseau(e.target.value)} /></label>
    <details open={replie ? undefined : true}><summary style={{ cursor: 'pointer' }}>Services{services.length ? ` : ${direServices(services)}` : ' (facultatif)'}</summary>
      <div className={styles.couches} style={{ marginTop: 8 }}>{ORDRE_SERVICES.map(s => <label key={s}><input type="checkbox" checked={services.includes(s)} onChange={e => onServices(e.target.checked ? [...services, s] : services.filter(x => x !== s))} />{SERVICES[s]}</label>)}</div></details></>
}
