'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Building2, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { TenantProfile, TenantProfileRecord } from '@/lib/tenant-profile'

const fields = [
  { key: 'displayName', label: 'Libellé interne', type: 'text', max: 120 },
  { key: 'contactName', label: 'Contact de l’enseigne', type: 'text', max: 120 },
  { key: 'contactEmail', label: 'Adresse e-mail', type: 'email', max: 254 },
  { key: 'contactPhone', label: 'Téléphone', type: 'tel', max: 40 },
] as const

export function TenantProfileCard({ brandName, brandSlug }: { brandName: string; brandSlug: string }) {
  const [record, setRecord] = useState<TenantProfileRecord | null>(null)
  const [draft, setDraft] = useState<TenantProfile | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [conflict, setConflict] = useState(false)
  const active = useRef<AbortController | null>(null)

  const load = useCallback(async () => {
    active.current?.abort()
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/tenant/profile', { cache: 'no-store', signal: controller.signal })
      if (!response.ok) throw new Error('Le profil de l’enseigne est indisponible.')
      const data: TenantProfileRecord = await response.json()
      if (!controller.signal.aborted) {
        setRecord(data)
        setDraft(null)
        setConflict(false)
      }
    } catch (error) {
      if (!controller.signal.aborted) setError((error as Error).message)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0)
    return () => { window.clearTimeout(timer); active.current?.abort() }
  }, [load])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!record || !draft || busy || conflict) return
    active.current?.abort()
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/tenant/profile', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify({ profile: draft, version: record.version }),
      })
      const data = await response.json()
      if (controller.signal.aborted) return
      if (response.status === 409) setConflict(true)
      if (!response.ok) throw new Error(data.error ?? 'Enregistrement impossible.')
      setRecord(data)
      setDraft(null)
      setNotice('Profil enregistré.')
    } catch (error) {
      if (!controller.signal.aborted) setError((error as Error).message)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <Card>
    <CardHeader>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2 text-base"><Building2 className="h-4 w-4" aria-hidden/>Profil de l’enseigne</CardTitle>
        {record?.canEdit && !draft && <Button size="sm" variant="outline" disabled={busy} onClick={() => { setNotice(''); setError(''); setDraft({ ...record.profile }) }}><Pencil aria-hidden/>Modifier le profil</Button>}
      </div>
      <CardDescription>Libellé interne et coordonnées de contact de votre enseigne.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-muted-foreground">Enseigne</dt><dd className="font-semibold">{brandName}</dd></div>
        <div><dt className="text-muted-foreground">Référence</dt><dd className="font-semibold">{brandSlug}</dd></div>
      </dl>
      {draft ? <form onSubmit={save} className="space-y-4">
        <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
          {fields.map(field => <div className="min-w-0 space-y-1" key={field.key}>
            <Label htmlFor={field.key}>{field.label}</Label>
            <Input id={field.key} type={field.type} value={draft[field.key]} maxLength={field.max}
              onChange={event => setDraft({ ...draft, [field.key]: event.target.value })}/>
          </div>)}
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy || conflict}>Enregistrer</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => {
            if (conflict) void load()
            else { setDraft(null); setError('') }
          }}>{conflict ? 'Recharger le profil' : 'Annuler'}</Button>
        </div>
      </form> : record ? <dl className="grid gap-3 text-sm sm:grid-cols-2">
        {fields.map(field => <div className="min-w-0" key={field.key}><dt className="text-muted-foreground">{field.label}</dt>
          <dd className="break-words">{record.profile[field.key] || 'Non renseigné'}</dd></div>)}
      </dl> : !error && <p role="status">Chargement du profil…</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {error && !draft && <Button variant="outline" disabled={busy} onClick={() => void load()}>Réessayer</Button>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
    </CardContent>
  </Card>
}
