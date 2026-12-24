'use client'

import { Route, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ROAD_RELATIONS } from '@/lib/station-roads'
import { stationsOnRoad, type RoadMapIndex } from '@/lib/road-map'
import type { ShadowStation } from '@/lib/shadow-v2/contracts'
import { brandMapColor } from '@/components/shell/brand-logo'

export function ShadowRoadPanel({ references, index, error, selected, visible, stations, ownBrand, onSelect, onVisible, onStation, onRetry }: {
  references: string[]; index: RoadMapIndex | null; error?: string; selected: string | null; visible: boolean
  stations: ShadowStation[]; ownBrand?: string; onSelect: (code: string | null) => void; onVisible: (value: boolean) => void
  onStation: (id: string) => void; onRetry: () => void
}) {
  const matches = selected ? stationsOnRoad(stations, selected) : []
  const own = matches.filter(station => station.brandSlug === ownBrand).length
  const entry = selected ? index?.references[selected] : undefined
  return <details open className="border-b px-4 py-3">
    <summary className="cursor-pointer text-sm font-medium"><Route className="mr-2 inline h-4 w-4" />Axes routiers</summary>
    <div className="space-y-3 pt-3">
      <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={visible} onChange={event => onVisible(event.target.checked)} />Valoriser les grands axes
      </label>
      <label className="grid gap-1.5 text-xs">Explorer un axe
        <select aria-label="Explorer un axe routier" className="h-8 w-full rounded-md border bg-background px-2 text-xs"
          value={selected ?? ''} onChange={event => onSelect(event.target.value || null)}>
          <option value="">Tous les axes</option>
          {references.map(code => <option key={code} value={code}>{code}{index && !index.references[code] ? ' · tracé à documenter' : ''}</option>)}
        </select>
      </label>
      <p className="text-[11px] leading-relaxed text-muted-foreground">Sélectionnez un axe dans la liste ou cliquez sur son tracé.</p>
      {error ? <div role="alert" className="space-y-2 text-xs text-destructive"><p>{error}</p><Button variant="outline" size="sm" onClick={onRetry}>Recharger les tracés</Button></div>
        : !index ? <p role="status" className="text-xs text-muted-foreground">Chargement des références cartographiques…</p>
          : <p className="text-[11px] text-muted-foreground">Fond routier OpenStreetMap · {new Date(index.sourceDate).toLocaleDateString('fr-FR')}</p>}
      {selected && <article aria-label={`Stations rattachées à ${selected}`} className="space-y-3 rounded-lg border bg-background p-3">
        <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">{selected}</h3>
          <button type="button" className="rounded p-1 hover:bg-muted" aria-label="Effacer la sélection de l’axe" onClick={() => onSelect(null)}><X className="h-3.5 w-3.5" /></button>
        </div>
        <p className="text-xs"><strong>{matches.length}</strong> station{matches.length === 1 ? '' : 's'} rattachée{matches.length === 1 ? '' : 's'} dans les filtres actifs.</p>
        <dl className="grid grid-cols-2 gap-2 text-xs">
          <div><dt className="text-muted-foreground">Mon enseigne</dt><dd className="mt-1 font-semibold tabular-nums">{own}</dd></div>
          <div><dt className="text-muted-foreground">Concurrents</dt><dd className="mt-1 font-semibold tabular-nums">{matches.length - own}</dd></div>
        </dl>
        {index && !entry && <p role="status" className="text-xs text-amber-700 dark:text-amber-300">Tracé à documenter pour cette référence dans le fond actuel.</p>}
        <ul className="max-h-56 divide-y overflow-y-auto" aria-label={`Liste des stations sur ${selected}`}>
          {matches.map(station => <li key={station.id}><button type="button" className="flex w-full items-start gap-2 py-2 text-left hover:text-primary" onClick={() => onStation(station.id)}>
            <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: brandMapColor(station.brandSlug) }} />
            <span className="min-w-0"><strong className="block text-xs font-medium">{station.name}</strong>
              <span className="mt-0.5 block text-[10px] text-muted-foreground">{station.brandName} · {ROAD_RELATIONS[station.roadLinks!.find(link => link.code === selected)!.relation]}</span>
            </span>
          </button></li>)}
        </ul>
        {!matches.length && <p className="text-xs text-muted-foreground">Aucune association renseignée dans cette sélection.</p>}
      </article>}
    </div>
  </details>
}
