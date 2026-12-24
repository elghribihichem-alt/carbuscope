'use client'

/** Console : situation des stations. Le calcul propose, la plateforme confirme ou corrige, seule ou par lot. */
import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Flag, Signpost } from 'lucide-react'
import { toast } from 'sonner'
import { useConfirmation } from '@/components/missions/confirmation'
import { ModuleHeader } from '@/components/shell/module-page'
import { Button } from '@/components/ui/button'
import { DataViews, type DataViewColumn } from '@/components/ui/data-views'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { REPERES, REPERE_CODES, SITUATIONS, type Repere, type Situation } from '@/lib/situation'
import type { PageSituations } from '@/lib/tenant/situations'
import { useAppStore } from '@/store/app-store'

type Ligne = PageSituations['stations'][number]
type Brouillon = { situation: Situation | ''; reperes: Repere[] }
const url = '/api/super/stations/situations'
const vues = { 'a-confirmer': 'À confirmer', signalees: 'Signalées', confirmees: 'Confirmées', 'a-etablir': 'Position à relever' } as const
const confiances = { FORTE: 'Forte', MOYENNE: 'Moyenne', FAIBLE: 'Faible' } as const
const champ = 'h-9 min-w-0 rounded-md border bg-background px-2 text-sm'
const libelle = (code: string) => SITUATIONS[code as Situation]?.libelle ?? code

async function appel<T>(adresse: string, init?: RequestInit): Promise<T> {
  const r = await fetch(adresse, { cache: 'no-store', ...init, ...(init?.body ? { headers: { 'Content-Type': 'application/json' } } : {}) })
  const j = await r.json().catch(() => ({})) as T & { error?: string }
  if (!r.ok) throw Error(j.error ?? 'Situations indisponibles.')
  return j
}

