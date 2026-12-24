'use client'

// CarbuScope — éditeur de fiche station (A.4 / C.2.1-C.2.2).
// Deux modes : création (POST, statut « En projet » par défaut, GPS Tunis par défaut)
// et modification (PATCH, envoi des seuls champs modifiés → historique auto).

import { useEffect,useState } from "react"
import {ROAD_REFERENCES,ROAD_RELATIONS,type StationRoadLink} from '@/lib/station-roads'
import { Loader2, Save } from "lucide-react"
import { toast } from "sonner"
import type { StationDTO, StationStatus } from "@/lib/types"
import {stationFieldKnown} from '@/lib/station-source'
import { SERVICE_LABELS } from "@/lib/types"
import { ROLE_LABELS, useAppStore } from "@/store/app-store"
import { SERVICE_ICONS } from "@/components/map/tunisia-map"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { useLieux } from "@/components/territoire/lieux"
import { codeGouvStation } from "@/lib/territoire/station"

const SERVICE_KEYS = Object.keys(SERVICE_ICONS)
const STATUS_VALUES: StationStatus[] = ["UNKNOWN", "ACTIVE", "RENOVATION", "PROJECT", "CLOSED"]

function numOrUndef(raw: string): number | undefined {
  const t = raw.trim().replace(",", ".")
  if (t === "") return undefined
  const v = Number(t)
  return Number.isFinite(v) ? v : NaN
}

