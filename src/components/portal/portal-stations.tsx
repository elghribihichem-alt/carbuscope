'use client'

import {StationsTab} from '@/components/stations/stations-tab'

/** Compatibility entry: ownership is derived from the signed session by StationsTab. */
export function PortalStations({brandSlug}:{brandSlug:string}) {
  return <StationsTab key={brandSlug}/>
}
