'use client'

import { BrandLogo } from '@/components/shell/brand-logo'
import { Button } from '@/components/ui/button'
import { ACTIVITY_LABELS, PRODUCT_LABELS, STATUS_LABELS, type ShadowObservation, type ShadowSite, type ShadowStation } from '@/lib/shadow-v2/contracts'
import { shadowDistanceLabel } from '@/lib/shadow-v2/proximity'

export const STATION_STATE_LABELS: Record<ShadowStation['status'], string> = {
  ACTIVE: 'Active', RENOVATION: 'En rénovation', PROJECT: 'Projet', CLOSED: 'Fermée', BRAND_CHANGE: 'Changement d’enseigne', UNKNOWN: 'État non renseigné',
}
const confidenceLabels = { LOW: 'Faible', MEDIUM: 'Modérée', HIGH: 'Élevée' }
const sourceLabels = { FIELD: 'Passage terrain', DOCUMENT: 'Document', INTERVIEW: 'Entretien' }

export function ShadowObservationSummary({ observation }: { observation?: ShadowObservation }) {
  if (!observation) return <p className="text-xs text-muted-foreground">Observation à renseigner.</p>
  const values = observation.values
  return <div className="space-y-2 text-xs">
    <p className="font-medium">{ACTIVITY_LABELS[values.activity]} · {STATUS_LABELS[observation.status]}</p>
    <p className="text-muted-foreground">Relevé du {new Date(values.observedAt).toLocaleDateString('fr-FR')} · Confiance {confidenceLabels[values.confidence].toLocaleLowerCase('fr')}</p>
    <p className="break-words text-muted-foreground">{sourceLabels[values.sourceKind]} · {values.sourceReference}</p>
    <div className="space-y-2">
      {values.products.map(product => <p key={product.product} className="rounded-md bg-muted/50 p-2 leading-relaxed">
        <strong>{PRODUCT_LABELS[product.product]}</strong><br />
        {product.priceMillimes === null ? 'Prix non renseigné' : `${product.priceMillimes.toLocaleString('fr-FR')} millimes/L`}<br />
        {product.volumeMin === null ? 'Volume non renseigné' : `${product.volumeMin.toLocaleString('fr-FR')} à ${product.volumeMax?.toLocaleString('fr-FR')} L/j`}
        {product.method !== 'UNKNOWN' && <> · {product.method === 'OBSERVED' ? 'observé' : 'estimé'}</>}
      </p>)}
    </div>
  </div>
}

export function ShadowProximityPanel({ station, site, nearbyStations, nearbySites, latest, radiusKm, showLinks, onRadius, onLinks, onStation, onSite, onOpen }: {
  station: ShadowStation | null
  site: ShadowSite | null
  nearbyStations: { item: ShadowStation; distanceKm: number }[]
  nearbySites: { item: ShadowSite; distanceKm: number }[]
  latest: ReadonlyMap<string, ShadowObservation>
  radiusKm: number
  showLinks: boolean
  onRadius: (value: number) => void
  onLinks: (value: boolean) => void
  onStation: (id: string | null) => void
  onSite: (id: string) => void
  onOpen: (id: string) => void
}) {
  return <section aria-label="Proximité des stations et points recensés" className="space-y-3 border-t px-4 py-4">
    <h3 className="text-sm font-semibold">Proximité géographique</h3>
    <label className="grid gap-1.5 text-xs">Rayon à vol d’oiseau
      <select className="h-8 rounded-md border bg-background px-2" value={radiusKm} onChange={event => onRadius(Number(event.target.value))}>
        {[.5, 1, 2, 5, 10, 20].map(value => <option key={value} value={value}>{shadowDistanceLabel(value)}</option>)}
      </select>
    </label>
    <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={showLinks} onChange={event => onLinks(event.target.checked)} />Afficher les liaisons</label>
    {station && <article className="space-y-2 rounded-lg border bg-background p-3">
      <div className="flex items-start gap-2"><BrandLogo slug={station.brandSlug} name={station.brandName} decorative /><div className="min-w-0"><h4 className="break-words text-sm font-semibold">{station.name}</h4><p className="text-xs text-muted-foreground">{station.code} · {station.brandName}</p></div></div>
      <p className="text-xs">{STATION_STATE_LABELS[station.status]}</p>
      <p className="text-xs leading-relaxed text-muted-foreground">{[station.gouvernorat, station.delegation, station.address].filter(Boolean).join(' · ')}</p>
      <Button variant="ghost" size="sm" onClick={() => onStation(null)}>Effacer la sélection</Button>
    </article>}
    {!station && !site ? <p className="text-xs leading-relaxed text-muted-foreground">Choisissez une station ou un point recensé pour examiner son voisinage.</p> : <>
      <p role="status" className="text-xs leading-relaxed text-muted-foreground">
        {station ? `${nearbySites.length} point(s) recensé(s)` : `${nearbyStations.length} station(s)`} dans un rayon de {shadowDistanceLabel(radiusKm)}, parmi les éléments affichés.
      </p>
      {showLinks && <p className="text-[11px] leading-relaxed text-muted-foreground">{station ? 'Liaisons orange vers les points recensés.' : 'Liaisons bleues vers votre enseigne, rouges vers les autres enseignes.'} Pointillés animés lentement.</p>}
      {site && nearbyStations.map(({ item, distanceKm }) => <button key={item.id} type="button" onClick={() => onStation(item.id)} className="flex w-full items-center gap-2 rounded-md border bg-background p-2 text-left text-xs hover:bg-muted/40">
        <BrandLogo slug={item.brandSlug} name={item.brandName} decorative />
        <span className="min-w-0 flex-1"><strong className="block break-words">{item.name}</strong><span className="text-muted-foreground">{item.brandName} · {STATION_STATE_LABELS[item.status]}</span></span>
        <span className="shrink-0 tabular-nums">{shadowDistanceLabel(distanceKm)}</span>
      </button>)}
      {station && nearbySites.map(({ item, distanceKm }) => <article key={item.id} className="space-y-3 rounded-md border bg-background p-3">
        <button type="button" onClick={() => onSite(item.id)} className="flex w-full items-start justify-between gap-2 text-left text-xs"><span><strong className="block">{item.label}</strong><span className="text-muted-foreground">{item.code}</span></span><span className="shrink-0 tabular-nums">{shadowDistanceLabel(distanceKm)}</span></button>
        <ShadowObservationSummary observation={latest.get(item.id)} />
        <Button variant="outline" size="sm" className="w-full" onClick={() => onOpen(item.id)}>Consulter les observations</Button>
      </article>)}
    </>}
  </section>
}
