'use client'

import { useState } from 'react'
import { Check, X } from 'lucide-react'
import page from '@/components/shell/carte-fiche.module.css'
import { Button } from '@/components/ui/button'
import { ECLAIRAGES, formatDe, ORIENTATIONS, type Panneau } from '@/lib/affichage'
import { adresseDe, dt, type NomLieu } from '@/lib/affichage-exports'
import { AVIS, cleFace, direRegie, semaineDEntree, type Campagne, type Vue } from '@/lib/campagnes'
import { nombre } from '@/lib/stations-carte'
import { jourDe, panneauPropose, semainesDe, type Depot, type DepotProposition, type DepotReponse, type Photo, type Semaine, type Suivi } from '@/lib/suivi-affichage'
import styles from './affichage.module.css'
import { VignettePhoto } from './suivi'
import { PastilleAvis, SensDeLaFace } from './table-faces'

type Agir = (corps: object, dit: string, parc?: boolean) => Promise<unknown>
type Outils = { modifier: boolean; occupe: boolean; agir: Agir }
const MOTIFS = ['Affiche illisible', 'Lieu impossible à reconnaître', 'Ce n’est pas notre affiche', 'Ce n’est pas ce panneau']
/** Tout ce que les régies ont envoyé et que personne n'a encore regardé. Le reste se lit dans le tableau. */
export function ATraiter({ campagne, jour, depots, suivi, parPanneau, lire, nom, ...o }: { campagne: Campagne; jour: string; depots: Depot[]; suivi: Suivi; parPanneau: Map<string, Panneau>; lire: (p: Panneau) => Vue[]; nom: NomLieu } & Outils) {
  const adresse = (id: string) => { const p = parPanneau.get(id); return p ? adresseDe(p, nom) : '' }, codes = new Map(suivi.faces.map(f => [cleFace(f), f.code]))
  const propositions = depots.filter((d): d is DepotProposition => d.type === 'PROPOSITION' && d.etat === 'RECU'), reponses = suivi.faces.flatMap(f => f.reponse?.etat === 'RECU' ? [f.reponse] : [])
  const photos = suivi.faces.flatMap(f => f.semaines.map(w => ({ cle: `${cleFace(f)}|${w.semaine.rang}`, f, rang: w.semaine.rang, lot: w.photos.filter(p => p.etat === 'RECU') })).filter(x => x.lot.length))
  if (!propositions.length && !reponses.length && !photos.length) return <p className={page.vide}>Rien à traiter. Les réponses, les photos et les faces proposées par les régies arriveront ici.</p>
  return <section><h3 className={page.titre}>À traiter</h3><ul className={styles.boite}>
    {photos.map(({ cle, f, rang, lot }) => <li key={cle}><div><p><strong>{f.code}, semaine {rang + 1}</strong></p><p className={page.aide}>{direRegie(f.regie)}, {adresse(f.panneauId)}</p></div><ul className={styles.photos}>{lot.map(p => <li key={p.id}><VignettePhoto photo={p} /><Decider id={p.id} motifs={MOTIFS} {...o} /></li>)}</ul></li>)}
    {propositions.map(p => <Proposee key={p.id} depot={p} entree={campagne.debut && semaineDEntree(campagne, jour) ? semainesDe(campagne.debut, campagne.semaines)[semaineDEntree(campagne, jour)] : null} lire={lire} {...o} />)}
    {reponses.map(r => <Reponse key={r.id} depot={r} code={codes.get(cleFace(r.donnees)) ?? ''} adresse={adresse(r.donnees.panneauId)} panneau={parPanneau.get(r.donnees.panneauId)} {...o} />)}
  </ul></section>
}
function Decider({ id, motifs, accepter = 'Accepter', dit = 'Accepté.', parc = false, modifier, occupe, agir }: { id: string; motifs: string[]; accepter?: string; dit?: string; parc?: boolean } & Outils) {
  const [refus, setRefus] = useState<string | null>(null)
  if (!modifier) return null
  if (refus === null) return <span className={styles.groupe}><Button size="sm" disabled={occupe} onClick={() => void agir({ action: 'ACCEPTER', id }, dit, parc)}><Check aria-hidden />{accepter}</Button><Button size="sm" variant="outline" disabled={occupe} onClick={() => setRefus('')}><X aria-hidden />Refuser</Button></span>
  return <form className={styles.refus} onSubmit={e => { e.preventDefault(); void agir({ action: 'REFUSER', id, motif: refus }, 'Refusé. La régie lira votre raison.') }}><label>Pourquoi ? La régie le lira.<input autoFocus list={`motifs-${id}`} maxLength={160} value={refus} onChange={e => setRefus(e.target.value)} /></label><datalist id={`motifs-${id}`}>{motifs.map(m => <option key={m} value={m} />)}</datalist><span className={styles.groupe}><Button type="submit" size="sm" disabled={occupe || refus.trim().length < 3}>Refuser</Button><Button type="button" size="sm" variant="outline" onClick={() => setRefus(null)}>Annuler</Button></span></form>
}
function Proposee({ depot: p, entree, lire, ...o }: { depot: DepotProposition; entree: Semaine | null; lire: (p: Panneau) => Vue[] } & Outils) {
  const d = p.donnees, panneau = panneauPropose(p), vue = lire(panneau)[0]
  return <li><div><p><strong>{p.regie} propose une face : {d.repere}</strong> <PastilleAvis avis={vue.avis} /></p>
    <p className={page.aide}>{[formatDe(panneau), `${dt(d.prix)} les 7 jours`, d.eclairage && ECLAIRAGES[d.eclairage].toLowerCase(), d.passages !== null && `${nombre(d.passages)} passages par jour, déclarés par la régie`, d.note, `reçue le ${jourDe(p.creeLe)}`].filter(Boolean).join(', ')}</p>
    <div className={styles.avisPropose}><SensDeLaFace vue={vue} /></div>
    <p className={page.aide}>Cet avis est calculé ici. La régie ne le voit pas.{entree && ` Acceptée aujourd’hui, la face compte à partir de la semaine ${entree.rang + 1}, le ${jourDe(entree.de)}. Vous pouvez le changer dans le simulateur.`}</p>
    <Decider id={p.id} motifs={['Trop chère', 'Loin de nos stations', 'Un concurrent passe avant nous', 'Format qui ne convient pas']} accepter="Accepter et l’ajouter à la campagne" dit="Face ajoutée à la campagne et à votre parc." parc {...o} /></div>
    {p.aPhoto && <a className={styles.grandePhoto} href={`/api/affichage/photos/${p.id}`} target="_blank" rel="noreferrer"><img src={`/api/affichage/photos/${p.id}`} alt={`Face proposée, ${d.repere}`} loading="lazy" /></a>}</li>
}
function Reponse({ depot: r, code, adresse, panneau, modifier, occupe, agir }: { depot: DepotReponse; code: string; adresse: string; panneau?: Panneau } & Outils) {
  const d = r.donnees, face = panneau?.faces.find(f => f.id === d.faceId), nouvelle = d.orientation && face && d.orientation !== face.orientation, possible = nouvelle && (panneau!.origine === 'PRIVE' || !face.orientation || face.parNous)
  return <li><div><p><strong>{code} : {d.disponible ? 'disponible' : 'pas disponible'} à ces dates</strong></p><p className={page.aide}>{direRegie(r.regie)}, {adresse}, le {jourDe(r.creeLe)}</p>
    <p>{[d.orientation && `Regarde vers ${ORIENTATIONS[d.orientation]}`, d.eclairage && ECLAIRAGES[d.eclairage].toLowerCase(), d.basM !== null && `bas du panneau à ${nombre(d.basM, 1)} m`, d.note].filter(Boolean).join(', ')}</p>
    {nouvelle && face.orientation && <p className={page.alerte}>La fiche du panneau dit {ORIENTATIONS[face.orientation]}.</p>}
    {!d.disponible && <p className={page.aide}>Remplacez cette face dans le simulateur, ou demandez à la régie d’en proposer une autre.</p>}
    {modifier && <span className={styles.groupe}>{possible && <Button size="sm" disabled={occupe} onClick={() => void agir({ action: 'ACCEPTER', id: r.id, reprendre: true }, `Orientation de ${code} reprise.`, true)}><Check aria-hidden />Reprendre l’orientation</Button>}<Button size="sm" variant="outline" disabled={occupe} onClick={() => void agir({ action: 'ACCEPTER', id: r.id }, '')}>{possible ? 'Vu, sans la reprendre' : 'Vu'}</Button></span>}</div></li>
}
