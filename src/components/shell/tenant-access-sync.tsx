'use client'
import {useEffect} from 'react'
import {useAppStore} from '@/store/app-store'
import type {MatrixAccess} from '@/lib/tenant/matrix-policy'
// The server is authoritative on every API request. This refresh only keeps
// menus and open views in step with revocations made in another browser.
export function TenantAccessSync(){
 const id=useAppStore(s=>s.session?.id)
 useEffect(()=>{
  if(!id)return
  let alive=true
  const refresh=()=>{if(document.visibilityState==='hidden')return;void fetch('/api/tenant/access',{cache:'no-store'}).then(r=>r.ok?r.json():null).then((data:{access:MatrixAccess|null}|null)=>{const state=useAppStore.getState();if(alive&&data&&state.session?.id===id&&JSON.stringify(state.session.matrix)!==JSON.stringify(data.access))state.setSession({...state.session,matrix:data.access})}).catch(()=>{})}
  refresh();const timer=window.setInterval(refresh,30000)
  window.addEventListener('focus',refresh);window.addEventListener('black-baril-access-changed',refresh)
  return()=>{alive=false;clearInterval(timer);window.removeEventListener('focus',refresh);window.removeEventListener('black-baril-access-changed',refresh)}
 },[id])
 return null
}
