'use client'

/** Classe d'une station : d'où vient le calcul, et la décision de l'enseigne quand elle préfère l'imposer. */
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { CLASSES, CRITERE_CODES, CRITERES, lireMesure, type Calcul, type Classe, type Grille, type Imposition, type Mesures } from '@/lib/station-classification'
import { canManageStation } from '@/lib/station-permissions'
import type { StationDTO } from '@/lib/types'
import { useAppStore } from '@/store/app-store'
import { formatDateFr } from './station-utils'

type Donnees = { grille: Grille; mesures: Mesures; calcul: Calcul; imposition: Imposition | null; version: number }
const nombre = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })

export function StationClasse({ station: s, onClose, onSaved }: { station: StationDTO | null; onClose: () => void; onSaved: () => void }) {
  const session = useAppStore(st => st.session), peutDecider = session?.role !== 'SUPER_ADMIN' && canManageStation(session, s?.brandSlug ?? null)
  const [d, setD] = useState<Donnees | null>(null), [classe, setClasse] = useState<Classe | ''>(''), [motif, setMotif] = useState(''), [erreur, setErreur] = useState(''), [occupe, setOccupe] = useState(false)
  const url = s ? `/api/stations/${encodeURIComponent(s.id)}/classe` : null

  useEffect(() => {
    if (!url) return
    const c = new AbortController()
    fetch(url, { signal: c.signal, cache: 'no-store' }).then(async r => {
      const j = await r.json() as Donnees & { error?: string }
      if (!r.ok) throw Error(j.error ?? 'Classe indisponible.')
      setD(j); setClasse(j.imposition?.classe ?? ''); setMotif(j.imposition?.motif ?? ''); setErreur('')
    }).catch((e: Error) => { if (!c.signal.aborted) setErreur(e.message) })
    return () => c.abort()
  }, [url])

  async function decider(imposition: { classe: Classe; motif: string } | null) {
    if (!d || !url) return
    setOccupe(true); setErreur('')
    try {
      const r = await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ imposition, version: d.version }) })
      const j = await r.json().catch(() => ({})) as { error?: string }
      if (!r.ok) throw Error(j.error ?? 'Enregistrement impossible.')
      toast.success(imposition ? `Classe ${imposition.classe} · ${d.grille.noms[imposition.classe]} imposée` : 'La classe suit de nouveau le calcul'); onSaved(); onClose()
    } catch (e) { setErreur(e instanceof Error ? e.message : 'Enregistrement impossible.') } finally { setOccupe(false) }
  }

  const c = d?.calcul, nom = (k: Classe) => `${k} · ${d?.grille.noms[k] ?? ''}`
  return <Dialog open={!!s} onOpenChange={o => { if (!o && !occupe) onClose() }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
    <DialogHeader><DialogTitle>Classe de {s?.name}</DialogTitle><DialogDescription>Elle est propre à votre enseigne et reste invisible des autres.</DialogDescription></DialogHeader>
    {erreur && <p role="alert" className="text-sm text-red-700">{erreur}</p>}
    {!d || !c ? !erreur && <p role="status">Chargement…</p> : <>
      <p className="text-sm"><b>Classe calculée : {c.classe ? nom(c.classe) : 'aucune'}</b>{c.score !== null && ` · ${nombre(c.score)}/100`}{c.classe && c.provisoire && ' · provisoire'}</p>
      <table className="bb-classe-detail"><thead><tr><th>Critère</th><th>Mesure</th><th>Note</th><th>Poids</th></tr></thead>
        <tbody>{CRITERE_CODES.map(k => <tr key={k} data-absent={c.notes[k] === null}><td title={CRITERES[k].aide}>{CRITERES[k].libelle}</td><td>{lireMesure(k, d.mesures)}</td><td>{c.notes[k] === null ? '—' : nombre(c.notes[k])}</td><td>{d.grille.poids[k]} %</td></tr>)}</tbody></table>
      <p className="text-xs text-muted-foreground">{c.classe ? 'Un critère sans mesure sort du calcul ; son poids se répartit sur les autres.' : 'Moins de la moitié des poids est mesurable : le calcul ne donne pas de classe.'}{c.classe && c.provisoire && !d.mesures.situationConfirmee && ' La classe reste provisoire tant que la situation n’est pas confirmée.'}</p>
      {d.imposition && <p className="rounded-md border p-2 text-sm"><b>Classe imposée : {nom(d.imposition.classe)}</b><br />{d.imposition.motif}<br /><small className="text-muted-foreground">{d.imposition.par} · {formatDateFr(d.imposition.le)}</small></p>}
      {peutDecider && <fieldset disabled={occupe} className="grid gap-3 border-t pt-3">
        <legend className="sr-only">Imposer une classe</legend>
        <label className="grid gap-1 text-sm">Imposer une classe<select className="h-9 rounded-md border bg-background px-2" value={classe} onChange={e => setClasse(e.target.value as Classe | '')}><option value="">Choisir…</option>{CLASSES.map(k => <option key={k} value={k}>{nom(k)}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Motif<textarea className="min-h-20 rounded-md border bg-background p-2" maxLength={300} value={motif} onChange={e => setMotif(e.target.value)} placeholder="Exemple : seule station avant la frontière, clientèle de transporteurs" /></label>
      </fieldset>}
      <DialogFooter>
        {peutDecider && d.imposition && <Button variant="outline" disabled={occupe} onClick={() => void decider(null)}>Revenir au calcul</Button>}
        {peutDecider ? <Button disabled={occupe || !classe || motif.trim().length < 5} onClick={() => { if (classe) void decider({ classe, motif: motif.trim() }) }}>Imposer cette classe</Button> : <Button variant="outline" onClick={onClose}>Fermer</Button>}
      </DialogFooter>
    </>}
  </DialogContent></Dialog>
}
