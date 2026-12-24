"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import type { MissionFollowUp } from "@/lib/missions-v2/platform-followup"

export function PlatformFollowUpCard({ campaignId }: { campaignId: string }) {
  const [data, setData] = useState<MissionFollowUp | null>(null)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const url = `/api/missions/v2/campaigns/${encodeURIComponent(campaignId)}/platform-followup`
  useEffect(() => {
    const controller = new AbortController()
    void fetch(url, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error("Suivi plateforme indisponible.")
      const payload = await response.json()
      if (!controller.signal.aborted) { setData(payload.followUp); setError("") }
    }).catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => controller.abort()
  }, [url, reload])
  async function accept() {
    if (!data || message.trim().length < 5) return
    setSaving(true)
    setError("")
    try {
      const response = await fetch(url, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: data.version, message: message.trim() }),
      })
      const payload = await response.json()
      if (!response.ok) {
        if (response.status === 409) setReload(value => value + 1)
        throw Error(payload.error || "La réponse n’a pas été enregistrée.")
      }
      setData(payload.followUp); setMessage("")
    } catch (error) { setError(error instanceof Error ? error.message : "Suivi plateforme indisponible.") }
    finally { setSaving(false) }
  }
  if (!data && !error) return null

  return <section className="space-y-3 rounded-lg border bg-background p-4" aria-label="Suivi demandé par BLACK BARIL">
    <h3 className="font-semibold">Suivi demandé par BLACK BARIL</h3>
    {data && <>
      <p className="text-xs text-muted-foreground">{{ REQUESTED: "En attente de prise en charge", ACKNOWLEDGED: "Pris en charge", CLOSED: "Suivi clôturé" }[data.state]}</p>
      <p className="whitespace-pre-wrap break-words text-sm">{data.request}</p>
      {data.response && <p className="whitespace-pre-wrap break-words text-sm">Réponse de l’enseigne · {data.response}</p>}
      {data.closing && <p className="whitespace-pre-wrap break-words text-sm">Clôture du suivi · {data.closing}</p>}
      {data.state === "REQUESTED" && <div className="space-y-2">
        <Label htmlFor="mission-followup-response">Réponse à la plateforme</Label>
        <Textarea id="mission-followup-response" value={message} maxLength={500} rows={2} disabled={saving}
          onChange={event => setMessage(event.target.value)} />
        <Button variant="outline" size="sm" onClick={() => void accept()} disabled={saving || message.trim().length < 5}>
          Enregistrer la prise en charge
        </Button>
      </div>}
    </>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </section>
}
