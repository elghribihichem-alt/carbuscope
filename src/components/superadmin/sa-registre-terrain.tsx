'use client'

/** Console : socle commun d'un registre, et propositions des enseignes. Les points privés non proposés n'y apparaissent jamais. */
import { useCallback, useEffect, useState } from 'react'
import { Check, Ghost, Wrench, X } from 'lucide-react'
import { useConfirmation } from '@/components/missions/confirmation'
import { envoyer, jourDit } from '@/components/registre/outils'
import { PointsWorkspace } from '@/components/registre/points-workspace'
import styles from '@/components/shell/carte-fiche.module.css'
import { ModuleHeader } from '@/components/shell/module-page'
import { useLieux } from '@/components/territoire/lieux'
import { Button } from '@/components/ui/button'
import { direEtat, direServices, direType, etatDe, REGISTRES, servicesDe, trierReleves, voisins, type EspaceSocle, type Proposition, type Registre } from '@/lib/registre-terrain'
import { distance } from '@/lib/stations-carte'

const ECRANS = {
  INFORMEL: { url: '/api/super/shadow/points', icone: Ghost, description: 'Points de vente informels du socle commun, visibles de toutes les enseignes.' },
  GARAGE: { url: '/api/super/hubs/garages', icone: Wrench, description: 'Garages et ateliers du socle commun, visibles de toutes les enseignes. Les hubs des enseignes n’y figurent pas.' },
}

export function SaRegistreTerrain({ registre }: { registre: Registre }) {
  const { url, icone, description } = ECRANS[registre], { module, un } = REGISTRES[registre]
  const { nom } = useLieux(), [confirmer, fenetre] = useConfirmation(), [espace, setEspace] = useState<EspaceSocle | null>(null), [erreur, setErreur] = useState(''), [occupe, setOccupe] = useState(false)
  const lire = useCallback(async () => {
    const r = await fetch(url, { cache: 'no-store' }), d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(d.error ?? 'Socle indisponible.')
    setEspace(d)
  }, [url])
  useEffect(() => { lire().catch(e => setErreur(e.message)) }, [lire])
  async function trancher(p: Proposition, accepter: boolean) {
    if (!(await confirmer(accepter ? { titre: `Ajouter « ${p.repere} » au socle ?`, texte: `Toutes les enseignes verront ce ${un}.`, action: 'Ajouter' } : { titre: `Ne pas retenir « ${p.repere} » ?`, texte: `Le ${un} reste chez ${p.enseigne}, qui verra votre réponse.`, action: 'Ne pas retenir' }))) return
    setOccupe(true); setErreur('')
    try { await envoyer(url, 'PUT', { id: p.id, version: p.version, accepter }); await lire() } catch (e) { setErreur(e instanceof Error ? e.message : 'Action impossible.') } finally { setOccupe(false) }
  }
  return <section className="space-y-4">
    <ModuleHeader title={module} icon={icone} description={description} />
    {erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}
    {!espace ? !erreur && <p role="status" className={styles.vide}>Chargement…</p> : <>
      {espace.propositions.length > 0 && <section aria-labelledby="propositions"><h2 id="propositions" className={styles.titre}>Proposés par les enseignes · {espace.propositions.length}</h2>
        <div className={styles.tableau}><table><thead><tr>{['Point', 'Enseigne', 'Type et état', 'Lieu', 'Dernier constat', 'Déjà connu', 'Réponse'].map(t => <th key={t} scope="col">{t}</th>)}</tr></thead>
          <tbody>{espace.propositions.map(p => { const [proche] = voisins(p.point, espace.points); return <tr key={p.id}><td><strong>{p.repere}</strong><br /><a className="underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${p.point[1]},${p.point[0]}`}>{p.point[1].toFixed(6)}, {p.point[0].toFixed(6)}</a></td>
            <td>{p.enseigne}</td><td>{direType(registre, p.type)} · {direEtat(registre, etatDe(p)).libelle}{p.services.length > 0 && <><br /><small>{direServices(servicesDe(p))}</small></>}</td><td>{[nom(p.delegation), nom(p.gouvernorat)].filter(Boolean).join(', ')}</td><td>{jourDit(trierReleves(p.releves)[0].le)}</td><td>{proche ? `${proche.point.repere}, à ${distance(proche.km)}` : 'Non'}</td>
            <td><div className={styles.placer}><Button size="sm" disabled={occupe || !espace.droits.modifier} onClick={() => void trancher(p, true)}><Check aria-hidden />Ajouter</Button><Button size="sm" variant="outline" disabled={occupe || !espace.droits.modifier} onClick={() => void trancher(p, false)}><X aria-hidden />Ne pas retenir</Button></div></td></tr> })}</tbody></table></div></section>}
      <PointsWorkspace espace={espace} url={url} socle recharger={lire} />
    </>}
    {fenetre}
  </section>
}
