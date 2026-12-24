'use client'
import {useAppStore} from '@/store/app-store'
import {HubWorkspace} from './workspace'
export function HubModule(){const actor=useAppStore(s=>s.session);return <HubWorkspace key={`${actor?.id}:${actor?.tenantId}:${actor?.role}:${actor?.matrix?.revision}`}/>}
