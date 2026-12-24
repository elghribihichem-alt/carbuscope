'use client'
import {ModuleHeader} from '@/components/shell/module-page'
import {useAppStore} from '@/store/app-store'
import {ModuleTabs} from '@/components/shell/module-tabs'
import {DashboardTab} from './dashboard-tab'
import {LayoutDashboard,ClipboardCheck} from 'lucide-react'
const VIEWS=[{id:'territory',label:'Vue territoriale',icon:LayoutDashboard},{id:'activity',label:'Qualité et activité',icon:ClipboardCheck}]
export function DashboardWorkspace(){
 const active=useAppStore(s=>s.nav['dashboard-view'])??'territory',setNav=useAppStore(s=>s.setNav)
 return <div className="bb-module-page bb-dashboard-page"><ModuleHeader title="Tableau de bord" category="Pilotage du réseau" description="Comprendre votre présence, documenter votre réseau et suivre les signaux du terrain."/><ModuleTabs value={active} onChange={id=>setNav('dashboard-view',id)} label="Vues du tableau de bord" items={VIEWS}><DashboardTab view={active==='activity'?'activity':'territory'}/></ModuleTabs></div>
}
