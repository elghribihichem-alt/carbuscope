'use client'
import {ModuleHeader} from '@/components/shell/module-page'
import {useState} from 'react'
import {useAppStore} from '@/store/app-store'
import {allows,type MatrixModule} from '@/lib/tenant/matrix-policy'
import {ModuleTabs} from '@/components/shell/module-tabs'
import {Banknote,MapPinned,Route,ListOrdered,PlugZap} from 'lucide-react'
import {PricesTab} from '@/components/prices/prices-tab'
import {PortalApi} from '@/components/portal/portal-api'
import {DistrictSettings} from './district-settings'
import {RoadReferenceSettings} from './road-reference-settings'
import {ClassificationSettings} from './classification-settings'
export function DataWorkspace(){
 const session=useAppStore(s=>s.session),[value,setValue]=useState('prices')
 const can=(key:MatrixModule)=>session?.role==='SUPER_ADMIN'||allows(session?.matrix,key)
 const items=[{id:'prices',icon:Banknote,label:'Prix officiels',visible:can('prices')},{id:'districts',icon:MapPinned,label:'Districts',visible:can('stations')},{id:'roads',icon:Route,label:'Réseau routier',visible:can('stations')},{id:'classification',icon:ListOrdered,label:'Classement',visible:can('stations')},{id:'integrations',icon:PlugZap,label:'Intégrations',visible:can('integrations')}].filter(t=>t.visible)
 const active=items.some(t=>t.id===value)?value:items[0]?.id??''
 return <section className="bb-module-page"><ModuleHeader title="Données et intégrations" category="Administration" description="Référentiels, découpage territorial, classement et échanges de données de votre enseigne."/><ModuleTabs value={active} onChange={setValue} items={items} label="Référentiels et intégrations">{active==='prices'&&can('prices')&&<PricesTab embedded/>}{active==='districts'&&can('stations')&&<DistrictSettings/>}{active==='roads'&&can('stations')&&<RoadReferenceSettings/>}{active==='classification'&&can('stations')&&<ClassificationSettings/>}{active==='integrations'&&can('integrations')&&<PortalApi brandName={session?.brandName??'Plateforme'}/>}</ModuleTabs></section>
}
