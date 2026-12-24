'use client'

import { nomGouvStation, nomDelegStation } from '@/lib/territoire/station'
import {stationTrafficLabel} from '@/lib/station-source'
import {StationSituation} from './station-situation'
import {positionApprochee} from '@/lib/proximite-stations'
import {StationSourceInfo} from './station-source-info'
import {StationAdministrativeArea} from './station-administrative-area'
import dynamic from 'next/dynamic'
import {BrandLogo} from '@/components/shell/brand-logo'
import {Images} from 'lucide-react'
import {StationClasse} from './station-classe'
import {detailClasse,libelleClasse} from '@/lib/station-classification'
import {canManageStation} from '@/lib/station-permissions'

// CarbuScope — fiche station complète (A.4 / A.3.3) : identité, photo, services,
// avis récents, historique des modifications et concurrents à proximité.

import { useEffect, useRef, useState } from "react"
import {
  ArrowRight, Clock, Fuel, GitCompareArrows, History, Loader2, MapPin, MessageSquare,
  MessageSquareReply, Pencil, ShieldCheck, Star,
} from "lucide-react"
import type { ReviewDTO, StationDTO, StationDetail } from "@/lib/types"
import { useAppStore } from "@/store/app-store"
import { num } from "@/lib/chart"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { StatusBadge } from "@/components/shell/badges"
import { ServiceChips } from "./service-chip"
import { FIELD_LABELS, formatDateFr } from "./station-utils"

const StationMiniMap=dynamic(()=>import('./station-mini-map'),{ssr:false,loading:()=> <div className="bb-mini-map-loading" role="status">Chargement de la carte…</div>})

function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`Note ${rating.toFixed(1).replace(".", ",")} sur 5`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          key={i}
          className={cn("h-3.5 w-3.5", i < Math.round(rating) ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")}
          aria-hidden
        />
      ))}
    </span>
  )
}

function SectionTitle({ icon: Icon, children }: { icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {children}
    </p>
  )
}

function ReviewRow({ review }: { review: ReviewDTO }) {
  // T53-T3 : la réponse officielle de l'enseigne (replyText, C.2.6+) est servie par
  // /api/stations/[id] — on la restitue ici (même pattern émeraude que « Avis & réputation »).
  return (
    <div className="rounded-lg border bg-muted/20 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <p className="text-xs font-semibold">{review.author}</p>
        <div className="flex items-center gap-1.5">
          {review.replyText && (
            <Badge variant="outline" className="border-emerald-300 bg-emerald-50 text-[10px] text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-400">
              <MessageSquareReply className="h-3 w-3" aria-hidden /> Répondu
            </Badge>
          )}
          <Stars rating={review.rating} />
        </div>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{review.comment}</p>
      <p className="mt-1 text-[10px] text-muted-foreground/70">{formatDateFr(review.createdAt)}</p>
      {review.replyText && (
        <div className="mt-2 rounded-lg border-l-2 border-emerald-500 bg-emerald-50/60 px-2.5 py-2 dark:bg-emerald-950/40">
          <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
            <MessageSquareReply className="h-3 w-3 shrink-0" aria-hidden />
            <span className="truncate">Réponse officielle{review.repliedBy ? ` · ${review.repliedBy}` : ""}</span>
            {review.repliedAt && (
              <span className="font-normal text-emerald-700/70 dark:text-emerald-400/70" title={formatDateFr(review.repliedAt)}>
                · {formatDateFr(review.repliedAt)}
              </span>
            )}
          </p>
          <p className="mt-1 text-xs leading-relaxed">{review.replyText}</p>
        </div>
      )}
    </div>
  )
}

