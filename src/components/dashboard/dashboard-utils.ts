// CarbuScope — Helpers du tableau de bord (module A.2)
// Dates françaises et tri des alertes par priorité.

import type { AlertDTO } from "@/lib/types"

const rtf = new Intl.RelativeTimeFormat("fr", { numeric: "auto" })

/** Date relative courte en français : « il y a 3 jours », « à l'instant »… */
export function relativeDate(iso: string): string {
  const t = Date.now() - new Date(iso).getTime()
  if (Number.isNaN(t)) return ""
  const min = Math.round(t / 60_000)
  if (min < 1) return "à l'instant"
  if (min < 60) return rtf.format(-min, "minute")
  const h = Math.round(min / 60)
  if (h < 24) return rtf.format(-h, "hour")
  const d = Math.round(h / 24)
  if (d < 31) return rtf.format(-d, "day")
  const m = Math.round(d / 30)
  if (m < 12) return rtf.format(-m, "month")
  return rtf.format(-Math.round(m / 12), "year")
}

const SEV_ORDER: Record<string, number> = { CRITICAL: 0, MEDIUM: 1, INFO: 2 }

/** Tri par priorité (critique > moyen > info) puis date décroissante. */
export function sortByPriority(alerts: AlertDTO[]): AlertDTO[] {
  return [...alerts].sort((a, b) => {
    const s = (SEV_ORDER[a.severity] ?? 9) - (SEV_ORDER[b.severity] ?? 9)
    if (s !== 0) return s
    return new Date(b.date).getTime() - new Date(a.date).getTime()
  })
}