function StationFormBody({
  station,
  brandSlug,
  onClose,
  onSaved,
}: {
  station: StationDTO | null
  brandSlug: string
  onClose: () => void
  onSaved: (station: StationDTO, created: boolean) => void
}) {
  const isEdit = station != null
  const role = useAppStore((s) => s.role)

  const [name, setName] = useState(station?.name ?? "")
  const [photoUrl,setPhotoUrl] = useState(station?.photoUrl ?? "")
  const [closureConfirmed,setClosureConfirmed] = useState(false)
  const [address, setAddress] = useState(station?.address ?? "")
  // Lieu choisi dans les listes du référentiel (R4c) ; envoyé sous les noms de l'enseigne, que le serveur reconnaît.
  // La position, quand elle est fiable, garde le dernier mot (règle commune du rattachement).
  const { nom: nomLieu, gouvernorats: listeGouv, delegations: listeDeleg } = useLieux()
  const [gouvernorat, setGouvernorat] = useState(station ? codeGouvStation(station) ?? "" : "TN-11")
  const [delegation, setDelegation] = useState(station?.delegationCode ?? "")
  const [status, setStatus] = useState<StationStatus>(station?.status ?? "PROJECT")
  const [traffic, setTraffic] = useState(station&&stationFieldKnown(station,'traffic') ? String(station.traffic) : "")
  const [open24, setOpen24] = useState(station?.open24 ?? false)
  const [open7j, setOpen7j] = useState(station?.open7j ?? false)
  const [services, setServices] = useState<string[]>(station?.services ?? [])
  const [lat, setLat] = useState(station ? String(station.lat) : "36.8")
  const [lng, setLng] = useState(station ? String(station.lng) : "10.18")
  const [saving, setSaving] = useState(false)
  const [roadLinks,setRoadLinks]=useState<StationRoadLink[]>(station?.roadLinks??[])
  const [roadReferences,setRoadReferences]=useState<string[]>([...ROAD_REFERENCES])
  useEffect(()=>{const ctrl=new AbortController();fetch('/api/tenant/road-references',{signal:ctrl.signal}).then(async r=>{if(!r.ok)throw Error('Référentiel routier indisponible.');return r.json()}).then(data=>setRoadReferences(data.references)).catch(e=>{if(e.name!=='AbortError')toast.error(e.message)});return()=>ctrl.abort()},[])

  const toggleService = (slug: string, checked: boolean) => {
    setServices((prev) => (checked ? [...prev, slug] : prev.filter((s) => s !== slug)))
  }

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (saving) return
    const trimmedName = name.trim()
    if (!trimmedName) {
      toast.error("Le nom de la station est obligatoire.")
      return
    }
    if(photoUrl.trim() !== (station?.photoUrl ?? '') && photoUrl.trim() && !/^https?:\/\//i.test(photoUrl.trim())){toast.error('La photo doit être une URL HTTP ou HTTPS.');return}
    if(isEdit && status==='CLOSED' && station?.status!=='CLOSED' && !closureConfirmed){toast.error('Confirmez la fermeture avant de continuer.');return}
    const trafficNum = numOrUndef(traffic)
    if (trafficNum !== undefined && Number.isNaN(trafficNum)) {
      toast.error("Le trafic captif doit être un nombre (véhicules/jour).")
      return
    }
    if (trafficNum !== undefined && trafficNum < 0) {
      toast.error("Le trafic captif ne peut pas être négatif.")
      return
    }

    let body: Record<string, unknown>
    const latitude=numOrUndef(lat),longitude=numOrUndef(lng)
    if(latitude===undefined||!Number.isFinite(latitude)||latitude<30||latitude>38||longitude===undefined||!Number.isFinite(longitude)||longitude<7||longitude>13){toast.error('Coordonnées invalides pour une station en Tunisie.');return}
    if (isEdit && station) {
      const diff: Record<string, unknown> = {}
      if(latitude!==station.lat)diff.lat=latitude
      if(longitude!==station.lng)diff.lng=longitude
      if(JSON.stringify(roadLinks)!==JSON.stringify(station.roadLinks??[]))diff.roadLinks=roadLinks
      if(photoUrl.trim() !== (station.photoUrl??"")) diff.photoUrl=photoUrl.trim()
      if (trimmedName !== station.name) diff.name = trimmedName
      if (address.trim() !== station.address) diff.address = address.trim()
      if (gouvernorat !== (codeGouvStation(station) ?? "") || delegation !== (station.delegationCode ?? "")) { diff.gouvernorat = nomLieu(gouvernorat); diff.delegation = nomLieu(delegation) }
      if (status !== station.status) diff.status = status
      if (trafficNum !== undefined && (trafficNum !== station.traffic||!stationFieldKnown(station,'traffic'))) diff.traffic = trafficNum
      if (open24 !== station.open24) diff.open24 = open24
      if (open7j !== station.open7j) diff.open7j = open7j
      const sameServices = station.services.length === services.length && station.services.every((x) => services.includes(x))
      if (!sameServices) diff.services = services
      body = { ...diff,expectedVersion:station.editVersion, verifiedBy: ROLE_LABELS[role] ?? "Portail enseigne" }
    } else {
      const latNum = numOrUndef(lat)
      const lngNum = numOrUndef(lng)
      if (latNum === undefined || Number.isNaN(latNum) || latNum < 30 || latNum > 38) {
        toast.error("Latitude invalide — la Tunisie se situe entre 30 et 38 degrés Nord.")
        return
      }
      if (lngNum === undefined || Number.isNaN(lngNum) || lngNum < 7 || lngNum > 13) {
        toast.error("Longitude invalide — la Tunisie se situe entre 7 et 13 degrés Est.")
        return
      }
      body = {
        name: trimmedName,
        roadLinks,
        photoUrl:photoUrl.trim() || null,
        brandSlug,
        gouvernorat: nomLieu(gouvernorat),
        delegation: nomLieu(delegation),
        address: address.trim(),
        lat: latNum,
        lng: lngNum,
        status,
        ...(trafficNum !== undefined && !Number.isNaN(trafficNum) ? { traffic: trafficNum } : {}),
        open24,
        open7j,
        services,
      }
    }

    setSaving(true)
    try {
      const res = await fetch(isEdit ? `/api/stations/${station?.id}` : "/api/stations", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      if (!res.ok) {
        const errJson: unknown = await res.json().catch(() => null)
        const msg = errJson && typeof errJson === "object" && "error" in errJson && typeof errJson.error === "string"
          ? errJson.error
          : `Erreur ${res.status}`
        throw new Error(msg)
      }
      const json = (await res.json()) as { station: StationDTO }
      toast.success(isEdit ? "Fiche mise à jour" : "Station ajoutée au réseau", {
        description: `${json.station.name} · ${json.station.code}`,
      })
      onSaved(json.station, !isEdit)
      onClose()
    } catch (err) {
      toast.error(isEdit ? "Échec de la mise à jour" : "Échec de la création", {
        description: err instanceof Error ? err.message : "Erreur inconnue",
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="st-name">Nom commercial *</Label>
          <Input
            id="st-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex. Agil Soukra"
            required
            maxLength={120}
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="st-address">Adresse</Label>
          <Input
            id="st-address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Route, repère, commune…"
            maxLength={200}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="st-gov">Gouvernorat</Label>
          <Select value={gouvernorat} onValueChange={v => { setGouvernorat(v); setDelegation("") }}>
            <SelectTrigger id="st-gov" className="w-full">
              <SelectValue placeholder="Sélectionner un gouvernorat" />
            </SelectTrigger>
            <SelectContent className="max-h-72">
              {listeGouv.map((g) => (
                <SelectItem key={g.code} value={g.code}>{g.nom}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="st-deleg">Délégation</Label>
          <Select value={delegation || "__aucune"} onValueChange={v => setDelegation(v === "__aucune" ? "" : v)} disabled={!gouvernorat}>
            <SelectTrigger id="st-deleg" className="w-full"><SelectValue placeholder="Sélectionner une délégation" /></SelectTrigger>
            <SelectContent className="max-h-72">
              <SelectItem value="__aucune">À établir</SelectItem>
              {listeDeleg(gouvernorat).map((d) => <SelectItem key={d.code} value={d.code}>{d.nom}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="st-status">Statut</Label>
          <Select value={status} onValueChange={(v) => setStatus(v as StationStatus)}>
            <SelectTrigger id="st-status" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_VALUES.map((st) => (
                <SelectItem key={st} value={st}>
                  {st === "ACTIVE" ? "Active" : st === "RENOVATION" ? "En rénovation" : st === "PROJECT" ? "En projet" : "Fermée"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="st-traffic">Trafic captif (véh./jour)</Label>
          <Input
            id="st-traffic"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={traffic}
            onChange={(e) => setTraffic(e.target.value)}
            placeholder="Ex. 1800"
            className="tabular-nums"
          />
        </div>

        {(
          <>
            <div className="space-y-1.5">
              <Label htmlFor="st-lat">Latitude</Label>
              <Input
                id="st-lat"
                type="number"
                step="any"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-lng">Longitude</Label>
              <Input
                id="st-lng"
                type="number"
                step="any"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                className="tabular-nums"
              />
            </div>
            <p className="text-[11px] text-muted-foreground sm:col-span-2">
              {isEdit?'Une correction des coordonnées déplace la station dans votre espace et sera historisée.':'Coordonnées initiales : Tunis (36,8 — 10,18). Renseignez la position réelle de la station.'}
            </p>
          </>
        )}
      </div>

      <fieldset className="bb-road-editor"><legend>Rattachement au réseau routier</legend><p>Références de travail sélectionnées · associations à confirmer sur le terrain, sans déduction automatique.</p><div>{roadReferences.map(code=>{const link=roadLinks.find(row=>row.code===code);return <div className="bb-road-option" key={code}><label><Checkbox checked={Boolean(link)} onCheckedChange={checked=>setRoadLinks(rows=>checked?[...rows,{code,relation:'NEARBY'}]:rows.filter(row=>row.code!==code))}/>{code}</label>{link&&<select aria-label={`Relation avec ${code}`} value={link.relation} onChange={event=>setRoadLinks(rows=>rows.map(row=>row.code===code?{...row,relation:event.target.value as StationRoadLink['relation']}:row))}>{Object.entries(ROAD_RELATIONS).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>}</div>})}</div></fieldset>
      {/* Horaires */}
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
          <div className="min-w-0">
            <p className="text-sm font-medium">Ouverte 24h/24</p>
            <p className="text-[11px] text-muted-foreground">Service continu jour et nuit</p>
          </div>
          <Switch checked={open24} onCheckedChange={setOpen24} aria-label="Ouverte 24h/24" />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
          <div className="min-w-0">
            <p className="text-sm font-medium">Ouverte 7j/7</p>
            <p className="text-[11px] text-muted-foreground">Ouverture dominicale</p>
          </div>
          <Switch checked={open7j} onCheckedChange={setOpen7j} aria-label="Ouverte 7j/7" />
        </div>
      </div>

      {/* Services (C.2.2 : cocher/décocher les services disponibles) */}
      <div className="space-y-1.5">
        <Label>Services disponibles ({services.length}/{SERVICE_KEYS.length})</Label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {SERVICE_KEYS.map((slug) => {
            const Icon = SERVICE_ICONS[slug]
            const checked = services.includes(slug)
            return (
              <label
                key={slug}
                className={cn(
                  "flex cursor-pointer select-none items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors hover:bg-muted/50",
                  checked && "border-primary/40 bg-primary/5 text-primary"
                )}
              >
                <Checkbox
                  checked={checked}
                  onCheckedChange={(c) => toggleService(slug, c === true)}
                  aria-label={SERVICE_LABELS[slug] ?? slug}
                />
                {Icon ? <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden /> : null}
                <span className="truncate">{SERVICE_LABELS[slug] ?? slug}</span>
              </label>
            )
          })}
        </div>
      </div>

      <div className="space-y-1.5"><Label htmlFor="st-photo">Photo de la station (URL)</Label><Input id="st-photo" type="text" inputMode="url" value={photoUrl} onChange={e=>setPhotoUrl(e.target.value)} placeholder="https://…"/><p className="text-xs text-muted-foreground">Utilisez une photo correspondant réellement à cette station.</p></div>
      {isEdit && status==='CLOSED' && station?.status!=='CLOSED' && <label className="flex items-start gap-2 rounded border p-3 text-sm"><Checkbox checked={closureConfirmed} onCheckedChange={value=>setClosureConfirmed(value===true)}/>Je confirme la fermeture de cette station ; cette modification sera enregistrée dans son historique.</label>}
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" size="sm" disabled={saving} onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" size="sm" className="gap-1.5" disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
          {isEdit ? "Enregistrer les modifications" : "Créer la station"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function StationFormDialog({
  open,
  station,
  brandSlug,
  onClose,
  onSaved,
}: {
  open: boolean
  station: StationDTO | null
  brandSlug: string
  onClose: () => void
  onSaved: (station: StationDTO, created: boolean) => void
}) {
  const isPlatform = useAppStore(s=>s.session?.role==='SUPER_ADMIN')
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="bb-station-edit-modal max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{station ? "Modifier la fiche station" : "Ajouter une station"}</DialogTitle>
          <DialogDescription>
            {station
              ? `${station.name} · ${station.code} — ${isPlatform?'modification du socle commun partagé par les enseignes.':'modifications privées à votre enseigne, tracées dans son historique.'}`
              : `${isPlatform?'Nouvelle référence commune':'Nouvelle station privée de votre espace'} · ${brandSlug} — enregistrement avec traçabilité.`}
          </DialogDescription>
        </DialogHeader>
        {open && (
          <StationFormBody station={station} brandSlug={brandSlug} onClose={onClose} onSaved={onSaved} />
        )}
      </DialogContent>
    </Dialog>
  )
}
