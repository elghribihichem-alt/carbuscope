'use client'

import { useMemo, useState } from 'react'
import { Wand2 } from 'lucide-react'
import tables from '@/components/competition/competition.module.css'
import page from '@/components/shell/carte-fiche.module.css'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ORIENTATIONS } from '@/lib/affichage'
import { adresseDe, dt, type NomLieu } from '@/lib/affichage-exports'
import { direRegie, direSens, direTaille, ECARTS, enFace, proposer, remiseDe, type Grille, type SaisieCampagne, type Vue } from '@/lib/campagnes'
import { casseNomStation } from '@/lib/libelles-station'
import { distance, nombre } from '@/lib/stations-carte'
import styles from './affichage.module.css'

const nombreDe = (t: string) => Number(t.replace(/\s/g, '').replace(',', '.'))
/** Un budget, une durée : les faces qui mènent à nos stations, avec la raison de chaque choix et ce qui a été écarté. */
export function Proposer({ vues, grille, nom, occupe, erreur, fermer, creer }: { vues: Vue[]; grille: Grille; nom: NomLieu; occupe: boolean; erreur: string; fermer: () => void; creer: (c: SaisieCampagne) => void }) {
  const choix = (lire: (v: Vue) => string) => [...new Set(vues.map(lire))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })), lesRegies = choix(v => v.regie), lesFormats = choix(v => v.format)
  const [titre, setTitre] = useState(''), [budget, setBudget] = useState(''), [semaines, setSemaines] = useState(1), [debut, setDebut] = useState(''), [kmMax, setKmMax] = useState(3), [cible, setCible] = useState(''), [regies, setRegies] = useState(lesRegies), [formats, setFormats] = useState(lesFormats), [confirmees, setConfirmees] = useState(false)
  const nosStations = useMemo(() => [...new Map(vues.flatMap(v => v.sens.flatMap(s => s.notre ? [[s.notre.station.id, s.notre.station] as const] : []))).values()].sort((a, b) => a.name.localeCompare(b.name, 'fr')), [vues])
  const n = nombreDe(budget), pret = budget.trim() !== '' && Number.isFinite(n) && n > 0 && regies.length > 0 && formats.length > 0
  const stations = cible.startsWith('g:') ? nosStations.filter(s => s.gouvernorat === cible.slice(2)).map(s => s.id) : cible ? [cible] : []
  const p = pret ? proposer(vues, { budget: n, semaines, kmMax, confirmees, regies, formats, stations }, grille) : null, aConfirmer = p?.retenues.filter(r => !r.vue.face.orientation).length ?? 0
  const cases = (legende: string, valeurs: string[], dire: (v: string) => string, prises: string[], mettre: (l: string[]) => void) => <fieldset className={styles.cases}><legend>{legende}</legend>{valeurs.map(v => <label key={v}><input type="checkbox" checked={prises.includes(v)} onChange={() => mettre(prises.includes(v) ? prises.filter(x => x !== v) : [...prises, v])} />{dire(v)}</label>)}</fieldset>
  const valider = () => p && creer({ nom: titre.trim() || `Proposition à ${nombre(n)} DT`, message: '', debut: debut || null, semaines, budget: n, factures: [], faces: p.retenues.map(r => enFace(r.vue, r.prix)), remises: [...new Set(p.retenues.map(r => r.vue.regie))].flatMap(regie => { const pct = remiseDe(grille.remises, regie); return pct ? [{ regie, pct }] : [] }) })
  return <Dialog open onOpenChange={o => { if (!o) fermer() }}><DialogContent className="sm:max-w-5xl" style={{ maxHeight: '92dvh', overflowY: 'auto' }}>
    <DialogHeader><DialogTitle>Proposer une campagne</DialogTitle><DialogDescription>Avec vos prix, pose et impression comprises, par semaines de 7 jours. La proposition se corrige ensuite dans le simulateur.</DialogDescription></DialogHeader>
    <div className={page.page}>
      <div className={styles.champs}>
        <label>Budget, DT hors taxes<input inputMode="decimal" autoFocus value={budget} placeholder="6000" onChange={e => setBudget(e.target.value)} /></label>
        <label>Durée, en semaines de 7 jours<input type="number" min={1} max={52} value={semaines} onChange={e => setSemaines(Math.max(1, Math.min(52, Math.round(Number(e.target.value)) || 1)))} /></label>
        <label>Début (facultatif)<input type="date" value={debut} onChange={e => setDebut(e.target.value)} /></label>
        <label>Pour quelles stations<select value={cible} onChange={e => setCible(e.target.value)}><option value="">Toutes nos stations</option><optgroup label="Un gouvernorat">{[...new Set(nosStations.map(s => s.gouvernorat))].map(g => <option key={g} value={`g:${g}`}>{nom(g)}</option>)}</optgroup><optgroup label="Une station">{nosStations.map(s => <option key={s.id} value={s.id}>{casseNomStation(s.name)}</option>)}</optgroup></select></label>
        <label>Station à moins de, par la route<select value={kmMax} onChange={e => setKmMax(Number(e.target.value))}>{[1, 2, 3, 5, 8].map(k => <option key={k} value={k}>{distance(k)}</option>)}</select></label>
        <label>Nom (facultatif)<input value={titre} maxLength={80} onChange={e => setTitre(e.target.value)} /></label>
      </div>
      {cases('Régies', lesRegies, direRegie, regies, setRegies)}{cases('Formats', lesFormats, direTaille, formats, setFormats)}
      <div className={styles.cases}><label><input type="checkbox" checked={confirmees} onChange={e => setConfirmees(e.target.checked)} />Seulement les faces dont l’orientation est connue</label></div>
      {!p ? <p className={page.vide}>{budget.trim() && !(n > 0) ? 'Indiquez un budget en chiffres.' : regies.length && formats.length ? 'Indiquez un budget pour voir la proposition.' : 'Choisissez au moins une régie et un format.'}</p> : <>
        <p className={page.message}><strong>{p.retenues.length} face{p.retenues.length > 1 ? 's' : ''} pour {dt(p.total)}</strong> sur {dt(n)}, {semaines} semaine{semaines > 1 ? 's' : ''}. {new Set(p.retenues.map(r => r.sens.notre!.station.id)).size} de nos stations servies.</p>
        {aConfirmer > 0 && <p className={page.alerte}>{aConfirmer === p.retenues.length ? 'Toutes ces faces sont à confirmer' : `${aConfirmer} face${aConfirmer > 1 ? 's sont' : ' est'} à confirmer`} : personne n’a encore relevé de quel côté elles regardent. Le sens vient de la direction écrite par la régie ; sans elle, c’est le plus utile des deux. Demandez l’orientation avant de signer.</p>}
        {p.retenues.length > 0 && <div className={tables.scroll} style={{ maxHeight: 340, overflowY: 'auto' }}><table className={tables.table} style={{ minWidth: 700 }}><thead style={{ position: 'sticky', top: 0 }}><tr>{['Face', 'Régie et format', 'Adresse', 'Pourquoi', 'Coût HT'].map(t => <th key={t}>{t}</th>)}</tr></thead><tbody>{p.retenues.map(r => <tr key={r.vue.cle}><td><strong>{r.vue.face.code}</strong></td><td>{direRegie(r.vue.regie)}<small>{direTaille(r.vue.format)}</small></td><td>{adresseDe(r.vue.panneau, nom)}</td><td>{!r.vue.face.orientation && (r.vue.probable ? `Probable, vers ${ORIENTATIONS[r.sens.vers]}${r.vue.face.direction ? ` (la régie écrit « ${r.vue.face.direction} »)` : ''} : ` : `Si elle est vue en allant vers ${ORIENTATIONS[r.sens.vers]} : `)}{direSens(r.sens)}</td><td className={tables.nombre}>{dt(r.cout)}</td></tr>)}</tbody></table></div>}
        <p className={page.aide}>{p.examinees} faces examinées. {(Object.keys(ECARTS) as (keyof typeof ECARTS)[]).filter(k => p.ecarts[k]).map(k => `${p.ecarts[k]} ${ECARTS[k]}`).join(', ')}{Object.values(p.ecarts).some(Boolean) && '. '}Une station après l’autre, la station à droite et la plus proche d’abord.</p></>}
      {erreur && <p role="alert" className={page.erreur}>{erreur}</p>}
    </div>
    <DialogFooter><Button variant="outline" disabled={occupe} onClick={fermer}>Annuler</Button><Button disabled={!p?.retenues.length || occupe} onClick={valider}><Wand2 aria-hidden />{occupe ? 'Création…' : 'Créer cette campagne'}</Button></DialogFooter>
  </DialogContent></Dialog>
}
