'use client'
import {ChevronLeft} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {ShadowModule} from '@/components/shadow/shadow-module'

export function AgentShadowScreen({onClose}:{onClose:()=>void}){
  return <div className="absolute inset-0 overflow-y-auto bg-background"><div className="sticky top-0 z-10 border-b bg-background p-2"><Button variant="ghost" size="sm" onClick={onClose}><ChevronLeft className="h-4 w-4"/>Retour à l’espace agent</Button></div><ShadowModule/></div>
}
