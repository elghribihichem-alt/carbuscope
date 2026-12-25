'use client'

/** Pages de l'espace enseigne qui gardent leur propre navigation. Les autres (tableau de bord, stations, données) s'ouvrent depuis `BrandSpaceView`. */
import { useAppStore } from "@/store/app-store"
import { PortalTerrain } from "./portal-terrain"
import { RadarModule } from "@/components/radar/radar-module"
import { HubModule } from "@/components/hubs/hub-module"
import { MediaModule } from "@/components/media/media-module"

export function PortalView() {
  const brandSlug = useAppStore(s => s.brandSlug)
  const tab = useAppStore(s => s.nav.portail)
  if (tab === "radar") return <div className="min-w-0"><RadarModule /></div>
  if (tab === "hubs") return <div className="min-w-0"><HubModule /></div>
  if (tab === "media") return <div className="space-y-4 p-4 md:p-6"><MediaModule brandSlug={brandSlug} /></div>
  return <div className="space-y-4 p-4 md:p-6"><PortalTerrain key={brandSlug} brandSlug={brandSlug} /></div>
}
