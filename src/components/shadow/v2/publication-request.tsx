"use client"

import { useState } from "react"
import { Globe } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { ShadowObservation, ShadowWorkspace } from "@/lib/shadow-v2/contracts"
import { shadowRequest } from "./forms"

type Summary = NonNullable<ShadowWorkspace["publicationByObservation"]>[string]
type Preview = { label: string; lat: number; lng: number; location: { governorates: { name: string }[]; delegations: { name: string }[] } }
const labels: Record<Summary["state"], string> = {
  SUBMITTED: "Demande en cours d’examen", PUBLISHED: "Point publié au niveau national",
  DECLINED: "Publication refusée", WITHDRAWN: "Point retiré du registre national",
}

export function ShadowPublicationRequest({ observation, publication, canPropose, onProposed }: {
  observation: ShadowObservation; publication?: Summary; canPropose: boolean; onProposed: () => void;
}) {
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState(false)
  const [consent, setConsent] = useState(false)
  const url = "/api/shadow/v2/publications"
  const input = { observationId: observation.id, version: observation.version }

  async function open() {
    setBusy(true)
    setConsent(false)
    try {
      const query = new URLSearchParams({ observationId: input.observationId, version: String(input.version) })
      const response = await fetch(url + "?" + query, { cache: "no-store" })
      const body = await response.json()
      if (!response.ok) throw Error(body.error || "Aperçu indisponible.")
      setPreview(body)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Aperçu indisponible.")
    } finally { setBusy(false) }
  }

  async function send() {
    if (!preview || !consent) return
    setBusy(true)
    try {
      await shadowRequest(url, "POST", { ...input, consent: true })
      setPreview(null)
      toast.success("Proposition transmise à la plateforme")
      onProposed()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Proposition indisponible.")
    } finally { setBusy(false) }
  }
  if (publication) return <p className="text-xs text-muted-foreground">
    {labels[publication.state]}{publication.reason ? ` · ${publication.reason}` : ""}
  </p>
  if (!canPropose || observation.status !== "VALIDATED") return null

  return <>
    <Button variant="outline" size="sm" disabled={busy} onClick={() => void open()}>
      <Globe className="h-3.5 w-3.5" aria-hidden /> Proposer la publication nationale
    </Button>
    <Dialog open={!!preview} onOpenChange={open => { if (!open && !busy) setPreview(null) }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Aperçu de la référence nationale</DialogTitle>
          <DialogDescription>La plateforme examinera le constat avant de rendre ce point visible aux enseignes habilitées.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1 rounded-md border p-3 text-sm">
          <p className="font-semibold">{preview?.label}</p>
          <p>{[...(preview?.location.governorates ?? []), ...(preview?.location.delegations ?? [])].map(area => area.name).join(" · ")}</p>
          {preview && <p>Position · {preview.lat}, {preview.lng}</p>}
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={consent} disabled={busy} onChange={event => setConsent(event.target.checked)} />
          <span>J’autorise le partage de cette position et de cette typologie après examen. Le constat complet est réservé à mon enseigne et à la plateforme chargée de la décision.</span>
        </label>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => setPreview(null)}>Annuler</Button>
          <Button disabled={!consent || busy} onClick={() => void send()}>Transmettre la proposition</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>
}
