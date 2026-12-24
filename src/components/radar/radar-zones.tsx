'use client'

import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Clock, GitCompareArrows, RefreshCw, Swords } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store/app-store'
import { computeGovStats, type ImplantationData } from '@/components/implantation/implantation-shared'
import { Isochrones } from '@/components/implantation/isochrones'
import { ComparateurGouvernorats } from '@/components/implantation/comparateur-gouvernorats'
import { Cannibalisation } from '@/components/implantation/cannibalisation'
import { RadarTerritories } from './radar-territories'
import styles from './radar.module.css'

export const RADAR_ZONE_TOOLS = ['isochrones', 'comparateur', 'cannibalisation'] as const
const tools = [
  { id: 'isochrones', icon: Clock, title: 'Chalandise indicative', note: 'Estimations géométriques de proximité · sans routage ni trafic réel.' },
  { id: 'comparateur', icon: GitCompareArrows, title: 'Comparer les marchés', note: 'Comparaison des indicateurs disponibles ; leur provenance reste à vérifier avant décision.' },
  { id: 'cannibalisation', icon: Swords, title: 'Proximité du réseau', note: 'Proximité entre stations de votre enseigne · aucun transfert de ventes démontré.' },
]
type TerritoryData = ImplantationData & { loadedAt: string; restricted: boolean }

export function RadarZones({ brandSlug }: { brandSlug: string }) {
  const setNav = useAppStore(state => state.setNav)
  const raw = useAppStore(state => state.nav.radar) ?? 'zones'
  const tool = tools.find(tool => tool.id === raw)
  const [loaded, setLoaded] = useState<{ brand: string; data: TerritoryData } | null>(null)
  const [failure, setFailure] = useState<{ brand: string; message: string } | null>(null)
  const [revision, setRevision] = useState(0)
  const data = loaded?.brand === brandSlug ? loaded.data : null
  const error = failure?.brand === brandSlug ? failure.message : null
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/radar/territories', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error(response.status === 403 ? 'Accès au Radar non autorisé par la Matrice.' : 'Le référentiel territorial est indisponible.')
      return response.json() as Promise<TerritoryData>
    }).then(data => { if (!controller.signal.aborted) { setLoaded({ brand: brandSlug, data }); setFailure(null) } })
      .catch(error => { if (!controller.signal.aborted) setFailure({ brand: brandSlug, message: error instanceof Error ? error.message : 'Chargement impossible.' }) })
    return () => controller.abort()
  }, [brandSlug, revision])
  const govStats = useMemo(() => data && tool ? computeGovStats(data) : null, [data, tool])

  if (!data) return <div className={styles.loading} role={error ? 'alert' : 'status'}>
    <p>{error ?? 'Chargement du référentiel de votre espace…'}</p>
    {error && <Button variant="outline" onClick={() => { setFailure(null); setRevision(value => value + 1) }}>Réessayer</Button>}
  </div>
  return <div className={styles.zoneContent}>
    <nav aria-label="Outils territoriaux" className={styles.tools}>
      <span>Outils d’étude</span>{tools.map(item => <Button key={item.id} size="sm" variant={tool?.id === item.id ? 'secondary' : 'ghost'} aria-pressed={tool?.id === item.id}
        onClick={() => setNav('radar', tool?.id === item.id ? 'zones' : item.id)}><item.icon className="size-3.5" />{item.title}</Button>)}
      <Button className={styles.refresh} size="sm" variant="ghost" aria-label="Actualiser le référentiel du Radar" onClick={() => setRevision(value => value + 1)}><RefreshCw className="size-3.5" /></Button>
    </nav>
    {error && <p className={styles.notice} role="alert">{error} Les dernières données chargées restent affichées.</p>}
    {tool ? <div className={styles.legacyTool}>
      <div className={styles.toolHeading}><Button size="sm" variant="outline" onClick={() => setNav('radar', 'zones')}><ArrowLeft className="size-4" />Territoires</Button><div><h2>{tool.title}</h2><p>{tool.note}</p></div></div>
      {tool.id === 'isochrones' && <Isochrones data={data} brandSlug={brandSlug} />}
      {tool.id === 'comparateur' && govStats && <ComparateurGouvernorats result={govStats} brandSlug={brandSlug} />}
      {tool.id === 'cannibalisation' && <Cannibalisation data={data} brandSlug={brandSlug} />}
    </div> : <RadarTerritories key={brandSlug} data={data} brandSlug={brandSlug} />}
  </div>
}
