'use client'

import { useState } from 'react'
import { Plus, Trash2, LocateFixed } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { SHADOW_TYPES, PRODUCT_LABELS, ACTIVITY_LABELS, siteInput, observationInput, type ShadowSite, type ShadowObservation, type ObservationValues } from '@/lib/shadow-v2/contracts'

export async function shadowRequest<T>(url: string, method: string, body?: unknown): Promise<T> {
  const response = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? 'L’opération a échoué.')
  return data as T
}
const selectClass = 'h-9 w-full rounded-md border bg-background px-2 text-sm'
const numeric = (value: string) => value.trim() === '' ? null : Number(value)
function localDateTime(date: string) { const value = new Date(date); return new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16) }

export function ShadowSiteForm({ url, site, onClose, onSaved }: { url: string; site?: ShadowSite; onClose: () => void; onSaved: (site: ShadowSite) => void }) {
  const [requestId] = useState(() => crypto.randomUUID())
  const [label, setLabel] = useState(site?.label ?? '')
  const [type, setType] = useState<'BIDONS' | 'KIOSQUE' | 'GARAGE' | 'EPICERIE' | 'CAMION_CITERNE' | 'AUTRE'>(site?.type ?? 'BIDONS')
  const [address, setAddress] = useState(site?.address ?? '')
  const [lat, setLat] = useState(site ? String(site.lat) : '')
  const [lng, setLng] = useState(site ? String(site.lng) : '')
  const [positionAccuracyM, setPositionAccuracyM] = useState(site?.location.positionAccuracyM ?? null)
  const [positionCapturedAt, setPositionCapturedAt] = useState(site?.location.positionCapturedAt ?? null)
  const [locating, setLocating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (saving || locating) return
    const parsed = siteInput.safeParse({ requestId, label, type, address, lat: lat.trim() === '' ? NaN : Number(lat), lng: lng.trim() === '' ? NaN : Number(lng), positionAccuracyM, positionCapturedAt })
    if (!parsed.success) { setError(parsed.error.issues[0].message); return }
    setSaving(true)
    setError('')
    try {
      const { requestId: creationId, ...values } = parsed.data
      const result = await shadowRequest<{ site: ShadowSite }>(url, site ? 'PATCH' : 'POST', site ? { version: site.version, values } : { requestId: creationId, ...values })
      toast.success(site ? 'Fiche mise à jour dans votre espace.' : 'Point recensé dans votre espace.')
      onSaved(result.site)
    }
    catch (error) { setError(error instanceof Error ? error.message : 'Enregistrement impossible.') }
    finally { setSaving(false) }
  }
  function locate() {
    if (!navigator.geolocation) { setError('La localisation est indisponible sur cet appareil.'); return }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(position => {
      setLat(String(position.coords.latitude)); setLng(String(position.coords.longitude))
      setPositionAccuracyM(position.coords.accuracy); setPositionCapturedAt(new Date(position.timestamp).toISOString())
      setLocating(false); setError('')
    }, () => { setLocating(false); setError('La position n’a pas pu être obtenue. Vous pouvez saisir les coordonnées.') }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 })
  }
  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose() }}>
    <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-xl">

      <DialogHeader>
        <DialogTitle>
          {site ? 'Modifier le point' : 'Recenser un point'}
        </DialogTitle>
        <DialogDescription>La position sera vérifiée dans le découpage administratif fourni.</DialogDescription>
      </DialogHeader>

      <form onSubmit={save} className="space-y-4">

        <div className="space-y-1">
          <Label htmlFor="shadow-site-label">Nom ou repère du point</Label>
          <Input
            id="shadow-site-label"
            required
            minLength={3}
            maxLength={140}
            value={label}
            onChange={event => setLabel(event.target.value)}
            placeholder="Repère permettant de retrouver le point" />
        </div>

        <div className="space-y-1">
          <Label htmlFor="shadow-site-type">Typologie</Label>
          <select
            id="shadow-site-type"
            className={selectClass}
            value={type}
            onChange={event => setType(event.target.value as typeof type)}>
            {SHADOW_TYPES.map(([id, label]) => <option key={id} value={id}>
              {label}
            </option>)}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" disabled={locating || saving} onClick={locate}>
            <LocateFixed className="h-4 w-4" />
            {locating ? 'Localisation…' : 'Utiliser ma position'}
          </Button>
          {positionAccuracyM !== null && <span className="text-xs text-muted-foreground">Précision déclarée · {Math.round(positionAccuracyM)} m</span>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="shadow-lat">Latitude</Label>
            <Input
              id="shadow-lat"
              required
              type="number"
              step="any"
              value={lat}
              onChange={event => { setLat(event.target.value); setPositionAccuracyM(null); setPositionCapturedAt(null) }}
              placeholder="36.80…" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="shadow-lng">Longitude</Label>
            <Input
              id="shadow-lng"
              required
              type="number"
              step="any"
              value={lng}
              onChange={event => { setLng(event.target.value); setPositionAccuracyM(null); setPositionCapturedAt(null) }}
              placeholder="10.18…" />
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="shadow-address">Adresse ou indication d’accès</Label>
          <Input id="shadow-address" maxLength={300} value={address} onChange={event => setAddress(event.target.value)} />
        </div>

        {error && <p role="alert" className="text-sm text-destructive">
          {error}
        </p>}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Annuler</Button>
          <Button disabled={saving || locating}>
            {saving ? 'Vérification…' : 'Enregistrer le point'}
          </Button>
        </div>

      </form>

    </DialogContent>
  </Dialog>
}

