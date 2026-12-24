'use client'
import {ModuleHeader} from '@/components/shell/module-page'
import {DashboardTab} from './dashboard-tab'
export function DashboardWorkspace(){
 return <div className="bb-module-page bb-dashboard-page"><ModuleHeader title="Tableau de bord" category="Pilotage du réseau" description="Votre présence, les trous de votre réseau et les signaux du terrain."/><DashboardTab/></div>
}
