'use client'

/** Grille de classement de l'enseigne : poids, points par situation, seuils, noms. L'effet se voit avant d'enregistrer. */
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { calculer, CLASSES, CONCURRENTS, CRITERE_CODES, CRITERES, GRILLE_DEPART, grilleSchema, type Classe, type Grille, type Mesures } from '@/lib/station-classification'
import { SITUATION_CODES, SITUATIONS } from '@/lib/situation'
import { allows } from '@/lib/tenant/matrix-policy'
import { useAppStore } from '@/store/app-store'

type Donnees = { grille: Grille; version: number; stations: { propre: boolean; imposee: Classe | null; mesures: Mesures }[] }
type Repartition = Record<Classe | 'sans' | 'total', number>
const url = '/api/tenant/classification'

function repartir(stations: Donnees['stations'], grille: Grille): Repartition {
  const r: Repartition = { A: 0, B: 0, C: 0, D: 0, sans: 0, total: stations.length }
  for (const s of stations) r[s.imposee ?? calculer(s.mesures, grille).classe ?? 'sans']++
  return r
}

export function ClassificationSettings() {
  const session = useAppStore(s => s.session), peutRegler = !!session?.tenantId && session.role !== 'SUPER_ADMIN' && allows(session.matrix, 'settings', 'manage')
  const [d, setD] = useState<Donnees | null>(null), [g, setG] = useState<Grille>(GRILLE_DEPART), [erreur, setErreur] = useState(''), [occupe, setOccupe] = useState(false), [relance, setRelance] = useState(0)
  useEffect(() => {
    const c = new AbortController()
    fetch(url, { signal: c.signal, cache: 'no-store' }).then(async r => {
      const j = await r.json() as Donnees & { error?: string }
      if (!r.ok) throw Error(j.error ?? 'Grille indisponible.')
      setD(j); setG(j.grille); setErreur('')
    }).catch((e: Error) => { if (!c.signal.aborted) setErreur(e.message) })
    return () => c.abort()
  }, [relance])

  const lue = useMemo(() => grilleSchema.safeParse(g), [g]), total = CRITERE_CODES.reduce((t, k) => t + g.poids[k], 0), change = !!d && JSON.stringify(d.grille) !== JSON.stringify(g)
  const lignes = useMemo(() => d ? [{ nom: 'Mon enseigne', stations: d.stations.filter(s => s.propre) }, { nom: 'Concurrents', stations: d.stations.filter(s => !s.propre) }].map(l => ({ nom: l.nom, avant: repartir(l.stations, d.grille), apres: repartir(l.stations, g) })) : [], [d, g])

  async function enregistrer() {
    if (!d || !lue.success) return
    setOccupe(true); setErreur('')
    try {
      const r = await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ grille: lue.data, version: d.version }) })
      const j = await r.json().catch(() => ({})) as { error?: string }
      if (!r.ok) throw Error(j.error ?? 'Enregistrement impossible.')
      toast.success('Grille enregistrée : toutes les classes calculées suivent'); setRelance(n => n + 1)
    } catch (e) { setErreur(e instanceof Error ? e.message : 'Enregistrement impossible.') } finally { setOccupe(false) }
  }
  const champ = (libelle: string, valeur: number, change: (v: number) => void, min = 0, max = 100) => <input type="number" min={min} max={max} className="w-24 rounded-md border bg-background px-2 py-1 text-right" aria-label={libelle} value={Number.isFinite(valeur) ? valeur : ''} onChange={e => change(e.target.value === '' ? NaN : Number(e.target.value))} />

  if (!d) return erreur ? <p role="alert" className="text-sm text-red-700">{erreur}</p> : <p role="status">Chargement…</p>
  return <section className="bb-module-data-panel bb-grille max-w-4xl space-y-5 rounded-lg border p-4">
    <header><h2 className="font-semibold">Classement des stations</h2><p className="text-sm text-muted-foreground">Cette grille est propre à votre enseigne et s’applique à toutes les stations que vous voyez, concurrentes comprises. Une classe imposée sur une fiche passe avant le calcul.</p></header>
    {erreur && <p role="alert" className="text-sm text-red-700">{erreur}</p>}
    <fieldset disabled={!peutRegler || occupe} className="grid gap-5 md:grid-cols-2">
      <div><h3>Poids des critères</h3>{CRITERE_CODES.map(k => <label key={k}><span>{CRITERES[k].libelle}<small>{CRITERES[k].aide}</small></span>{champ(`Poids : ${CRITERES[k].libelle}`, g.poids[k], v => setG({ ...g, poids: { ...g.poids, [k]: v } }))}</label>)}<p className="text-xs" data-faux={total !== 100}>Total : {Number.isFinite(total) ? total : '—'} · il doit faire 100</p></div>
      <div><h3>Points par situation</h3>{[...SITUATION_CODES].sort((a, b) => d.grille.points[b] - d.grille.points[a]).map(k => <label key={k}><span>{SITUATIONS[k].libelle}<small>{SITUATIONS[k].aide}</small></span>{champ(`Points : ${SITUATIONS[k].libelle}`, g.points[k], v => setG({ ...g, points: { ...g.points, [k]: v } }))}</label>)}</div>
      <div><h3>Points selon la concurrence</h3><p className="text-xs text-muted-foreground">Concurrents à moins de 2 km. À vous de dire si un voisin fait perdre de la valeur, ou s’il prouve que l’axe travaille.</p>{CONCURRENTS.map((nom, i) => <label key={nom}><span>{nom}</span>{champ(`Points : ${nom} concurrent`, g.concurrents[i], v => setG({ ...g, concurrents: g.concurrents.map((x, j) => j === i ? v : x) }))}</label>)}</div>
      <div><h3>Population</h3><label><span>Habitants pour 100 points<small>Population de la délégation ; en dessous, la note baisse en proportion</small></span>{champ('Habitants pour 100 points', g.populationPleine, v => setG({ ...g, populationPleine: v }), 1000, 1000000)}</label></div>
      <div className="md:col-span-2"><h3>Classes</h3><div className="bb-grille-classes">{CLASSES.map(k => <div key={k}><b>{k}</b><input className="w-full rounded-md border bg-background px-2 py-1" aria-label={`Nom de la classe ${k}`} maxLength={20} value={g.noms[k]} onChange={e => setG({ ...g, noms: { ...g.noms, [k]: e.target.value } })} />{k === 'D' ? <span>en dessous de {Number.isFinite(g.seuils.C) ? g.seuils.C : '—'}</span> : <span>à partir de {champ(`Seuil de la classe ${k}`, g.seuils[k], v => setG({ ...g, seuils: { ...g.seuils, [k]: v } }), 1)}</span>}</div>)}</div></div>
    </fieldset>
    <div><h3 className="font-semibold">Effet sur les stations</h3><div className="overflow-x-auto"><table className="bb-classe-detail"><thead><tr><th>Réseau</th>{CLASSES.map(k => <th key={k}>{k} · {g.noms[k]}</th>)}<th>Non classées</th><th>Total</th></tr></thead>
      <tbody>{lignes.map(l => <tr key={l.nom}><td>{l.nom}</td>{([...CLASSES, 'sans'] as const).map(k => <td key={k}>{lue.success ? l.apres[k] : '—'}{change && lue.success && l.apres[k] !== l.avant[k] && <small> ({l.apres[k] > l.avant[k] ? '+' : '−'}{Math.abs(l.apres[k] - l.avant[k])})</small>}</td>)}<td>{l.apres.total}</td></tr>)}</tbody></table></div>
      <p className="text-xs text-muted-foreground">Non classées : moins de la moitié des poids est mesurable, le plus souvent parce que la position est à relever.</p></div>
    {change && !lue.success && <p role="alert" className="text-sm text-red-700">{lue.error.issues.find(i => i.code === 'custom')?.message ?? 'Valeur manquante ou hors limites.'}</p>}
    {peutRegler && <div className="flex flex-wrap gap-2"><Button disabled={occupe || !change || !lue.success} onClick={() => void enregistrer()}>Enregistrer la grille</Button><Button variant="outline" disabled={occupe || !change} onClick={() => setG(d.grille)}>Annuler les changements</Button><Button variant="outline" disabled={occupe || JSON.stringify(g) === JSON.stringify(GRILLE_DEPART)} onClick={() => setG(GRILLE_DEPART)}>Grille de départ</Button></div>}
  </section>
}
