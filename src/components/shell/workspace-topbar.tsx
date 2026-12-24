'use client'
import {Menu,Building2} from 'lucide-react'
import {useAppStore,type Mode} from '@/store/app-store'
import {allows} from '@/lib/tenant/matrix-policy'
import {BrandLogo} from './brand-logo'
import {UserMenu} from '@/components/auth/user-menu'
import {LangToggle} from '@/components/app/lang-toggle'
import {NotificationsCenter} from '@/components/portal/notifications-center'
import {TopbarTools} from './topbar-tools'
export function WorkspaceTopbar(){
 const session=useAppStore(s=>s.session),mode=useAppStore(s=>s.mode),setMode=useAppStore(s=>s.setMode),setNav=useAppStore(s=>s.setNav),showMenu=useAppStore(s=>s.setMobileNavOpen)
 const superAdmin=session?.role==='SUPER_ADMIN'
 const options:{id:Mode;name:string}[]=[{id:'portail',name:'Espace enseigne'},{id:'mobile',name:'Application grand public'},...(superAdmin?[{id:'superadmin' as Mode,name:'Administration plateforme'}]:[])].filter(option=>session?.spaces.includes(option.id)) as {id:Mode;name:string}[]
 return <header className="bb-workspace-topbar" aria-label="Barre de votre espace"><div className="bb-tenant-identity"><button type="button" className="bb-topbar-menu" aria-label="Ouvrir le menu de navigation" onClick={()=>showMenu(true)}><Menu aria-hidden/></button>{session?.brandSlug?<BrandLogo key={session.brandSlug} slug={session.brandSlug} name={session.brandName??session.brandSlug}/>:<Building2 aria-hidden/>}<span>{session?.brandName??'Plateforme BLACK BARIL'}</span></div><div className="bb-topbar-centre"><TopbarTools kind="search" key={'search:'+session?.id+':'+session?.matrix?.revision}/></div><div className="bb-topbar-actions"><TopbarTools kind="ai" key={'ai:'+session?.id}/><span className="bb-topbar-sep" aria-hidden/>{(superAdmin||allows(session?.matrix,'settings'))&&session?.brandSlug?<NotificationsCenter compact realtime={false} key={session.id+':'+session.tenantId} brandSlug={session.brandSlug} onNavigate={kind=>{if(!allows(session.matrix,kind==='reviews'?'reviews':'dashboard'))return;setMode('portail');setNav('espace','portail');setNav('portail',kind==='reviews'?'reviews':'dashboard')}}/>:<TopbarTools kind="notifications"/>}<TopbarTools kind="messages" key={'messages:'+session?.id}/><span className="bb-topbar-sep" aria-hidden/><label className="sr-only" htmlFor="workspace-mode">Mode de travail</label><select id="workspace-mode" aria-label="Mode de travail" value={mode} onChange={e=>setMode(e.target.value as Mode)}>{options.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select><LangToggle/><UserMenu compact/></div></header>
}
