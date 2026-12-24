"use client"

import { useEffect, useState } from "react"
import { Activity, RefreshCw } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { SaOverviewSante } from "./sa-overview-sante"
import { SaSauvegardes } from "./sa-sauvegardes"
import { SaReferenceQuality } from "./sa-reference-quality"

const statusLabel = {
  OK: "Exécution vérifiée",
  ECHEC: "Dernière exécution en échec",
  EN_RETARD: "Exécution en retard",
  NON_OBSERVEE: "Aucune exécution observée",
  INDISPONIBLE: "Indisponible",
}

interface Operation {
  id: string
  label: string
  status: keyof typeof statusLabel
  lastRun: string | null
  periodHours: number
  durationMs: number | null
  detail?: string
}

const dateTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Tunis" })

function PostgresJobs() {
  const [jobs, setJobs] = useState<Operation[] | null>(null)
  const [error, setError] = useState(false)
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void fetch("/api/super/jobs", { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw Error("Supervision indisponible")
        return response.json()
      })
      .then(data => { setJobs(data.jobs); setError(false) })
      .catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [refresh])

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Activity className="h-4 w-4 text-teal-700" aria-hidden /> Tâches PostgreSQL
          <Button variant="ghost" size="icon" onClick={() => setRefresh(value => value + 1)}
            className="ml-auto h-7 w-7" aria-label="Actualiser les tâches PostgreSQL">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          </Button>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {error ? <p role="status" className="text-sm text-destructive">Le journal des tâches est indisponible.</p>
          : jobs === null ? <p role="status" className="text-sm text-muted-foreground">Chargement des tâches…</p>
            : <ul className="space-y-2">
              {jobs.map(job => (
                <li key={job.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold">{job.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {job.lastRun ? dateTime.format(new Date(job.lastRun)) + " · Tunis" : "Aucun relevé horodaté"}
                      {job.durationMs !== null && ` · ${(job.durationMs / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s`}
                    </p>
                    <p className="text-xs text-muted-foreground">Alerte après {job.periodHours} h sans exécution.</p>
                    {job.detail && <p className="text-xs text-muted-foreground">{job.detail}</p>}
                  </div>
                  <Badge variant={job.status === "ECHEC" || job.status === "EN_RETARD" ? "destructive" : "outline"}>
                    {statusLabel[job.status]}
                  </Badge>
                </li>
              ))}
            </ul>}
      </CardContent>
    </Card>
  )
}

export function SaSupervision() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <SaOverviewSante detailed />
        <PostgresJobs />
      </div>
      <SaReferenceQuality />
      <SaSauvegardes />
    </div>
  )
}
