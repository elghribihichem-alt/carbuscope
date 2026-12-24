'use client'
import { ShadowObservationWorkspace } from './v2/workspace'
import { useAppStore } from '@/store/app-store'

export function ShadowView() {
  const session = useAppStore(state => state.session)
  const brand = useAppStore(state => state.brandSlug)
  return <ShadowObservationWorkspace key={session?.id + ':' + session?.tenantId + ':' + (session?.role === 'SUPER_ADMIN' ? brand : '')} />
}
