'use client'
/**
 * Établir l'état d'une station — fenêtre du journal d'état.
 * Quatre choix (ouverte, fermée, rénovation, changement d'enseigne), une date,
 * une source, une note. Chaque validation ajoute un événement daté au journal ;
 * rien n'est écrasé. Super-administrateur : référentiel commun. Tenant : son
 * espace uniquement.
 */
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Ban, CircleCheck, Construction, Repeat, History } from 'lucide-react'
import type { StationDTO } from '@/lib/types'
import { STATUS_LABELS } from '@/lib/types'
import { NETWORK_BRANDS } from '@/lib/station-statistics'
import { casseNomStation } from '@/lib/libelles-station'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

type Etat = 'ACTIVE' | 'CLOSED' | 'RENOVATION' | 'BRAND_CHANGE'
const CHOIX: { id: Etat; libelle: string; aide: string; icone: typeof CircleCheck }[] = [
  { id: 'ACTIVE', libelle: 'Ouverte', aide: 'La station vend du carburant.', icone: CircleCheck },
  { id: 'CLOSED', libelle: 'Fermée', aide: 'Plus d’activité constatée.', icone: Ban },
  { id: 'RENOVATION', libelle: 'En rénovation', aide: 'Fermée temporairement pour travaux.', icone: Construction },
  { id: 'BRAND_CHANGE', libelle: 'Changement d’enseigne', aide: 'Reprise par une autre enseigne.', icone: Repeat },
]
const SOURCES = { TERRAIN: 'Constat terrain', APPEL: 'Appel ou contact', MISSION: 'Mission terrain', DOCUMENT: 'Document', AUTRE: 'Autre' } as const
type Evenement = { id: string; portee: 'SOCLE' | 'TENANT'; previousStatus: string; status: string; previousBrand: string | null; newBrand: string | null; occurredOn: string; source: string; note: string; actorName: string }

const aujourdhui = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' })
const dateFr = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })

export function StationEtatDialog({ station, socle, onClose, onSaved }: { station: StationDTO | null; socle: boolean; onClose: () => void; onSaved: (station: StationDTO) => void }) {
  const [etat, setEtat] = useState<Etat | null>(null), [date, setDate] = useState(aujourdhui()), [source, setSource] = useState<keyof typeof SOURCES>('TERRAIN')
  const [note, setNote] = useState(''), [enseigne, setEnseigne] = useState(''), [envoi, setEnvoi] = useState(false)
  const [journal, setJournal] = useState<Evenement[] | null>(null), [erreurJournal, setErreurJournal] = useState('')

  useEffect(() => {
    if (!station) return
    setEtat(null); setDate(aujourdhui()); setSource('TERRAIN'); setNote(''); setEnseigne(''); setJournal(null); setErreurJournal('')
    const c = new AbortController()
    fetch(`/api/stations/${encodeURIComponent(station.id)}/evenements`, { signal: c.signal, cache: 'no-store' })
      .then(async r => { const j = await r.json(); if (!r.ok) throw Error(j.error ?? 'Journal indisponible.'); setJournal(j.evenements) })
      .catch(e => { if (e.name !== 'AbortError') setErreurJournal(e instanceof Error ? e.message : 'Journal indisponible.') })
    return () => c.abort()
  }, [station])

  if (!station) return null
  const valide = etat && date && date <= aujourdhui() && (etat !== 'BRAND_CHANGE' || enseigne)
  async function enregistrer() {
    if (!station || !valide || envoi) return
    setEnvoi(true)
    try {
      const r = await fetch(`/api/stations/${encodeURIComponent(station.id)}/evenements`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: etat, occurredOn: date, source, note, ...(etat === 'BRAND_CHANGE' ? { newBrandSlug: enseigne } : {}) }) })
      const j = await r.json()
      if (!r.ok) throw Error(j.error ?? 'Enregistrement impossible.')
      toast.success(`État enregistré au journal${socle ? ' du référentiel commun' : ' de votre espace'}.`)
      onSaved(j.station); onClose()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Enregistrement impossible.') } finally { setEnvoi(false) }
  }

  return <Dialog open onOpenChange={v => { if (!v) onClose() }}>
    <DialogContent className="bb-etat-dialog">
      <DialogHeader>
        <DialogTitle>Établir l’état · {casseNomStation(station.name)}</DialogTitle>
        <DialogDescription>{station.brandName} · {station.code} · état actuel : {station.status === 'UNKNOWN' ? 'à établir' : (STATUS_LABELS[station.status] ?? station.status).toLowerCase()}. {socle ? 'Référentiel commun : visible par toutes les enseignes.' : 'Votre espace uniquement : le référentiel commun n’est pas modifié.'}</DialogDescription>
      </DialogHeader>
      <div className="bb-etat-choix" role="radiogroup" aria-label="Nouvel état">
        {CHOIX.map(c => <button key={c.id} type="button" role="radio" aria-checked={etat === c.id} data-etat={c.id} onClick={() => setEtat(c.id)}><c.icone aria-hidden /><strong>{c.libelle}</strong><small>{c.aide}</small></button>)}
      </div>
      {etat === 'BRAND_CHANGE' && <label className="bb-etat-champ">Enseigne qui reprend la station<select value={enseigne} onChange={e => setEnseigne(e.target.value)}><option value="">Choisir…</option>{Object.entries(NETWORK_BRANDS).filter(([slug]) => slug !== station.brandSlug).map(([slug, nom]) => <option key={slug} value={slug}>{nom}</option>)}</select></label>}
      <div className="bb-etat-ligne">
        <label className="bb-etat-champ">Date du constat<input type="date" value={date} max={aujourdhui()} onChange={e => setDate(e.target.value)} /></label>
        <label className="bb-etat-champ">Source<select value={source} onChange={e => setSource(e.target.value as keyof typeof SOURCES)}>{Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      </div>
      <label className="bb-etat-champ">Note (facultative)<textarea rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="Ce qui a été constaté, par qui, comment…" /></label>
      <section className="bb-etat-journal" aria-label="Journal de la station">
        <h4><History aria-hidden />Journal de la station</h4>
        {erreurJournal ? <p>{erreurJournal}</p> : !journal ? <p>Chargement…</p> : !journal.length ? <p>Aucun événement enregistré : ce sera le premier.</p> :
          <ol>{journal.slice(0, 6).map(e => <li key={e.id}><span>{dateFr(e.occurredOn)}</span><strong>{e.status === 'BRAND_CHANGE' ? `Reprise par ${e.newBrand ?? 'une autre enseigne'}` : STATUS_LABELS[e.status] ?? e.status}</strong><small>{SOURCES[e.source as keyof typeof SOURCES] ?? e.source} · {e.actorName} · {e.portee === 'SOCLE' ? 'référentiel commun' : 'votre espace'}{e.note ? ` · ${e.note}` : ''}</small></li>)}</ol>}
      </section>
      <div className="bb-etat-actions"><Button variant="ghost" onClick={onClose}>Annuler</Button><Button disabled={!valide || envoi} onClick={() => void enregistrer()}>{envoi ? 'Enregistrement…' : 'Enregistrer au journal'}</Button></div>
    </DialogContent>
  </Dialog>
}