export function ShadowObservationForm({ site, observation, url, canSubmit, onClose, onSaved }: { site: ShadowSite; observation?: ShadowObservation; url: (path: string) => string; canSubmit: boolean; onClose: () => void; onSaved: () => void }) {
  const [requestId] = useState(() => crypto.randomUUID())
  const [current, setCurrent] = useState(observation)
  const [observedAt, setObservedAt] = useState(() => localDateTime(observation?.values.observedAt ?? new Date().toISOString()))
  const [activity, setActivity] = useState<ObservationValues['activity']>(observation?.values.activity ?? 'UNKNOWN')
  const [sourceKind, setSourceKind] = useState<ObservationValues['sourceKind']>(observation?.values.sourceKind ?? 'FIELD')
  const [sourceReference, setSourceReference] = useState(observation?.values.sourceReference ?? '')
  const [confidence, setConfidence] = useState<ObservationValues['confidence']>(observation?.values.confidence ?? 'MEDIUM')
  const [products, setProducts] = useState<ObservationValues['products']>(observation?.values.products ?? [])
  const [notes, setNotes] = useState(observation?.values.notes ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  function changeProduct(index: number, patch: Partial<ObservationValues['products'][number]>) { setProducts(rows => rows.map((row, i) => i === index ? { ...row, ...patch } : row)) }
  async function save(submit: boolean) {
    if (saving) return
    const date = new Date(observedAt)
    const parsed = observationInput.safeParse({ observedAt: Number.isNaN(date.getTime()) ? '' : date.toISOString(), activity, sourceKind, sourceReference, confidence, products, notes })
    if (!parsed.success) { setError(parsed.error.issues[0].message); return }
    setSaving(true)
    setError('')
    try {
      const result = current
        ? await shadowRequest<{ observation: ShadowObservation }>(url(`/observations/${current.id}`), 'PATCH', { version: current.version, values: parsed.data })
        : await shadowRequest<{ observation: ShadowObservation }>(url('/observations'), 'POST', { requestId, siteId: site.id, values: parsed.data })
      setCurrent(result.observation)
      if (submit) {
        try { await shadowRequest(url(`/observations/${result.observation.id}/actions`), 'POST', { version: result.observation.version, action: 'SUBMIT', reason: '' }) }
        catch (error) { onSaved(); throw new Error(`Brouillon enregistré. ${error instanceof Error ? error.message : 'La soumission reste à effectuer.'}`) }
      }
      toast.success(submit ? 'Observation soumise à vérification.' : 'Brouillon enregistré.')
      onSaved()
      onClose()
    } catch (error) { setError(error instanceof Error ? error.message : 'Enregistrement impossible.') }
    finally { setSaving(false) }
  }
  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose() }}>
    <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">

      <DialogHeader>
        <DialogTitle>
          {observation ? 'Compléter le relevé' : 'Nouvelle observation'}
        </DialogTitle>
        <DialogDescription>{site.label} · {site.code}</DialogDescription>
      </DialogHeader>

      <div className="space-y-4">

        <div className="grid gap-3 sm:grid-cols-2">

          <div className="space-y-1">
            <Label htmlFor="shadow-observed">Date et heure d’observation</Label>
            <Input
              id="shadow-observed"
              type="datetime-local"
              required
              value={observedAt}
              onChange={event => setObservedAt(event.target.value)} />
          </div>

          <div className="space-y-1">
            <Label htmlFor="shadow-activity">État observé</Label>
            <select
              id="shadow-activity"
              className={selectClass}
              value={activity}
              onChange={event => setActivity(event.target.value as typeof activity)}>
              {Object.entries(ACTIVITY_LABELS).map(([id, label]) => <option key={id} value={id}>
                {label}
              </option>)}
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="shadow-source-kind">Origine de l’information</Label>
            <select
              id="shadow-source-kind"
              className={selectClass}
              value={sourceKind}
              onChange={event => setSourceKind(event.target.value as typeof sourceKind)}>
              <option value="FIELD">Passage terrain</option>
              <option value="DOCUMENT">Document</option>
              <option value="INTERVIEW">Entretien</option>
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="shadow-confidence">Confiance dans le relevé</Label>
            <select
              id="shadow-confidence"
              className={selectClass}
              value={confidence}
              onChange={event => setConfidence(event.target.value as typeof confidence)}>
              <option value="LOW">Faible</option>
              <option value="MEDIUM">Modérée</option>
              <option value="HIGH">Élevée</option>
            </select>
          </div>

        </div>

        <div className="space-y-1">
          <Label htmlFor="shadow-source">Référence de la source</Label>
          <Input
            id="shadow-source"
            required
            minLength={3}
            maxLength={300}
            value={sourceReference}
            onChange={event => setSourceReference(event.target.value)}
            placeholder="Référence du passage, du document ou de l’entretien" />
        </div>

        <div className="space-y-3">

          <div className="flex items-center justify-between">
            <strong className="text-sm">Produits et relevés disponibles</strong>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={products.length === 4}
              onClick={() => setProducts(rows => [...rows, { product: (Object.keys(PRODUCT_LABELS) as (keyof typeof PRODUCT_LABELS)[]).find(key => !rows.some(row => row.product === key)) ?? 'UNKNOWN', priceMillimes: null, volumeMin: null, volumeMax: null, method: 'UNKNOWN' }])}><Plus className="h-4 w-4" />Ajouter un produit</Button>
          </div>

          {products.map((product, index) => <div key={index} className="space-y-3 rounded-lg border bg-muted/20 p-3">

            <div className="flex gap-2">
              <select
                aria-label={`Produit du relevé ${index + 1}`}
                className={selectClass}
                value={product.product}
                onChange={event => changeProduct(index, { product: event.target.value as typeof product.product })}>
                {Object.entries(PRODUCT_LABELS).map(([id, label]) => <option key={id} value={id}>
                  {label}
                </option>)}
              </select>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Retirer le relevé ${index + 1}`}
                onClick={() => setProducts(rows => rows.filter((_, i) => i !== index))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">

              <label className="space-y-1 text-xs">Prix · millimes/L<Input
                aria-label={`Prix du relevé ${index + 1}`}
                type="number"
                min={0}
                step={1}
                value={product.priceMillimes ?? ''}
                onChange={event => changeProduct(index, { priceMillimes: numeric(event.target.value) })}
                placeholder="Non renseigné" /></label>

              <label className="space-y-1 text-xs">Méthode du volume<select
                aria-label={`Méthode du relevé ${index + 1}`}
                className={selectClass}
                value={product.method}
                onChange={event => changeProduct(index, event.target.value === 'UNKNOWN' ? { method: 'UNKNOWN', volumeMin: null, volumeMax: null } : { method: event.target.value as typeof product.method })}>
                <option value="UNKNOWN">Non renseigné</option>
                <option value="OBSERVED">Volume observé</option>
                <option value="ESTIMATED">Estimation</option>
              </select></label>

              <label className="space-y-1 text-xs">Volume bas · L/j<Input
                aria-label={`Volume bas du relevé ${index + 1}`}
                type="number"
                min={0}
                step="any"
                disabled={product.method === 'UNKNOWN'}
                value={product.volumeMin ?? ''}
                onChange={event => changeProduct(index, { volumeMin: numeric(event.target.value) })} /></label>

              <label className="space-y-1 text-xs">Volume haut · L/j<Input
                aria-label={`Volume haut du relevé ${index + 1}`}
                type="number"
                min={0}
                step="any"
                disabled={product.method === 'UNKNOWN'}
                value={product.volumeMax ?? ''}
                onChange={event => changeProduct(index, { volumeMax: numeric(event.target.value) })} /></label>

            </div>

          </div>)}

          <p className="text-xs text-muted-foreground">Les champs disponibles peuvent être complétés progressivement. Pour un volume exact, renseignez la même valeur dans les deux bornes.</p>

        </div>

        <div className="space-y-1">
          <Label htmlFor="shadow-notes">Commentaire facultatif · {notes.length}/300</Label>
          <textarea
            id="shadow-notes"
            className="min-h-20 w-full rounded-md border bg-background p-2 text-sm"
            maxLength={300}
            value={notes}
            onChange={event => setNotes(event.target.value)} />
        </div>

        {error && <p role="alert" className="text-sm text-destructive">
          {error}
        </p>}

        <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t bg-background py-3">
          <Button variant="ghost" disabled={saving} onClick={onClose}>Annuler</Button>
          <Button variant="outline" disabled={saving} onClick={() => void save(false)}>Enregistrer le brouillon</Button>
          {canSubmit && <Button disabled={saving} onClick={() => void save(true)}>
            {saving ? 'Enregistrement…' : 'Enregistrer et soumettre'}
          </Button>}
        </div>

      </div>

    </DialogContent>
  </Dialog>
}
