'use client'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { LigneAxe } from '@/lib/concurrence-axes'
import type { StationDTO } from '@/lib/types'
import { MAX_FICHES_DETAILLEES, type AdversaireRapportAxes, type LectureRapportAxes, type NiveauRapportAxes } from '@/lib/rapport-axes-pdf'
import styles from './competition.module.css'

const MAX_SELECTION = 3

/** Rapport PDF « Par axe » : quatre questions (sur quoi · pour qui · face à qui · quel détail), chacune sur un seul sujet. */
export function RapportAxesDialog({ ouvert, onOuvert, visibles, stations, ancre, enseignes, nomEnseigne, perimetre, auteur, horsAxe }: {
  ouvert: boolean; onOuvert: (v: boolean) => void; visibles: LigneAxe[]; stations: StationDTO[]; ancre: string; enseignes: string[]
  nomEnseigne: (s: string) => string; perimetre: string; auteur?: string; horsAxe: { approximatives: number; sansAxe: number }
}) {
  const [quoi, setQuoi] = useState<'affiches' | 'choix'>('affiches'), [choix, setChoix] = useState<string[]>([])
  const [lecture, setLecture] = useState<LectureRapportAxes>('enseigne'), [niveau, setNiveau] = useState<NiveauRapportAxes>('synthese')
  const rivaux = useMemo(() => enseignes.filter(e => e !== ancre), [enseignes, ancre])
  const [face, setFace] = useState<AdversaireRapportAxes['mode']>('premier'), [une, setUne] = useState(''), [selection, setSelection] = useState<string[]>([])
  const [enCours, setEnCours] = useState(false)
  const codes = quoi === 'affiches' ? visibles.map(l => l.code) : choix
  const uneEffective = une || rivaux[0] || ''
  const adversaire: AdversaireRapportAxes = { mode: face, enseignes: face === 'enseigne' ? [uneEffective] : face === 'selection' ? selection : [] }
  const selectionInvalide = lecture === 'enseigne' && face === 'selection' && (selection.length < 2 || selection.length > MAX_SELECTION)
  const trop = niveau === 'detaille' && codes.length > MAX_FICHES_DETAILLEES
  const libFace = { premier: 'face au premier concurrent', groupe: 'face au groupe', enseigne: `face à ${nomEnseigne(uneEffective)}`, selection: `face à ${selection.map(nomEnseigne).join(' + ') || '…'}` }[face]
  const resume = `${codes.length} axe${codes.length > 1 ? 's' : ''} · ${lecture === 'neutre' ? 'lecture neutre' : `${nomEnseigne(ancre)} ${libFace}`} · ${niveau === 'synthese' ? 'synthèse' : 'détaillé'}`
  function generer() {
    if (!codes.length) { toast.info('Choisissez au moins un axe.'); return }
    if (selectionInvalide) { toast.info(`Choisissez 2 à ${MAX_SELECTION} enseignes pour la sélection.`); return }
    setEnCours(true)
    toast.promise(import('@/lib/rapport-axes-pdf').then(m => m.telechargerRapportAxes({ stations, codes, ancre, nomEnseigne, enseignes, lecture, niveau, adversaire, perimetre, auteur, horsAxe })).then(() => onOuvert(false)).finally(() => setEnCours(false)),
      { loading: 'Composition du rapport…', success: 'Rapport téléchargé.', error: (e: unknown) => e instanceof Error ? e.message : 'Le rapport n’a pas pu être composé.' })
  }
  return <Dialog open={ouvert} onOpenChange={onOuvert}><DialogContent className={styles.rapportAxes}>
    <DialogHeader><DialogTitle>Rapport · concurrence par axe</DialogTitle><DialogDescription>Quatre questions, un rapport PDF. Les filtres de l’onglet définissent le périmètre.</DialogDescription></DialogHeader>
    <fieldset><legend><b>1</b> Sur quoi ?</legend>
      <label><input type="radio" checked={quoi === 'affiches'} onChange={() => setQuoi('affiches')} />Les {visibles.length} axe{visibles.length > 1 ? 's' : ''} affichés par les filtres</label>
      <label><input type="radio" checked={quoi === 'choix'} onChange={() => setQuoi('choix')} />Choisir les axes{quoi === 'choix' ? ` (${choix.length})` : ''}</label>
      {quoi === 'choix' && <div className={styles.rapportChoix}>{visibles.map(l => <label key={l.code}><input type="checkbox" checked={choix.includes(l.code)} onChange={e => setChoix(c => e.target.checked ? [...c, l.code] : c.filter(x => x !== l.code))} />{l.code}<small>{l.total}</small></label>)}</div>}
    </fieldset>
    <fieldset><legend><b>2</b> Pour qui ?</legend>
      <label><input type="radio" checked={lecture === 'enseigne'} onChange={() => setLecture('enseigne')} />{nomEnseigne(ancre)} <small>direction réseau</small></label>
      <label><input type="radio" checked={lecture === 'neutre'} onChange={() => setLecture('neutre')} />Lecture neutre, toutes les enseignes à égalité <small>bureau d’études</small></label>
    </fieldset>
    <fieldset disabled={lecture === 'neutre'}><legend><b>3</b> Face à qui ?</legend>
      <label><input type="radio" checked={face === 'premier'} onChange={() => setFace('premier')} />Le premier concurrent de chaque axe <small>rang et écart, enseigne par enseigne</small></label>
      <label><input type="radio" checked={face === 'groupe'} onChange={() => setFace('groupe')} />Tout le groupe <small>pression totale, lue en part de l’axe</small></label>
      <label><input type="radio" checked={face === 'enseigne'} onChange={() => setFace('enseigne')} />Une enseigne
        <select value={uneEffective} onChange={e => { setUne(e.target.value); setFace('enseigne') }} aria-label="Enseigne comparée">{rivaux.map(r => <option key={r} value={r}>{nomEnseigne(r)}</option>)}</select></label>
      <label><input type="radio" checked={face === 'selection'} onChange={() => setFace('selection')} />Une sélection <small>2 ou 3 enseignes, une à une puis leur total</small></label>
      {face === 'selection' && <div className={styles.rapportChoix}>{rivaux.map(r => <label key={r}><input type="checkbox" checked={selection.includes(r)} disabled={!selection.includes(r) && selection.length >= MAX_SELECTION} onChange={e => setSelection(c => e.target.checked ? [...c, r] : c.filter(x => x !== r))} />{nomEnseigne(r)}</label>)}</div>}
      {selectionInvalide && <p className={styles.rapportAlerte}>Choisissez 2 à {MAX_SELECTION} enseignes.</p>}
    </fieldset>
    <fieldset><legend><b>4</b> Quel détail ?</legend>
      <label><input type="radio" checked={niveau === 'synthese'} onChange={() => setNiveau('synthese')} />Synthèse <small>chiffres clés, constats, tableau des axes · 2 à 3 pages</small></label>
      <label><input type="radio" checked={niveau === 'detaille'} onChange={() => setNiveau('detaille')} />Détaillé <small>+ une fiche par axe : carte, gouvernorats, stations</small></label>
      {trop && <p className={styles.rapportAlerte}>Au-delà de {MAX_FICHES_DETAILLEES} axes, seuls les {MAX_FICHES_DETAILLEES} premiers reçoivent une fiche ; les autres restent dans le tableau de synthèse.</p>}
    </fieldset>
    <div className={styles.rapportPied}><span>{resume}</span><Button onClick={generer} disabled={enCours || !codes.length || selectionInvalide}><FileText aria-hidden />{enCours ? 'Composition…' : 'Générer le PDF'}</Button></div>
  </DialogContent></Dialog>
}
