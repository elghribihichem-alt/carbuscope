'use client'

import { useMemo } from "react"
import { Banknote } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as RTooltip } from "recharts"
import { fmtDT } from "@/lib/saas"
import { AXIS_STYLE, GRID_STROKE, tooltipStyle } from "@/lib/chart"

const FMT_MOIS = new Intl.DateTimeFormat("fr-FR", { month: "short", year: "2-digit" })

/** « 2026-04 » → « avr. 26 ». */
function moisCourt(mois: string): string {
  const [y, m] = mois.split("-").map(Number)
  return FMT_MOIS.format(new Date(y, m - 1, 1))
}

/** « 6 630 » (axe Y compact, milliers DT). */
const fmtAxe = (v: number): string => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(v)

export function SaOverviewMrr({ history }: { history: { mois: string; mrr: number }[] }) {
  const data = useMemo(
    () => history.map(h => ({ mois: moisCourt(h.mois), mrr: h.mrr })),
    [history],
  )

  const courant = history.at(-1)?.mrr ?? 0

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
          <span className="flex items-center gap-2">
            <Banknote className="h-4 w-4 text-teal-700 dark:text-teal-400" aria-hidden />
            MRR reconstitué · 6 mois
          </span>
          <span className="flex items-center gap-2">
            <span className="text-sm font-bold tabular-nums" aria-label={`MRR courant ${fmtDT(courant)}`}>
              {fmtDT(courant)}
            </span>
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {data.length < 2 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Série indisponible.
          </p>
        ) : (
          <div className="h-40 w-full" role="img" aria-label={`Courbe du MRR sur six mois, actuellement ${fmtDT(courant)} par mois`}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="saMrrFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--c-brown)" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="var(--c-brown)" stopOpacity={0.08} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={GRID_STROKE} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="mois"
                  tick={{ ...AXIS_STYLE.tick, fontSize: 10 }}
                  stroke={AXIS_STYLE.stroke}
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                />
                <YAxis
                  tick={{ ...AXIS_STYLE.tick, fontSize: 10 }}
                  stroke={AXIS_STYLE.stroke}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                  tickFormatter={fmtAxe}
                />
                <RTooltip
                  contentStyle={tooltipStyle()}
                  cursor={{ stroke: "var(--c-brown)", strokeOpacity: 0.35 }}
                  formatter={(value: number | string) => [fmtDT(Number(value)), "MRR"]}
                  labelFormatter={(label: string) => `Mois : ${label}`}
                />
                <Area
                  dataKey="mrr"
                  name="MRR"
                  stroke="var(--c-brown)"
                  strokeWidth={2}
                  fill="url(#saMrrFill)"
                  isAnimationActive={false}
                  dot={{ r: 2.5, fill: "var(--c-brown)", strokeWidth: 0 }}
                  activeDot={{ r: 4, fill: "var(--c-brown-hover)", strokeWidth: 0 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
        <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
          Estimation fondée sur les contrats encore actifs, leurs dates de début et leurs tarifs actuels. Les changements passés de tarif ou de statut peuvent modifier la lecture.
        </p>
      </CardContent>
    </Card>
  )
}
