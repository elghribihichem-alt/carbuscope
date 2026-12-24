'use client'

/** Console : stations écartées du référentiel (litige, non visible, à revoir sur place…), avec motif et réintégration. */
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { CircleOff, ExternalLink, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { useConfirmation } from '@/components/missions/confirmation'
import { ModuleHeader } from '@/components/shell/module-page'
import { Button } from '@/components/ui/button'
import { DataViews, type DataViewColumn } from '@/components/ui/data-views'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

type Ligne = { id: string; code: string; name: string; brand: string | null; address: string; gouvernorat: string; delegation: string; lat: number; lng: number; ecarteeLe: string; ecarteeMotif: string | null }
const url = '/api/super/stations/ecartees'
const jour = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Tunis', dateStyle: 'medium' })

async function appel<T>(init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: 'no-store', ...init, ...(init?.body ? { headers: { 'Content-Type': 'application/json' } } : {}) })
  const j = await r.json().catch(() => ({})) as T & { error?: string }
  if (!r.ok) throw Error(j.error ?? 'Stations écartées indisponibles.')
  return j
}

export function SaStationsEcartees() {
  const [lignes, setLignes] = useState<Ligne[] | null>(null)
  const [erreur, setErreur] = useState('')
  const [code, setCode] = useState('')
  const [motif, setMotif] = useState('')
  const [occupe, setOccupe] = useState(false)
  const [confirmer, fenetre] = useConfirmation()
  const charger = useCallback(() => appel<{ stations: Ligne[] }>().then(j => { setLignes(j.stations); setErreur('') }, (e: Error) => setErreur(e.message)), [])
  useEffect(() => { void charger() }, [charger])

  async function changer(init: RequestInit, message: string) {
    setOccupe(true)
    try { await appel(init); toast.success(message); await charger(); return true }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Action impossible.'); return false }
    finally { setOccupe(false) }
  }
  async function ecarter(event: FormEvent) {
    event.preventDefault()
    const c = code.trim(), m = motif.trim()
    if (!(await confirmer({ titre: `Écarter la station ${c} ?`, texte: 'Elle disparaît des cartes, des listes, des statistiques et des calculs de toutes les enseignes. Sa fiche et son historique sont gardés.', action: 'Écarter', danger: true }))) return
    if (await changer({ method: 'POST', body: JSON.stringify({ code: c, motif: m }) }, 'Station écartée')) { setCode(''); setMotif('') }
  }
  async function reintegrer(l: Ligne) {
    if (!(await confirmer({ titre: `Réintégrer ${l.name} ?`, texte: 'Elle revient dans les cartes, les listes et les calculs, avec sa position actuelle.', action: 'Réintégrer' }))) return
    await changer({ method: 'DELETE', body: JSON.stringify({ code: l.code }) }, 'Station réintégrée')
  }

  const colonnes: DataViewColumn<Ligne>[] = [
    { key: 'station', header: 'Station', render: l => <div><p className="font-semibold">{l.name}</p><p className="text-xs text-muted-foreground">{l.code}</p></div> },
    { key: 'brand', header: 'Enseigne', render: l => l.brand ?? 'Sans enseigne' },
    { key: 'lieu', header: 'Localisation enregistrée', render: l => <div><p>{[l.gouvernorat, l.delegation].filter(Boolean).join(' · ')}</p><p className="max-w-56 whitespace-normal text-xs text-muted-foreground">{l.address}</p>
      <a className="inline-flex items-center gap-1 text-xs underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${l.lat},${l.lng}`}>Voir sur Google Maps<ExternalLink className="h-3 w-3" aria-hidden /></a></div> },
    { key: 'motif', header: 'Motif', render: l => <div className="min-w-48 max-w-80 whitespace-normal"><p>{l.ecarteeMotif}</p><p className="text-xs text-muted-foreground">Écartée le {jour.format(new Date(l.ecarteeLe))}</p></div> },
    { key: 'action', header: 'Action', render: l => <Button size="sm" variant="outline" disabled={occupe} onClick={() => void reintegrer(l)}><RotateCcw aria-hidden />Réintégrer</Button> },
  ]

  return <section className="space-y-4" aria-labelledby="sa-stations-ecartees">
    <ModuleHeader title="Stations écartées" id="sa-stations-ecartees" headingLevel={2} icon={CircleOff}
      description="Stations à revoir sur place : gardées en base, absentes des cartes, des listes et des calculs de toutes les enseignes." />
    <form className="flex flex-wrap items-end gap-3" onSubmit={e => void ecarter(e)}>
      <div className="grid gap-1"><Label htmlFor="ecart-code">Code de la station</Label><Input id="ecart-code" className="h-9" maxLength={60} required value={code} onChange={e => setCode(e.target.value)} placeholder="Exemple : OLA_104" /></div>
      <div className="grid min-w-64 flex-1 gap-1"><Label htmlFor="ecart-motif">Motif</Label><Input id="ecart-motif" className="h-9" minLength={5} maxLength={300} required value={motif} onChange={e => setMotif(e.target.value)} placeholder="Exemple : fermée depuis plus de 10 ans" /></div>
      <Button type="submit" size="sm" variant="outline" disabled={occupe}>Écarter</Button>
    </form>
    {erreur && <p role="alert" className="text-sm text-destructive">{erreur}</p>}
    {!lignes && !erreur && <p role="status" className="text-sm text-muted-foreground">Chargement…</p>}
    {lignes && <>
      <p role="status" className="text-sm text-muted-foreground">{lignes.length} station(s) écartée(s)</p>
      <DataViews rows={lignes} columns={colonnes} rowKey={l => l.id} viewKey="sa-stations-ecartees" emptyMessage="Aucune station écartée." />
    </>}
    {fenetre}
  </section>
}