export function StationDetailDialog({
  stationId,
  onClose,
  onEdit,
  onLocate,
  onCompare,
  isStationPinned,
  presentation = "dialog",
}: {
  stationId: string | null
  onClose: () => void
  onEdit: (station: StationDTO) => void
  onLocate: (code: string) => void
  /** Comparateur : épingle/déépingle la station courante ou une voisine (facultatif) */
  onCompare?: (station: StationDTO) => void
  /** Prédicat d'état épinglé — adapté à la clé du comparateur parent (code ou id) */
  isStationPinned?: (station: StationDTO) => boolean
  presentation?: "dialog" | "drawer"
}) {
  const session = useAppStore(s=>s.session)
  const myBrand = useAppStore((s) => s.brandSlug)
  const returnFocus = useRef<HTMLElement | null>(null)
  const [photoFor,setPhotoFor]=useState<string|null>(null)
  const [classeDe,setClasseDe]=useState<StationDTO|null>(null),[revision,setRevision]=useState(0)
  const [loaded, setLoaded] = useState<{ key: string; data: StationDetail } | null>(null)
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null)

  useEffect(() => {
    if (!stationId) return
    const ctrl = new AbortController()
    fetch(`/api/stations/${encodeURIComponent(stationId)}`, { signal: ctrl.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`Erreur ${res.status}`)
        return res.json() as Promise<StationDetail>
      })
      .then((data) => {
        setLoaded({ key: stationId, data })
        setFailed(null)
      })
      .catch((e: unknown) => {
        if (e instanceof Error && e.name === "AbortError") return
        setFailed({ key: stationId, message: e instanceof Error ? e.message : "Erreur inconnue" })
      })
    return () => ctrl.abort()
  }, [stationId,revision])

  const open = stationId != null
  const detail = open && loaded?.key === stationId ? loaded.data : null
  const errorMsg = open && failed?.key === stationId ? failed.message : null
  const s = detail?.station ?? null

  return (
    <><Dialog open={open} onOpenChange={(o) => { if (!o) {setPhotoFor(null);onClose()} }}>
      <DialogContent
        data-bb-drawer={presentation === "drawer" ? "true" : undefined}
        style={presentation === "drawer" ? { translate: "0 0" } : undefined}
        onOpenAutoFocus={() => {
          if (presentation === "drawer") returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
        }}
        onCloseAutoFocus={event => {
          if (presentation === "drawer" && returnFocus.current?.isConnected) {
            event.preventDefault()
            returnFocus.current.focus()
          }
        }}
        className="max-h-[88vh] overflow-y-auto sm:max-w-3xl"
      >
        {errorMsg ? (
          <div className="py-8 text-center">
            <DialogTitle className="sr-only">Fiche indisponible</DialogTitle>
            <DialogDescription className="sr-only">Erreur de chargement de la fiche station</DialogDescription>
            <p className="font-semibold text-red-600 dark:text-red-400">Fiche indisponible</p>
            <p className="mt-1 text-sm text-muted-foreground">{errorMsg}</p>
          </div>
        ) : !s ? (
          <div className="flex flex-col items-center gap-3 py-14 text-muted-foreground">
            <DialogTitle className="sr-only">Chargement de la fiche station</DialogTitle>
            <DialogDescription className="sr-only">Chargement en cours des informations de la station</DialogDescription>
            <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
            <p className="text-sm">Chargement de la fiche station…</p>
          </div>
        ) : (
          <>
           <DialogHeader className="bb-station-detail-heading">
              <DialogTitle className="bb-station-title"><BrandLogo slug={s.brandSlug} name={s.brandName} decorative/><span className="bb-detail-reference">{s.code}</span><span className="bb-detail-name">{s.name}</span><Badge variant="outline" title={detailClasse(s)}>{libelleClasse(s)}</Badge></DialogTitle>
              <DialogDescription className="bb-detail-territory">{detail?.district??'District non renseigné'} <span aria-hidden>/</span> {nomGouvStation(s)} <span aria-hidden>/</span> {nomDelegStation(s)||'Délégation non renseignée'}</DialogDescription>
            </DialogHeader>
            <div className="bb-detail-body space-y-4">
              <div className="bb-station-summary">
                <StationSourceInfo station={s}/>
                <p className="bb-detail-address"><MapPin aria-hidden/>{s.address||'Adresse non renseignée'}</p>
                <StationSituation station={s}/>
                <div className="bb-detail-facts"><div className="bb-detail-indicators"><StatusBadge status={s.status}/><span>{stationTrafficLabel(s)}</span><span><Star aria-hidden/>{s.reviewsCount?`${s.rating.toFixed(1).replace('.',',')} · ${s.reviewsCount} avis`:'Aucun avis collecté'}</span>{s.open24&&<span>24h/24</span>}{s.open7j&&<span>7j/7</span>}</div><div className="bb-detail-verification"><span><ShieldCheck aria-hidden/>Vérification {formatDateFr(s.lastVerified)}</span><span>Source : {s.verifiedBy||'Non renseignée'}</span></div></div>
                <div className="bb-detail-services"><strong>Services ({s.services.length})</strong><ServiceChips services={s.services} max={99} showLabels className="max-w-none"/></div>
                <div className="bb-detail-photo-access">{s.photoUrl?<Button variant="outline" size="sm" className="gap-2" onClick={()=>setPhotoFor(s.id)}><Images className="h-4 w-4" aria-hidden/>Photos (1)</Button>:<span>Photo non renseignée</span>}</div>
              </div>
              <div className="bb-detail-location-grid">
                <section className="bb-detail-map-panel rounded-xl border p-3"><SectionTitle icon={MapPin}>Localisation</SectionTitle><StationMiniMap key={s.id} station={s} nearby={detail?.nearby.slice(0,6)??[]}/><StationAdministrativeArea lat={s.lat} lng={s.lng}/><p className="bb-detail-coordinates">{s.lat.toFixed(5)}° N · {s.lng.toFixed(5)}° E</p></section>
                <section className="rounded-xl border p-3"><SectionTitle icon={MapPin}>Les six stations les plus proches</SectionTitle><div className="bb-detail-nearby-list">{detail?.nearby.slice(0,6).map(n=><div key={n.id} className="bb-detail-nearby-row"><button type="button" onClick={()=>onLocate(n.code)} title={`Voir ${n.name} sur la carte`}><BrandLogo slug={n.brandSlug} name={n.brandName} decorative/><span><strong>{n.name}</strong><small>{n.brandName}{n.brandSlug===myBrand?' · mon réseau':''}</small></span><b>{n.distanceKm<1?`${Math.round(n.distanceKm*1000)} m`:`${n.distanceKm.toFixed(1).replace('.',',')} km`}</b></button>{onCompare&&<button type="button" className="bb-nearby-compare" onClick={()=>onCompare(n)} aria-label={isStationPinned?.(n)?`Retirer ${n.name} du comparateur`:`Comparer ${n.name}`} aria-pressed={isStationPinned?.(n)??false}><GitCompareArrows className="h-4 w-4" aria-hidden/></button>}</div>)}{!detail?.nearby.length&&<p className="text-xs text-muted-foreground">{positionApprochee(s)?'Position à relever : aucune distance n’est calculée depuis cette station.':'Aucune station recensée dans un rayon de 40 km.'}</p>}</div><StationAdministrativeArea lat={s.lat} lng={s.lng}/><p className="bb-detail-coordinates">Stations recensées hors fermetures et projets · rayon de 40 km · distance à vol d’oiseau</p></section>
              </div>

              {/* Avis récents + historique */}
              <div className="grid gap-3 lg:grid-cols-2">
                <section className="rounded-xl border p-3">
                  <SectionTitle icon={MessageSquare}>Avis clients ({s.reviewsCount})</SectionTitle>
                  {detail?.reviewsVisibility==='AGGREGATED'?<p className="text-xs text-muted-foreground">Seuls la note globale et le nombre d’avis sont visibles. Le partage des avis détaillés de cette enseigne n’est pas activé.</p>:detail && detail.reviews.length > 0 ? (
                    <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                      {detail.reviews.slice(0, 6).map((r) => <ReviewRow key={r.id} review={r} />)}
                      {detail.reviews.length > 6 && (
                        <p className="pt-1 text-[10px] text-muted-foreground">
                          6 avis affichés sur {detail.reviews.length} — voir l&apos;onglet « Avis &amp; réputation » pour le flux complet.
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs italic text-muted-foreground">Aucun avis pour cette station.</p>
                  )}
                </section>

                <section className="rounded-xl border p-3">
                  <SectionTitle icon={History}>Historique des modifications</SectionTitle>
                  {detail && detail.history.length > 0 ? (
                    <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
                      {detail.history.map((h) => (
                        <div key={h.id} className="text-xs">
                          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                            <span className="font-semibold">{FIELD_LABELS[h.field] ?? h.field}</span>
                            <span className="text-muted-foreground/70 line-through">{h.oldValue || "—"}</span>
                            <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground/60" aria-hidden />
                            <span className="font-medium">{h.newValue || "—"}</span>
                          </div>
                          <p className="mt-0.5 text-[10px] text-muted-foreground">
                            {h.author || "—"} · {formatDateFr(h.createdAt)} {h.source ? `· ${h.source}` : ""}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs italic text-muted-foreground">Aucune modification enregistrée.</p>
                  )}
                </section>
              </div>

            </div>

            <DialogFooter className="gap-2 sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => onLocate(s.code)}>
                  <MapPin className="h-4 w-4" aria-hidden />
                  Voir sur la carte
                </Button>
                {onCompare && (
                  <Button
                    variant="outline"
                    size="sm"
                    className={cn(
                      "gap-1.5",
                      isStationPinned?.(s)
                        ? "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 hover:text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-400 dark:hover:bg-emerald-900"
                        : ""
                    )}
                    onClick={() => onCompare(s)}
                    aria-pressed={isStationPinned?.(s) ?? false}
                  >
                    <GitCompareArrows className="h-4 w-4" aria-hidden />
                    {isStationPinned?.(s) ? "Retirer du comparateur" : "Comparer"}
                  </Button>
                )}
              </div>
              {session?.tenantId && <Button size="sm" variant="outline" onClick={()=>setClasseDe(s)}>Voir la classe</Button>}
              {canManageStation(session,s.brandSlug) && <Button size="sm" className="gap-1.5" onClick={() => onEdit(s)}>
                <Pencil className="h-4 w-4" aria-hidden />
                Modifier la fiche
              </Button>}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
    <StationClasse key={classeDe?.id} station={classeDe} onClose={()=>setClasseDe(null)} onSaved={()=>{setRevision(r=>r+1);window.dispatchEvent(new Event('black-baril-stations-changed'))}}/>
    <Dialog open={photoFor===stationId&&open&&Boolean(s?.photoUrl)} onOpenChange={value=>setPhotoFor(value?stationId:null)}><DialogContent className="bb-photo-gallery sm:max-w-4xl"><DialogHeader><DialogTitle>Photo de {s?.name}</DialogTitle><DialogDescription>Photographie disponible dans la fiche de cette station.</DialogDescription></DialogHeader>{s?.photoUrl&&<img src={s.photoUrl} alt={`Photo de la station ${s.name}`} className="max-h-[70dvh] w-full object-contain"/>}</DialogContent></Dialog></>
  )
}
