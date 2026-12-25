'use client'

/** Console : mouvements que les enseignes proposent. Rien d'autre de leur espace n'apparaît ici. */
import { useCallback, useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import { useConfirmation } from '@/components/missions/confirmation'
import { envoyer } from '@/components/mouvements/envoyer'
import styles from '@/components/shell/carte-fiche.module.css'
import { useLieux } from '@/components/territoire/lieux'
import { Button } from '@/components/ui/button'
import { ENSEIGNES, ETATS, SOURCES, TYPES, type Proposee } from '@/lib/mouvements'
import { NETWORK_BRANDS } from '@/lib/station-statistics'
import { useAppStore } from '@/store/app-store'

export function SaMouvements() {
  const { nom } = useLieux(), peut = useAppStore(s => s.session?.platformCanWrite === true), [confirmer, fenetre] = useConfirmation()
  const [liste, setListe] = useState<Proposee[] | null>(null), [erreur, setErreur] = useState(''), [occupe, setOccupe] = useState(false), [saisies, setSaisies] = useState<Record<string, { nom: string; enseigne: string }>>({})
  const lire = useCallback(async () => {
    const r = await fetch('/api/super/mouvements', { cache: 'no-store' }), d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(d.error ?? 'Propositions indisponibles.')
    setListe(d.propositions)
  }, [])
  useEffect(() => { lire().catch(e => setErreur(e.message)) }, [lire])
  const saisie = (p: Proposee) => saisies[p.id] ?? { nom: p.nom, enseigne: p.enseigne ?? '' }
  async function trancher(p: Proposee, accepter: boolean) {
    const s = saisie(p)
    if (accepter && !p.stationCode && (!s.nom.trim() || !s.enseigne)) { setErreur('Donnez un nom et une enseigne à la nouvelle station.'); return }
    if (!(await confirmer(accepter ? { titre: `Retenir « ${TYPES[p.type].libelle} » ?`, texte: p.stationCode ? `L’état de ${p.nom} change dans le référentiel commun, pour toutes les enseignes.` : `« ${s.nom} » entre dans le référentiel commun, pour toutes les enseignes.`, action: 'Retenir' } : { titre: 'Ne pas retenir ce mouvement ?', texte: `Il reste chez ${p.proposePar}, qui verra votre réponse.`, action: 'Ne pas retenir' }))) return
    setOccupe(true); setErreur('')
    try { await envoyer('/api/super/mouvements', 'PUT', { enseigneId: p.enseigneId, id: p.id, version: p.version, accepter, ...(accepter && !p.stationCode ? { nom: s.nom.trim(), enseigne: s.enseigne } : {}) }); await lire() } catch (e) { setErreur(e instanceof Error ? e.message : 'Action impossible.') } finally { setOccupe(false) }
  }
  return <section className={styles.page} aria-label="Mouvements proposés">
    <p className={styles.aide}>Une enseigne garde ses mouvements chez elle. Seuls ceux qu’elle propose arrivent ici, sans sa note ni le nom de la personne.</p>
    {!peut && <p className={styles.message}>Consultation seule : activez la double authentification (2FA) de votre compte pour répondre.</p>}
    {erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}
    {!liste ? !erreur && <p role="status" className={styles.vide}>Chargement…</p> : !liste.length ? <p className={styles.vide}>Aucune proposition en attente.</p>
      : <div className={styles.tableau}><table><thead><tr>{['Mouvement', 'Station', 'Lieu', 'Constaté le', 'Proposé par', 'Réponse'].map(t => <th key={t} scope="col">{t}</th>)}</tr></thead>
        <tbody>{liste.map(p => <tr key={`${p.enseigneId}${p.id}`}><td><strong>{TYPES[p.type].libelle}</strong>{p.type === 'REPRISE' && <><br />par {p.enseigneNom}</>}</td>
          <td>{p.stationCode ? <>{p.nom}<br /><small>{p.stationCode} · aujourd’hui : {ETATS[p.etatActuel ?? 'UNKNOWN'] ?? p.etatActuel}</small></> : <div className={styles.page} style={{ gap: 6 }}><input aria-label="Nom de la station" maxLength={120} value={saisie(p).nom} onChange={e => setSaisies({ ...saisies, [p.id]: { ...saisie(p), nom: e.target.value } })} />
            <select aria-label="Enseigne de la station" value={saisie(p).enseigne} onChange={e => setSaisies({ ...saisies, [p.id]: { ...saisie(p), enseigne: e.target.value } })}><option value="">Enseigne à préciser</option>{ENSEIGNES.map(b => <option key={b} value={b}>{NETWORK_BRANDS[b]}</option>)}</select></div>}</td>
          <td>{[p.delegation ? nom(p.delegation) : '', nom(p.gouvernorat)].filter(Boolean).join(', ')}{p.point && <><br /><a className="underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${p.point[1]},${p.point[0]}`}>{p.point[1].toFixed(6)}, {p.point[0].toFixed(6)}</a></>}</td>
          <td>{p.le.split('-').reverse().join('/')}<br /><small>{SOURCES[p.source]}</small></td><td>{p.proposePar}</td>
          <td><div className={styles.placer}><Button size="sm" disabled={occupe || !peut} onClick={() => void trancher(p, true)}><Check aria-hidden />Retenir</Button><Button size="sm" variant="outline" disabled={occupe || !peut} onClick={() => void trancher(p, false)}><X aria-hidden />Ne pas retenir</Button></div></td></tr>)}</tbody></table></div>}
    {fenetre}
  </section>
}
