'use client'
import {useEffect} from 'react'
import {useAppStore} from '@/store/app-store'
export function TenantActivityTracker(){
 const session=useAppStore(s=>s.session),mode=useAppStore(s=>s.mode),tab=useAppStore(s=>s.tab),espace=useAppStore(s=>s.nav.espace??'observatoire'),portalTab=useAppStore(s=>s.nav.portail??'dashboard')
 useEffect(()=>{if(!session?.tenantId||!session.matrix?.enabled||session.role==='SUPER_ADMIN')return;void fetch('/api/tenant/activity',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({event:'NAVIGATE',mode,tab,espace,portalTab}),keepalive:true}).catch(()=>{})},[session?.id,session?.tenantId,session?.matrix?.enabled,session?.role,mode,tab,espace,portalTab])
 return null
}
