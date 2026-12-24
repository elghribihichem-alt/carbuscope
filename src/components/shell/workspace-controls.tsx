'use client'

import { Menu, Settings2 } from 'lucide-react'
import { Sheet,SheetContent,SheetHeader,SheetTitle,SheetDescription } from '@/components/ui/sheet'
import { useAppStore } from '@/store/app-store'
import { AppHeader } from './app-header'
import { UserMenu } from '@/components/auth/user-menu'
import { LangToggle } from '@/components/app/lang-toggle'

export function BlackBarilBrand({compact=false}:{compact?:boolean}) {
  return <div className="bb-sidebar-brand" aria-label="BLACK BARIL">
    <span className="bb-monogram" aria-hidden><i/><i/><i/></span>
    {!compact&&<div><strong>BLACK BARIL</strong><span>INTELLIGENCE RÉSEAU & TERRAIN</span></div>}
  </div>
}

export function WorkspaceControlsButton() {
  const setNav=useAppStore(s=>s.setNav)
  const closeMobile=useAppStore(s=>s.setMobileNavOpen)
  return <button type="button" onClick={()=>{closeMobile(false);setNav('workspace-panel','open')}} className="bb-workspace-button" aria-label="Ouvrir les réglages de l’espace" title="Espace, enseigne et notifications"><Settings2 aria-hidden/></button>
}

export function SidebarAccountControls({compact=false}:{compact?:boolean}) {
  return <div className="bb-sidebar-account" data-compact={compact}><UserMenu/><LangToggle/><WorkspaceControlsButton/></div>
}

export function WorkspacePanel() {
  const open=useAppStore(s=>s.nav['workspace-panel']==='open')
  const setNav=useAppStore(s=>s.setNav)
  const showMenu=useAppStore(s=>s.setMobileNavOpen)
  return <>
    <div className="bb-mobile-utilities"><button type="button" aria-label="Ouvrir le menu de navigation" onClick={()=>showMenu(true)}><Menu aria-hidden/></button><WorkspaceControlsButton/></div>
    <Sheet open={open} onOpenChange={value=>setNav('workspace-panel',value?'open':'closed')}>
      <SheetContent className="bb-workspace-panel w-full sm:max-w-md overflow-y-auto">
        <SheetHeader><SheetTitle>Mon espace</SheetTitle><SheetDescription>Compte, langue, espaces de travail et notifications.</SheetDescription></SheetHeader>
        <AppHeader identity="black-baril" controlsOnly/>
      </SheetContent>
    </Sheet>
  </>
}
