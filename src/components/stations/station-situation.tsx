'use client'
import { useState } from 'react'
import { Flag } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { REPERES, SITUATIONS, situationConfirmee, type Situation } from '@/lib/situation'
import { canManageStation } from '@/lib/station-permissions'
import type { StationDTO } from '@/lib/types'
import { useAppStore } from '@/store/app-store'

/** Situation d'une station, avec le signalement d'une erreur à la plateforme. Le référentiel commun n'est jamais modifié d'ici. */
export function StationSituation({ station: s }: { station: StationDTO }) {
  const session = useAppStore(st => st.session), peutSignaler = session?.role !== 'SUPER_ADMIN' && canManageStation(session, session?.brandSlug ?? null) && !s.id.startsWith('private-')
  const [ouvert, setOuvert] = useState(false), [choix, setChoix] = useState<Situation | ''>(''), [note, setNote] = useState(''), [occupe, setOccupe] = useState(false)
  async function envoyer() {
    if (!choix) return
    setOccupe(true)
    try {
      const r = await fetch(`/api/stations/${encodeURIComponent(s.id)}/situation`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ situation: choix, note: note.trim() }) })
      const j = await r.json().catch(() => ({})) as { error?: string }
      if (!r.ok) throw Error(j.error ?? 'Signalement impossible.')
      toast.success('Signalement envoyé à BLACK BARIL'); setOuvert(false); setChoix(''); setNote('')
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Signalement impossible.') } finally { setOccupe(false) }
  }
  return <span className="inline-flex flex-wrap items-center gap-2">
    <span className="bb-situation" data-confirmee={situationConfirmee(s)} title={s.situation ? SITUATIONS[s.situation].aide : 'Position à relever avant de l’établir'}>{s.situation ? [SITUATIONS[s.situation].libelle, ...(s.reperes ?? []).map(k => REPERES[k])].join(' · ') : 'Situation à établir'}</span>
    {s.situation && !situationConfirmee(s) && <small className="text-muted-foreground">à confirmer</small>}
    {peutSignaler && <button type="button" className="inline-flex items-center gap-1 text-xs underline" onClick={() => setOuvert(true)}><Flag className="h-3 w-3" aria-hidden />Signaler une erreur</button>}
    <Dialog open={ouvert} onOpenChange={o => { if (!occupe) setOuvert(o) }}><DialogContent className="sm:max-w-md">
      <DialogHeader><DialogTitle>Situation de {s.name}</DialogTitle><DialogDescription>Elle est commune à toutes les enseignes. BLACK BARIL vérifie votre signalement avant de la changer.</DialogDescription></DialogHeader>
      <label className="grid gap-1 text-sm">Situation constatée<select className="h-9 rounded-md border bg-background px-2" value={choix} onChange={e => setChoix(e.target.value as Situation | '')}><option value="">Choisir…</option>{Object.entries(SITUATIONS).filter(([k]) => k !== s.situation).map(([k, v]) => <option key={k} value={k}>{v.libelle} · {v.aide}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Précision (facultatif)<textarea className="min-h-20 rounded-md border bg-background p-2" maxLength={300} value={note} onChange={e => setNote(e.target.value)} placeholder="Exemple : la station est après le rond-point, à la sortie de la ville" /></label>
      <DialogFooter><Button variant="outline" disabled={occupe} onClick={() => setOuvert(false)}>Annuler</Button><Button disabled={!choix || occupe} onClick={() => void envoyer()}>Envoyer</Button></DialogFooter>
    </DialogContent></Dialog>
  </span>
}
