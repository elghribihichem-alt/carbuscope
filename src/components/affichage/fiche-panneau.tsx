'use client'

import { useState, type FormEvent } from 'react'
import { Eye, ExternalLink, Pencil, Trash2, X } from 'lucide-react'
import { useConfirmation } from '@/components/missions/confirmation'
import { envoyer } from '@/components/mouvements/envoyer'
import styles from '@/components/shell/carte-fiche.module.css'
import { Button } from '@/components/ui/button'
import { constatSchema, direConstat, direFormat, ECLAIRAGES, manquesDe, ORIENTATIONS, stationsAutour, type EspaceAffichage, type Panneau, type Proche } from '@/lib/affichage'
import { direStation } from '@/lib/campagnes'
import { distance, nombre, type StationCarte } from '@/lib/stations-carte'
import { ChampsConstat, constatVide } from './champs-constat'
import { PastilleAvis, SensDeLaFace } from './table-faces'
import { useVues } from './use-vues'

const jourDit = (iso: string) => iso.split('-').reverse().join('/')
const direProche = ({ station: s, km }: Proche) => <>{direStation(s)}, <strong>{distance(km)}</strong></>

export function FichePanneau({ panneau: p, espace, socle, lieu, modifier, fermer, fait }: { panneau: Panneau; espace: EspaceAffichage; socle: boolean; lieu: string; modifier: () => void; fermer: () => void; fait: (dit: string, garder: boolean) => Promise<void> }) {
  const { droits } = espace, [confirmer, fenetre] = useConfirmation(), [note, setNote] = useState<ReturnType<typeof constatVide> | null>(null), [erreur, setErreur] = useState(''), [occupe, setOccupe] = useState(false)
  async function agir(action: () => Promise<unknown>, dit: string, garder = true) {
    setOccupe(true); setErreur('')
    try { await action(); await fait(dit, garder) } catch (e) { setErreur(e instanceof Error ? e.message : 'Action impossible.'); setOccupe(false) }
  }
  const cible = { id: p.id, version: p.versionConstats }
  function noter(e: FormEvent) {
    e.preventDefault()
    const lu = constatSchema.safeParse(note)
    if (!lu.success) { setErreur(lu.error.issues[0].message); return }
    void agir(() => envoyer('/api/affichage/panneaux', 'PATCH', { action: 'CONSTAT', ...cible, data: lu.data }), 'Constat noté.')
  }
  const retirer = async (id: string, dit: string) => { if (await confirmer({ titre: 'Retirer ce constat ?', texte: dit, action: 'Retirer', danger: true })) void agir(() => envoyer('/api/affichage/panneaux', 'PATCH', { action: 'RETIRER_CONSTAT', ...cible, constatId: id }), 'Constat retiré.') }
  const supprimer = async () => { if (await confirmer({ titre: `Supprimer ${p.code} ?`, texte: 'Le panneau et ses constats sont effacés de votre espace. L’historique garde la trace de la suppression.', action: 'Supprimer', danger: true })) void agir(() => envoyer(`/api/affichage/panneaux?id=${encodeURIComponent(p.id)}&version=${p.version}`, 'DELETE'), `${p.code} supprimé.`, false) }
  return <><header className={styles.fiche}><div><p>{[p.regie || 'Régie inconnue', direFormat(p.faces[0])].filter(Boolean).join(' · ')}</p><h2>{p.code}</h2></div><Button size="icon" variant="ghost" aria-label="Fermer la fiche" onClick={fermer}><X /></Button></header>
    <div className={styles.corps}>
      <p>{p.repere}<br /><span className={styles.aide}>{lieu}</span></p>
      <p><a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${p.point[1]},${p.point[0]}`}>Y aller<ExternalLink className="h-3.5 w-3.5" aria-hidden /></a> <small>{p.point[1].toFixed(6)}, {p.point[0].toFixed(6)}</small></p>
      {!socle && <><h3>Vu affiché</h3>
        {p.constats.length ? <ul className={styles.liste}>{p.constats.map(c => <li key={c.id} className={styles.axe} style={{ padding: '6px 0' }}><strong>{direConstat(c)}</strong>{p.faces.length > 1 && ` · ${p.faces.find(f => f.id === c.faceId)?.code}`}<small>{jourDit(c.le)} · {c.auteur}{c.note && <><br />{c.note}</>}</small>{droits.modifier && <button type="button" className={styles.lien} style={{ display: 'inline', width: 'auto', border: 0, padding: 0, fontSize: 12, fontWeight: 400 }} disabled={occupe} onClick={() => void retirer(c.id, `${direConstat(c)}, vu le ${jourDit(c.le)}.`)}>Retirer</button>}</li>)}</ul> : <p className={styles.aide}>Personne de chez vous n’a encore noté ce qui est affiché ici.</p>}
        {note ? <form className={styles.saisie} style={{ width: '100%', padding: 0 }} onSubmit={noter} noValidate><ChampsConstat constat={note} faces={p.faces} marque={espace.marque} onChange={setNote} />{erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}<div className={styles.actions}><Button type="button" size="sm" variant="outline" disabled={occupe} onClick={() => { setNote(null); setErreur('') }}>Annuler</Button><Button type="submit" size="sm" disabled={occupe}>Enregistrer</Button></div></form>
          : droits.modifier && <Button size="sm" onClick={() => setNote(constatVide(p.faces[0].id))}><Eye aria-hidden />Noter ce que j’ai vu</Button>}</>}
      {!socle && espace.stationsDisponibles && <><h3>Ce que rencontre le conducteur, par la route</h3><Trajet panneau={p} espace={espace} /></>}
      <h3>Stations autour, à vol d’oiseau</h3>
      <Autour panneau={p} stations={espace.stations} socle={socle} disponibles={espace.stationsDisponibles} />
      {p.faces.map(f => { const manques = manquesDe(f); return <div key={f.id} style={{ width: '100%' }}><h3>{p.faces.length > 1 ? `Face ${f.code}` : 'La face'}</h3>
        <p>{f.orientation ? `Regarde vers ${ORIENTATIONS[f.orientation]}` : 'Orientation à relever'}{f.parNous && ', noté par votre enseigne'}{f.direction && <><br />Conducteurs vers {f.direction}</>}{f.eclairage && <><br />{ECLAIRAGES[f.eclairage]}</>}{f.basM !== null && <><br />Bas du panneau à {nombre(f.basM, 1)} m</>}{f.passages !== null && <><br />{nombre(f.passages)} passages par jour, déclarés par la régie</>}</p>
        {!socle && droits.modifier && p.origine === 'COMMUN' && (!f.orientation || f.parNous) && <label style={{ display: 'grid', gap: 5, margin: '6px 0' }}>Vous l’avez vue ? Elle regarde vers…<select disabled={occupe} value={f.orientation ?? ''} onChange={e => void agir(() => envoyer('/api/affichage/panneaux', 'PATCH', { action: 'ORIENTATION', ...cible, faceId: f.id, orientation: e.target.value || null }), 'Orientation notée.')}><option value="">Je ne sais pas</option>{Object.entries(ORIENTATIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
        {manques.length > 0 && <p className={styles.aide}>À relever : {manques.join(', ')}.</p>}</div> })}
      <p className={styles.aide}>{p.origine === 'COMMUN' ? 'Référentiel commun, vu de toutes les enseignes.' : 'Repéré par votre enseigne, visible chez vous seulement.'}{!socle && ' Vos constats restent toujours chez vous.'}</p>
      {!note && erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}
      {(socle || p.origine === 'PRIVE') && <div className={styles.placer}>{droits.modifier && <Button size="sm" variant="outline" disabled={occupe} onClick={modifier}><Pencil aria-hidden />Modifier</Button>}{!socle && droits.supprimer && <Button size="sm" variant="outline" disabled={occupe} onClick={() => void supprimer()}><Trash2 aria-hidden />Supprimer</Button>}</div>}
    </div>{fenetre}</>
}

/** Ce que rencontre vraiment le conducteur : la même lecture que dans une campagne. */
function Trajet({ panneau, espace }: { panneau: Panneau; espace: EspaceAffichage }) {
  const { vues, routes } = useVues(espace), siennes = vues.filter(v => v.panneau.id === panneau.id)
  if (routes !== 'PRETES') return <p className={styles.aide}>{routes === 'CHARGEMENT' ? 'Lecture du réseau routier…' : 'Réseau routier indisponible : trajet non calculé.'}</p>
  return <>{siennes.map(v => <div key={v.cle} style={{ display: 'grid', gap: 6 }}>{siennes.length > 1 && <strong>{v.face.code}</strong>}<span><PastilleAvis avis={v.avis} /></span><SensDeLaFace vue={v} /></div>)}</>
}

function Autour({ panneau, stations, socle, disponibles }: { panneau: Panneau; stations: StationCarte[]; socle: boolean; disponibles: boolean }) {
  if (!disponibles) return <p className={styles.aide}>Le droit de consulter Mes stations est nécessaire.</p>
  const { proches, notre, concurrent } = stationsAutour(panneau, stations)
  if (socle) return <ul className={styles.liste}>{proches.slice(0, 3).map(x => <li key={x.station.id}>{direProche(x)}</li>)}</ul>
  return <><p>{notre ? <>La nôtre : {direProche(notre)}</> : 'Aucune de nos stations à position sûre.'}<br />{concurrent ? <>Un concurrent : {direProche(concurrent)}</> : 'Aucun concurrent à position sûre.'}</p>
    <p className={styles.aide}>Une station proche peut être derrière le conducteur, ou de l’autre côté de la route : le trajet ci-dessus fait foi.</p></>
}