export function SaStationsSituations() {
  const peutEcrire = useAppStore(s => s.session?.platformCanWrite === true)
  const [vue, setVue] = useState<keyof typeof vues>('a-confirmer'), [confiance, setConfiance] = useState(''), [situation, setSituation] = useState(''), [marque, setMarque] = useState('')
  const [saisie, setSaisie] = useState(''), [q, setQ] = useState(''), [page, setPage] = useState(1), [relance, setRelance] = useState(0)
  const [donnees, setDonnees] = useState<PageSituations | null>(null), [erreur, setErreur] = useState(''), [occupe, setOccupe] = useState(false)
  const [brouillons, setBrouillons] = useState<Record<string, Brouillon>>({}), [choisies, setChoisies] = useState<Set<string>>(new Set())
  const [confirmer, fenetre] = useConfirmation()
  const filtrer = (f: () => void) => { f(); setPage(1) }

  useEffect(() => {
    const c = new AbortController(), p = new URLSearchParams({ vue, page: String(page) })
    if (confiance && vue === 'a-confirmer') p.set('confiance', confiance)
    if (situation) p.set('situation', situation)
    if (marque) p.set('marque', marque)
    if (q) p.set('q', q)
    appel<PageSituations>(`${url}?${p}`, { signal: c.signal }).then(j => { if (c.signal.aborted) return; setDonnees(j); setErreur(''); setBrouillons({}); setChoisies(new Set()) }, (e: Error) => { if (!c.signal.aborted) setErreur(e.message) })
    return () => c.abort()
  }, [vue, confiance, situation, marque, q, page, relance])

  const lire = useCallback((l: Ligne): Brouillon => brouillons[l.code] ?? { situation: l.situation ?? '', reperes: l.reperes }, [brouillons])
  const modifier = (l: Ligne, b: Partial<Brouillon>) => setBrouillons(prev => ({ ...prev, [l.code]: { ...lire(l), ...b } }))
  const basculer = (code: string) => setChoisies(prev => { const s = new Set(prev); if (!s.delete(code)) s.add(code); return s })

  async function enregistrer(lignes: Ligne[]) {
    const decisions = lignes.flatMap(l => { const b = lire(l); return b.situation ? [{ code: l.code, situation: b.situation, reperes: b.reperes }] : [] })
    if (!decisions.length) return
    if (decisions.length > 1 && !(await confirmer({ titre: `Confirmer ${decisions.length} stations ?`, texte: 'La situation affichée sur chaque ligne devient celle du référentiel, pour toutes les enseignes. Vous pourrez la corriger ensuite.', action: 'Confirmer' }))) return
    setOccupe(true)
    try {
      const r = await appel<{ confirmees: number; corrigees: number }>(url, { method: 'PATCH', body: JSON.stringify({ decisions }) })
      toast.success(`${r.confirmees} situation(s) confirmée(s)${r.corrigees ? `, dont ${r.corrigees} corrigée(s)` : ''}`); setRelance(n => n + 1)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Enregistrement impossible.') } finally { setOccupe(false) }
  }

  const lignes = donnees?.stations ?? [], confirmables = lignes.filter(l => lire(l).situation)
  const toutes = confirmables.length > 0 && confirmables.every(l => choisies.has(l.code))
  const colonnes: DataViewColumn<Ligne>[] = [
    { key: 'choix', header: <input type="checkbox" aria-label="Sélectionner toute la page" checked={toutes} disabled={!peutEcrire || !confirmables.length} onChange={() => setChoisies(toutes ? new Set() : new Set(confirmables.map(l => l.code)))} />, cardLabel: 'Sélection',
      render: l => <input type="checkbox" aria-label={`Sélectionner ${l.name}`} checked={choisies.has(l.code)} disabled={!peutEcrire || !lire(l).situation} onChange={() => basculer(l.code)} /> },
    { key: 'station', header: 'Station', render: l => <div><p className="font-semibold">{l.name}</p><p className="text-xs text-muted-foreground">{l.code} · {l.brand ?? 'Sans enseigne'}</p></div> },
    { key: 'lieu', header: 'Lieu', render: l => <div className="max-w-64 whitespace-normal"><p>{[l.gouvernorat, l.delegation].filter(Boolean).join(' · ')}</p><p className="text-xs text-muted-foreground">{l.address}</p>
      <a className="inline-flex items-center gap-1 text-xs underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${l.lat},${l.lng}`}>Voir sur Google Maps<ExternalLink className="h-3 w-3" aria-hidden /></a></div> },
    { key: 'raison', header: 'Pourquoi', render: l => <div className="max-w-72 whitespace-normal text-xs">
      {l.situationEtat === 'CONFIRMEE' ? <p>Confirmée</p> : l.situation ? <p><b>Confiance {(confiances[l.situationConfiance as keyof typeof confiances] ?? '—').toLowerCase()}</b> · {l.situationRaison}</p> : <p>Position approximative : relevez-la d’abord, ou choisissez si vous connaissez les lieux.</p>}
      {l.signalements.map((s, i) => <p key={i} className="mt-1 flex gap-1 rounded border p-1.5"><Flag className="mt-0.5 h-3 w-3 shrink-0" aria-hidden /><span><b>{s.enseigne}</b> constate « {libelle(s.situation)} »{s.note && ` : ${s.note}`}</span></p>)}</div> },
    { key: 'situation', header: 'Situation et repères', render: l => { const b = lire(l); return <div className="grid min-w-48 gap-1">
      <select aria-label={`Situation de ${l.name}`} className={champ} disabled={!peutEcrire} value={b.situation} onChange={e => modifier(l, { situation: e.target.value as Situation | '' })}><option value="">Choisir…</option>{Object.entries(SITUATIONS).map(([k, v]) => <option key={k} value={k}>{v.libelle}</option>)}</select>
      <details className="text-xs"><summary className="cursor-pointer">{b.reperes.length ? b.reperes.map(r => REPERES[r]).join(' · ') : 'Ajouter un repère'}</summary><div className="mt-1 grid gap-1">{REPERE_CODES.map(r => <label key={r} className="flex items-center gap-1.5"><input type="checkbox" disabled={!peutEcrire} checked={b.reperes.includes(r)} onChange={() => modifier(l, { reperes: b.reperes.includes(r) ? b.reperes.filter(x => x !== r) : [...b.reperes, r] })} />{REPERES[r]}</label>)}</div></details></div> } },
    { key: 'action', header: 'Action', render: l => <Button size="sm" variant="outline" disabled={!peutEcrire || occupe || !lire(l).situation} onClick={() => void enregistrer([l])}>{l.situationEtat === 'CONFIRMEE' ? 'Enregistrer' : 'Confirmer'}</Button> },
  ]

  return <section className="space-y-4" aria-labelledby="sa-stations-situations">
    <ModuleHeader title="Situation des stations" id="sa-stations-situations" headingLevel={2} icon={Signpost}
      description="Où chaque station est placée, pour toutes les enseignes. Le calcul propose, vous confirmez ou corrigez." />
    {!peutEcrire && <p role="status" className="rounded-md border p-3 text-sm">Lecture seule : activez la double authentification de votre compte, puis reconnectez-vous pour confirmer.</p>}
    <div role="group" aria-label="Vue" className="flex flex-wrap gap-1">{(Object.keys(vues) as (keyof typeof vues)[]).map(v => <Button key={v} size="sm" variant={v === vue ? 'default' : 'outline'} aria-pressed={v === vue} onClick={() => filtrer(() => setVue(v))}>{vues[v]} ({donnees?.comptes[v] ?? '…'})</Button>)}</div>
    <div className="flex flex-wrap items-end gap-3">
      {vue === 'a-confirmer' && <div className="grid gap-1"><Label htmlFor="situ-confiance">Confiance</Label><select id="situ-confiance" className={champ} value={confiance} onChange={e => filtrer(() => setConfiance(e.target.value))}><option value="">Toutes</option>{Object.entries(confiances).map(([k, v]) => <option key={k} value={k}>{v} ({donnees?.confiances[k] ?? 0})</option>)}</select></div>}
      {vue !== 'a-etablir' && <div className="grid gap-1"><Label htmlFor="situ-situation">Situation</Label><select id="situ-situation" className={champ} value={situation} onChange={e => filtrer(() => setSituation(e.target.value))}><option value="">Toutes</option>{Object.entries(SITUATIONS).map(([k, v]) => <option key={k} value={k}>{v.libelle}</option>)}</select></div>}
      <div className="grid gap-1"><Label htmlFor="situ-marque">Enseigne</Label><select id="situ-marque" className={champ} value={marque} onChange={e => filtrer(() => setMarque(e.target.value))}><option value="">Toutes</option>{donnees?.marques.map(m => <option key={m.slug} value={m.slug}>{m.name}</option>)}</select></div>
      <form className="flex items-end gap-1" onSubmit={e => { e.preventDefault(); filtrer(() => setQ(saisie.trim())) }}><div className="grid gap-1"><Label htmlFor="situ-q">Rechercher</Label><Input id="situ-q" className="h-9" maxLength={120} value={saisie} onChange={e => setSaisie(e.target.value)} placeholder="Nom, code ou adresse" /></div><Button type="submit" size="sm" variant="outline" className="h-9">Chercher</Button></form>
    </div>
    {erreur && <p role="alert" className="text-sm text-destructive">{erreur}</p>}
    {!donnees && !erreur && <p role="status" className="text-sm text-muted-foreground">Chargement…</p>}
    {donnees && <>
      <div className="flex flex-wrap items-center justify-between gap-2"><p role="status" className="text-sm text-muted-foreground">{donnees.total.toLocaleString('fr-FR')} station(s)</p>
        <Button size="sm" disabled={!peutEcrire || occupe || !choisies.size} onClick={() => void enregistrer(lignes.filter(l => choisies.has(l.code)))}>Confirmer la sélection ({choisies.size})</Button></div>
      <DataViews rows={lignes} columns={colonnes} rowKey={l => l.id} viewKey="sa-stations-situations" emptyMessage="Aucune station dans cette vue." />
      {donnees.pages > 1 && <div className="flex flex-wrap items-center justify-end gap-2" aria-label="Pagination"><Button variant="outline" size="sm" disabled={donnees.page <= 1} onClick={() => setPage(donnees.page - 1)}>Précédente</Button><span className="text-sm text-muted-foreground">Page {donnees.page} sur {donnees.pages}</span><Button variant="outline" size="sm" disabled={donnees.page >= donnees.pages} onClick={() => setPage(donnees.page + 1)}>Suivante</Button></div>}
    </>}
    {fenetre}
  </section>
}
