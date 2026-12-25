'use client'

import { useMemo, useState } from 'react'
import { FileText } from 'lucide-react'
import styles from '@/components/shell/carte-fiche.module.css'
import { useLieux } from '@/components/territoire/lieux'
import { Button } from '@/components/ui/button'
import { mesurerImpact, part, RAYONS_KM } from '@/lib/points-informels'
import type { EspacePoints } from '@/lib/registre-terrain'
import { distance } from '@/lib/stations-carte'

const LIMITE = 30

/** Quelles stations sont entourées de points vus sur place. Des nombres et des distances, jamais des ventes perdues. */
export function ImpactWorkspace({ espace, verifier }: { espace: EspacePoints; verifier: () => void }) {
  const { nom } = useLieux(), [rayon, setRayon] = useState<number>(3), [toutes, setToutes] = useState(false), [occupe, setOccupe] = useState(false), [erreur, setErreur] = useState('')
  const impact = useMemo(() => mesurerImpact(espace.points, espace.stations, rayon), [espace, rayon])
  const auRayon = impact.expositions.filter(e => e.nombres[rayon as (typeof RAYONS_KM)[number]]), lignes = auRayon.filter(e => toutes || e.station.own), mienne = impact.enseignes.find(e => e.own)
  async function rapport() {
    setOccupe(true); setErreur('')
    try { const { telechargerRapportShadow } = await import('@/lib/points-informels-pdf'); await telechargerRapportShadow({ espace, impact, rayonKm: rayon, nom: c => nom(c) || c }) }
    catch { setErreur('Le rapport n’a pas pu être produit.') } finally { setOccupe(false) }
  }
  if (!espace.stationsDisponibles) return <p className={styles.message}>Le droit de consulter Mes stations est nécessaire pour mesurer les distances.</p>
  return <div className={styles.page}>
    {erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}
    <div className={styles.filtres}><label>Autour de chaque station<select value={rayon} onChange={e => setRayon(Number(e.target.value))}>{RAYONS_KM.map(r => <option key={r} value={r}>À moins de {distance(r)}</option>)}</select></label>
      <label>Stations listées<select value={toutes ? '1' : ''} onChange={e => setToutes(e.target.value === '1')}><option value="">{espace.enseigne} seulement</option><option value="1">Toutes les enseignes</option></select></label>
      {espace.droits.exporter && <div className={styles.placer} style={{ alignSelf: 'end' }}><Button size="sm" variant="outline" disabled={occupe || !espace.points.length} onClick={() => void rapport()}><FileText aria-hidden />{occupe ? 'Rapport en cours…' : 'Rapport PDF'}</Button></div>}</div>
    {impact.aVerifier > 0 && <p className={styles.message}>{impact.aVerifier} point{impact.aVerifier > 1 ? 's' : ''} repéré{impact.aVerifier > 1 ? 's' : ''} à distance, hors calcul tant que personne n’est passé. <Button size="sm" variant="outline" onClick={verifier}>Voir les points à vérifier</Button></p>}
    {!impact.vus ? <p className={styles.vide}>Aucun point vu sur place : l’impact ne peut pas encore être mesuré.</p> : <>
      <section className={styles.zone} aria-label="Résumé"><dl className={styles.chiffres} style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        <div><dt>Points vus sur place</dt><dd>{impact.vus}</dd></div>
        <div><dt>{espace.enseigne} exposées à moins de {distance(rayon)}</dt><dd>{mienne ? `${mienne.exposees} sur ${mienne.total}` : '—'}</dd></div>
        <div><dt>Part de votre réseau</dt><dd>{mienne ? part(mienne.exposees, mienne.total) : '—'}</dd></div></dl></section>
      <section aria-labelledby="impact-stations"><h2 id="impact-stations" className={styles.titre}>Stations les plus exposées</h2>
        {lignes.length ? <><div className={styles.tableau}><table><thead><tr>{['Station', 'Gouvernorat', ...RAYONS_KM.map(r => `Points à ${distance(r)}`), 'Point le plus proche'].map(t => <th key={t} scope="col">{t}</th>)}</tr></thead>
          <tbody>{lignes.slice(0, LIMITE).map(e => <tr key={e.station.id}><td className={styles.nombre}><i style={{ background: e.station.brandColor }} />{e.station.name}{toutes && ` · ${e.station.brandName}`}</td><td>{nom(e.station.gouvernorat)}</td>
            {RAYONS_KM.map(r => <td key={r} className={styles.nombre}>{e.nombres[r]}</td>)}<td>{e.proche.point.repere} · {distance(e.proche.km)}</td></tr>)}</tbody></table></div>
          {lignes.length > LIMITE && <p className={styles.aide}>Les {LIMITE} plus exposées sur {lignes.length}. Le rapport PDF les donne toutes.</p>}</> : <p className={styles.vide}>Aucune station {toutes ? '' : `${espace.enseigne} `}à moins de {distance(rayon)} d’un point vu sur place.</p>}</section>
      <section aria-labelledby="impact-gouvernorats"><h2 id="impact-gouvernorats" className={styles.titre}>Par gouvernorat</h2>
        <div className={styles.tableau}><table><thead><tr>{['Gouvernorat', 'Points vus sur place', 'À vérifier', `${espace.enseigne} exposées`, 'Part'].map(t => <th key={t} scope="col">{t}</th>)}</tr></thead>
          <tbody>{impact.gouvernorats.map(g => <tr key={g.code}><td>{nom(g.code)}</td><td className={styles.nombre}>{g.vus}</td><td className={styles.nombre}>{g.aVerifier}</td><td className={styles.nombre}>{g.exposees} sur {g.total}</td><td>{part(g.exposees, g.total)}</td></tr>)}</tbody></table></div></section>
      <section aria-labelledby="impact-enseignes"><h2 id="impact-enseignes" className={styles.titre}>Toutes les enseignes</h2>
        <div className={styles.tableau}><table><thead><tr>{['Enseigne', 'Stations exposées', 'Stations à position sûre', 'Part'].map(t => <th key={t} scope="col">{t}</th>)}</tr></thead>
          <tbody>{impact.enseignes.map(e => <tr key={e.nom}><td className={styles.nombre}><i style={{ background: e.couleur }} />{e.nom}</td><td className={styles.nombre}>{e.exposees}</td><td className={styles.nombre}>{e.total}</td><td>{part(e.exposees, e.total)}</td></tr>)}</tbody></table></div></section></>}
    <p className={styles.aide}>Distances à vol d’oiseau. Une station fermée, en projet ou à position à relever n’est pas mesurée. Le recensement n’est pas complet : un gouvernorat sans point n’est pas un gouvernorat sans vente informelle. Aucune vente perdue n’est estimée.</p>
  </div>
}
