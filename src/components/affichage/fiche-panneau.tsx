'use client'

import { useState, type FormEvent } from 'react'
import { Eye, ExternalLink, Pencil, Trash2, X } from 'lucide-react'
import { useConfirmation } from '@/components/missions/confirmation'
import { envoyer } from '@/components/mouvements/envoyer'
import styles from '@/components/shell/carte-fiche.module.css'
import { Button } from '@/components/ui/button'
import { constatSchema, direConstat, direFormat, ECLAIRAGES, manquesDe, ORIENTATIONS, type EspaceAffichage, type Panneau } from '@/lib/affichage'
import { autourDe, type Vue } from '@/lib/campagnes'
import { nombre } from '@/lib/stations-carte'
import { ChampsConstat, constatVide } from './champs-constat'
import { PastilleAvis, SensDeLaFace } from './table-faces'
import { StationsAutour } from './tableau-parc'

const jourDit = (iso: string) => iso.split('-').reverse().join('/')

export function FichePanneau({ panneau: p, vues, calcul, espace, socle, lieu, modifier, fermer, dansTableau, fait }: { panneau: Panneau; vues: Vue[]; calcul: boolean; espace: EspaceAffichage; socle: boolean; lieu: string; modifier: () => void; fermer: () => void; dansTableau?: () => void; fait: (dit: string, garder: boolean) => Promise<void> }) {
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
      <p><a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${p.point[1]},${p.point[0]}`}>Y aller<ExternalLink className="h-3.5 w-3.5" aria-hidden /></a>{dansTableau && <> <button type="button" className={styles.lien} style={{ fontWeight: 400, marginInline: 8 }} onClick={dansTableau}>Voir dans le tableau</button></>} <small>{p.point[1].toFixed(6)}, {p.point[0].toFixed(6)}</small></p>
      {!socle && <><h3>Vu affiché</h3>
        {p.constats.length ? <ul className={styles.liste}>{p.constats.map(c => <li key={c.id} className={styles.axe} style={{ padding: '6px 0' }}><strong>{direConstat(c)}</strong>{p.faces.length > 1 && ` · ${p.faces.find(f => f.id === c.faceId)?.code}`}<small>{jourDit(c.le)} · {c.auteur}{c.note && <><br />{c.note}</>}</small>{droits.modifier && <button type="button" className={styles.lien} style={{ display: 'inline', width: 'auto', border: 0, padding: 0, fontSize: 12, fontWeight: 400 }} disabled={occupe} onClick={() => void retirer(c.id, `${direConstat(c)}, vu le ${jourDit(c.le)}.`)}>Retirer</button>}</li>)}</ul> : <p className={styles.aide}>Personne de chez vous n’a encore noté ce qui est affiché ici.</p>}
        {note ? <form className={styles.saisie} style={{ width: '100%', padding: 0 }} onSubmit={noter} noValidate><ChampsConstat constat={note} faces={p.faces} marque={espace.marque} onChange={setNote} />{erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}<div className={styles.actions}><Button type="button" size="sm" variant="outline" disabled={occupe} onClick={() => { setNote(null); setErreur('') }}>Annuler</Button><Button type="submit" size="sm" disabled={occupe}>Enregistrer</Button></div></form>
          : droits.modifier && <Button size="sm" onClick={() => setNote(constatVide(p.faces[0].id))}><Eye aria-hidden />Noter ce que j’ai vu</Button>}</>}
      {espace.stationsDisponibles && vues.map(v => <div key={v.cle} style={{ width: '100%', display: 'grid', gap: 6 }}><h3>{vues.length > 1 ? `${v.face.code} : ce que rencontre le conducteur` : 'Ce que rencontre le conducteur'}</h3>
        {calcul ? <p className={styles.aide}>Calcul du trajet…</p> : !socle && <><span><PastilleAvis avis={v.avis} /></span><SensDeLaFace vue={v} /></>}<h3>Stations autour, par la route</h3><StationsAutour autour={autourDe(v)} vue={v} calcul={calcul} etroit /></div>)}
      {p.faces.map(f => { const manques = manquesDe(f); return <div key={f.id} style={{ width: '100%' }}><h3>{p.faces.length > 1 ? `Face ${f.code}` : 'La face'}</h3>
        <p>{f.orientation ? `Regarde vers ${ORIENTATIONS[f.orientation]}` : 'Orientation à relever'}{f.parNous && ', noté par votre enseigne'}{f.direction && <><br />Conducteurs vers {f.direction}</>}{f.eclairage && <><br />{ECLAIRAGES[f.eclairage]}</>}{f.basM !== null && <><br />Bas du panneau à {nombre(f.basM, 1)} m</>}{f.passages !== null && <><br />{nombre(f.passages)} passages par jour, déclarés par la régie</>}</p>
        {!socle && droits.modifier && p.origine === 'COMMUN' && (!f.orientation || f.parNous) && <label style={{ display: 'grid', gap: 5, margin: '6px 0' }}>Vous l’avez vue ? Elle regarde vers…<select disabled={occupe} value={f.orientation ?? ''} onChange={e => void agir(() => envoyer('/api/affichage/panneaux', 'PATCH', { action: 'ORIENTATION', ...cible, faceId: f.id, orientation: e.target.value || null }), 'Orientation notée.')}><option value="">Je ne sais pas</option>{Object.entries(ORIENTATIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
        {manques.length > 0 && <p className={styles.aide}>À relever : {manques.join(', ')}.</p>}</div> })}
      <p className={styles.aide}>{p.origine === 'COMMUN' ? 'Référentiel commun, vu de toutes les enseignes.' : 'Repéré par votre enseigne, visible chez vous seulement.'}{!socle && ' Vos constats restent toujours chez vous.'}</p>
      {!note && erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}
      {(socle || p.origine === 'PRIVE') && <div className={styles.placer}>{droits.modifier && <Button size="sm" variant="outline" disabled={occupe} onClick={modifier}><Pencil aria-hidden />Modifier</Button>}{!socle && droits.supprimer && <Button size="sm" variant="outline" disabled={occupe} onClick={() => void supprimer()}><Trash2 aria-hidden />Supprimer</Button>}</div>}
    </div>{fenetre}</>
}
