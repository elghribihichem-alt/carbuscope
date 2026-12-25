'use client'

import { BrandLogo } from '@/components/shell/brand-logo'
import { type Vue } from '@/lib/campagnes'
import { kmLeLong, type Sens } from '@/lib/conduite'
import { distance } from '@/lib/stations-carte'
import styles from './affichage.module.css'

/** La route après la face, à l'échelle : les stations dans l'ordre où le conducteur les rencontre, et les autres faces de la campagne sur ce trajet. */
export function Parcours({ vue, sens, retenues, onFace }: { vue: Vue; sens: Sens | null; retenues: Vue[]; onFace: (cle: string) => void }) {
  if (!sens) return null
  const stations = [...sens.avant, ...(sens.notre ? [sens.notre] : [])], bout = sens.notre?.km ?? 3, place = (km: number) => `${Math.min(100, km / bout * 100)}%`
  const faces = [{ v: vue, km: 0 }, ...retenues.filter(v => v.panneau.id !== vue.panneau.id).flatMap(v => { const km = v.sens.some(s => sens.voies.includes(s.voies[0])) ? kmLeLong(sens.trace, v.panneau.point) : null; return km === null ? [] : [{ v, km }] })]
  return <section className={styles.bloc} aria-label="Le parcours après la face">
    <div className={styles.tete}><h2>Le parcours, station après station</h2><small>{sens.route || 'Route sans nom'}, sur {distance(bout)}. Sens lus sur le réseau routier, à confirmer sur place.</small></div>
    <div style={{ overflowX: 'auto' }}><div className={styles.route}>
      <div className={styles.chaussee} aria-hidden><svg><defs><pattern id="bb-fleches" width="110" height="32" patternUnits="userSpaceOnUse"><path d="M38 16H60M53 10L60 16L53 22" fill="none" stroke="#fff" strokeWidth="2.5" /></pattern></defs><rect width="100%" height="32" fill="url(#bb-fleches)" /></svg></div>
      {stations.map(a => <div key={a.station.id} className={styles.repere} data-place="haut" style={{ left: place(a.km) }} title={`${a.station.brandName} ${a.station.name}`}><BrandLogo slug={a.station.brandSlug} name={a.station.brandName} /><span>{a.station.own ? <strong>{distance(a.km)}</strong> : distance(a.km)}</span></div>)}
      {faces.map(({ v, km }) => <div key={v.cle} className={styles.repere} data-place="bas" data-actif={v.cle === vue.cle || undefined} style={{ left: place(km) }}><button type="button" onClick={() => onFace(v.cle)}>{v.face.code}</button></div>)}
    </div></div>
  </section>
}
