'use client'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { LucideIcon } from 'lucide-react'

export type ModuleTab = { id: string; label: string; icon?: LucideIcon }

export function ModuleTabs({ value, onChange, items, label, children }: {
  value: string
  onChange: (id: string) => void
  items: ModuleTab[]
  label: string
  children?: React.ReactNode
}) {
  return <Tabs value={value} onValueChange={onChange} className="bb-module-tabs">
    <TabsList aria-label={label} className="bb-module-tablist">
      {items.map(item => <TabsTrigger key={item.id} value={item.id}>
        {item.icon && <item.icon className="h-4 w-4 shrink-0" aria-hidden />}{item.label}
      </TabsTrigger>)}
    </TabsList>
    <TabsContent value={value} className="mt-0 min-w-0">{children}</TabsContent>
  </Tabs>
}
