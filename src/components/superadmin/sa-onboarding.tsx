'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { SaasContractDTO, SaasPlanDTO } from '@/lib/saas'

type Invitation = { token: string; expiresAt: string; email: string }
const fieldStyle = 'grid gap-1.5'
const selectStyle = 'h-9 rounded-md border border-input bg-background px-3 text-sm'

export function SaOnboarding({ open, onClose, onCreated, contracts }: {
  open: boolean; onClose: () => void; onCreated: () => Promise<void>; contracts: SaasContractDTO[]
}) {
  return <Dialog open={open} onOpenChange={value => { if (!value) onClose() }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      {open && <OnboardingForm onCreated={onCreated} contracts={contracts}/>}
    </DialogContent>
  </Dialog>
}

function OnboardingForm({ onCreated, contracts }: { onCreated: () => Promise<void>; contracts: SaasContractDTO[] }) {
  const [plans, setPlans] = useState<SaasPlanDTO[]>([])
  const [mode, setMode] = useState<'create' | 'reissue'>('create')
  const [invitation, setInvitation] = useState<Invitation | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/super/plans', { signal: controller.signal, cache: 'no-store' }).then(async response => {
      if (!response.ok) throw new Error('Le catalogue des plans est indisponible.')
      const data: { plans: SaasPlanDTO[] } = await response.json()
      if (!controller.signal.aborted) setPlans(data.plans.filter(plan => plan.active))
    }).catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => controller.abort()
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/super/onboarding', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: mode, ...values }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error ?? 'L’opération a échoué.')
      setInvitation(data.invitation)
      if (mode === 'create') void onCreated()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'L’opération a échoué.')
    } finally {
      setBusy(false)
    }
  }

  const url = invitation ? window.location.origin + '/activation#' + new URLSearchParams({ invitation: invitation.token }) : ''
  return <>
    <DialogHeader>
      <DialogTitle>Créer une enseigne</DialogTitle>
      <DialogDescription>Le plan choisi initialise le contrat d’essai de 30 jours et la Matrice du compte garant.</DialogDescription>
    </DialogHeader>
    {invitation ? <div className="space-y-3">
      <p className="text-sm">Remettez ce lien privé à <strong>{invitation.email}</strong>. Il est valable jusqu’au {new Date(invitation.expiresAt).toLocaleString('fr-FR', { timeZone: 'Africa/Tunis' })} et s’utilise une seule fois.</p>
      <div className={fieldStyle}><Label htmlFor="platform-link">Lien d’activation</Label><Input id="platform-link" readOnly value={url} onFocus={event => event.target.select()}/></div>
      <Button variant="outline" onClick={async () => {
        try { await navigator.clipboard.writeText(url); setCopied(true) } catch { setError('Sélectionnez et copiez le lien manuellement.') }
      }}>Copier le lien</Button>
      {copied && <p role="status" className="text-sm">Lien copié.</p>}
    </div> : <form className="space-y-3" onSubmit={submit}>
      <div className={fieldStyle}><Label htmlFor="platform-mode">Opération</Label><select id="platform-mode" className={selectStyle} value={mode} disabled={busy} onChange={event => { setError(''); setMode(event.target.value as typeof mode) }}>
        <option value="create">Nouvelle enseigne et invitation</option>
        <option value="reissue">Renouveler une invitation en attente</option>
      </select></div>
      {mode === 'create' ? <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
        <div className={fieldStyle}><Label htmlFor="platform-brand">Nom de l’enseigne</Label><Input id="platform-brand" name="brandName" maxLength={120} required/></div>
        <div className={fieldStyle}><Label htmlFor="platform-slug">Référence de l’enseigne</Label><Input id="platform-slug" name="slug" placeholder="exemple-reseau" pattern="[a-z0-9]+(-[a-z0-9]+)*" minLength={2} maxLength={45} required/></div>
        <div className={fieldStyle}><Label htmlFor="platform-plan">Plan</Label><select id="platform-plan" name="plan" className={selectStyle} required><option value="">Choisir un plan</option>{plans.map(plan => <option key={plan.code} value={plan.code}>{plan.label}</option>)}</select></div>
        <div className={fieldStyle}><Label htmlFor="platform-color">Couleur</Label><Input id="platform-color" name="color" type="color" defaultValue="#267d71"/></div>
        <div className={fieldStyle}><Label htmlFor="platform-owner">Nom du garant</Label><Input id="platform-owner" name="ownerName" required maxLength={120}/></div>
        <div className={fieldStyle}><Label htmlFor="platform-email">E-mail du garant</Label><Input id="platform-email" name="ownerEmail" type="email" required maxLength={254}/></div>
      </fieldset> : <div className={fieldStyle}><Label htmlFor="platform-existing">Enseigne</Label><select id="platform-existing" name="slug" className={selectStyle} required disabled={busy}>
        <option value="">Choisir une enseigne</option>{contracts.filter(c => ['ESSAI', 'ACTIF'].includes(c.status)).map(c => <option key={c.brandSlug} value={c.brandSlug}>{c.brandName}</option>)}
      </select></div>}
      <Button type="submit" disabled={busy || (mode === 'create' && !plans.length)}>{busy ? 'Préparation…' : mode === 'create' ? 'Créer et préparer l’invitation' : 'Créer un nouveau lien'}</Button>
    </form>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </>
}
