'use client'

import { ArrowDown, ArrowUp, ArrowUpDown, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { DEFAULT_SHADOW_SORT, SHADOW_SORT_FIELDS, type ShadowSortCriterion, type ShadowSortField } from '@/lib/shadow-v2/register-sort'

export function ShadowRegisterSorting({ criteria, onChange }: {
  criteria: ShadowSortCriterion[]
  onChange: (value: ShadowSortCriterion[]) => void
}) {
  const available = SHADOW_SORT_FIELDS.filter(([field]) => !criteria.some(criterion => criterion.field === field))
  function move(index: number, step: number) {
    const next = [...criteria]
    const target = index + step
    if (target < 0 || target >= next.length) return
    const moved = next[index]
    next[index] = next[target]
    next[target] = moved
    onChange(next)
  }
  return <Popover>
    <PopoverTrigger asChild>
      <Button size="sm" variant="outline"><ArrowUpDown className="h-4 w-4" />Tri multicritère{criteria.length > 0 && <span className="rounded bg-muted px-1.5 text-xs">{criteria.length}</span>}</Button>
    </PopoverTrigger>
    <PopoverContent align="end" className="w-[min(580px,calc(100vw-32px))] space-y-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">Priorités de tri</h3>
        <Button size="sm" variant="ghost" onClick={() => onChange(DEFAULT_SHADOW_SORT)}>Réinitialiser</Button>
      </div>
      <p className="text-xs text-muted-foreground">Les critères s’appliquent dans l’ordre. Les valeurs non renseignées sont placées à la fin.</p>
      <ol className="max-h-72 space-y-2 overflow-y-auto" aria-label="Critères de tri par priorité">
        {criteria.map((criterion, index) => <li key={criterion.field} className="flex items-center gap-2">
          <span className="w-4 shrink-0 text-xs tabular-nums text-muted-foreground">{index + 1}</span>
          <select aria-label={`Critère de priorité ${index + 1}`} className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-xs" value={criterion.field}
            onChange={event => onChange(criteria.map((item, position) => position === index ? { ...item, field: event.target.value as ShadowSortField } : item))}>
            {SHADOW_SORT_FIELDS.filter(([field]) => field === criterion.field || available.some(([id]) => id === field)).map(([field, label]) => <option key={field} value={field}>{label}</option>)}
          </select>
          <button type="button" className="flex h-8 w-24 shrink-0 items-center justify-center gap-1 rounded-md border text-xs" aria-label={`Sens du critère ${index + 1} ${criterion.direction === 'asc' ? 'croissant' : 'décroissant'}`}
            onClick={() => onChange(criteria.map((item, position) => position === index ? { ...item, direction: item.direction === 'asc' ? 'desc' : 'asc' } : item))}>
            {criterion.direction === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}{criterion.direction === 'asc' ? 'Croissant' : 'Décroissant'}
          </button>
          <button type="button" className="rounded p-1 disabled:opacity-30" disabled={index === 0} aria-label={`Remonter le critère ${index + 1}`} onClick={() => move(index, -1)}><ArrowUp className="h-3.5 w-3.5" /></button>
          <button type="button" className="rounded p-1 disabled:opacity-30" disabled={index === criteria.length - 1} aria-label={`Descendre le critère ${index + 1}`} onClick={() => move(index, 1)}><ArrowDown className="h-3.5 w-3.5" /></button>
          <button type="button" className="rounded p-1" aria-label={`Retirer le critère ${index + 1}`} onClick={() => onChange(criteria.filter((_, position) => position !== index))}><X className="h-3.5 w-3.5" /></button>
        </li>)}
      </ol>
      {!criteria.length && <p className="text-xs text-muted-foreground">Les points sont classés par référence.</p>}
      <Button size="sm" variant="outline" disabled={!available.length} onClick={() => { const field = available[0]?.[0]; if (field) onChange([...criteria, { field, direction: 'asc' }]) }}><Plus className="h-3.5 w-3.5" />Ajouter un critère</Button>
    </PopoverContent>
  </Popover>
}

export function ShadowSortableHeading({ field, label, criteria, onSort }: {
  field: ShadowSortField
  label: string
  criteria: ShadowSortCriterion[]
  onSort: (field: ShadowSortField, append: boolean) => void
}) {
  const priority = criteria.findIndex(criterion => criterion.field === field)
  const criterion = criteria[priority]
  const Icon = criterion ? criterion.direction === 'asc' ? ArrowUp : ArrowDown : ArrowUpDown
  return <th scope="col" className="px-3 py-2.5 font-medium" aria-sort={priority === 0 ? criterion.direction === 'asc' ? 'ascending' : 'descending' : undefined}>
    <button type="button" className="flex items-center gap-2 text-left" onClick={event => onSort(field, event.shiftKey)}
      title="Cliquer pour trier. Maj + clic pour ajouter ou modifier un critère."
      aria-label={`${label}${criterion ? `, priorité ${priority + 1}, ordre ${criterion.direction === 'asc' ? 'croissant' : 'décroissant'}` : ''}. Trier. Maj + clic pour combiner.`}>
      {label}<Icon className={`h-3 w-3 shrink-0 ${criterion ? '' : 'opacity-50'}`} />{criterion && <span className="text-[10px] tabular-nums opacity-75">{priority + 1}</span>}
    </button>
  </th>
}
