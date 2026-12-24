import type { Prisma, PrismaClient } from "@prisma/client"
import { z } from "zod"
import pilot from "@/data/road-traffic-kairouan.json"
import { DIRECTIONS, MEASURE_TYPES, ROAD_CLASSES, ZONE_TYPES, trafficLinkInput, trafficSegmentInput, trafficZoneInput } from "@/lib/road-traffic"
import { NOM_GOUVERNORAT_DEFAUT, codeGouvernorat } from "@/lib/territoire/gouvernorats"

const types = { segments: "TRAFFIC_SEGMENT", zones: "TRAFFIC_ZONE", links: "TRAFFIC_STATION_LINK" } as const
const entityType = "TRAFFIC_QUALITY_REVIEW"
export const trafficRegisters = ["segments", "zones", "links"] as const
type Register = typeof trafficRegisters[number]
const status = z.enum(["CHECKED", "NEEDS_REVIEW"])
const reviewData = z.object({
  status, reason: z.string(), sourceVersion: z.number().int(), checkedAt: z.iso.datetime(), checkedBy: z.string(),
})
export const trafficQualityInput = z.object({
  tenantId: z.string().min(1).max(150), register: z.enum(trafficRegisters), id: z.string().min(1).max(450),
  sourceVersion: z.number().int().positive(), reviewVersion: z.number().int().nonnegative(),
  status, reason: z.string().trim().min(5).max(400),
}).strict()

type Stored = { entityId: string; entityType: string; version: number; values: unknown }
type Review = z.infer<typeof reviewData> & { version: number }
type Row = {
  id: string; title: string; governorate: string | null; shared: boolean; version: number;
  source: string | null; detail: string; note: string | null; issues: string[]; review: Review | null
}

/** La console montre les noms par défaut du référentiel ; une écriture inconnue reste telle quelle. */
const nomDefaut = (valeur: string) => NOM_GOUVERNORAT_DEFAUT.get(codeGouvernorat(valeur) ?? "") ?? valeur

export class TrafficPlatformError extends Error {
  constructor(message: string, readonly status = 409) { super(message) }
}

export async function trafficTenants(db: PrismaClient) {
  const contracts = await db.saasContract.findMany({ select: { brandSlug: true } })
  return db.brand.findMany({
    where: { slug: { in: contracts.map(contract => contract.brandSlug) } },
    select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }],
  })
}

async function getTenant(db: PrismaClient | Prisma.TransactionClient, id: string) {
  const tenant = await db.brand.findUnique({ where: { id }, select: { id: true, slug: true, name: true } })
  if (!tenant || !await db.saasContract.findUnique({ where: { brandSlug: tenant.slug }, select: { id: true } })) {
    throw new TrafficPlatformError("Enseigne cliente introuvable.", 404)
  }
  return tenant
}

export async function inspectTraffic(db: PrismaClient, tenantId: string) {
  const tenant = await getTenant(db, tenantId)
  const records = await db.tenantCatalogValue.findMany({
    where: { tenantId, kind: "PRIVATE", entityType: { in: [...Object.values(types), entityType] } },
    select: { entityId: true, entityType: true, version: true, values: true },
  })
  const links = records.filter(row => row.entityType === types.links).map(row => ({ row, parsed: trafficLinkInput.safeParse(row.values) }))
  const stationIds = [...new Set(links.flatMap(({ parsed }) => parsed.success ? [parsed.data.stationId] : []))]
  const [stations, overlays] = stationIds.length ? await Promise.all([
    db.station.findMany({ where: { id: { in: stationIds } }, select: { id: true, name: true, code: true, gouvernorat: true, governorateCode: true } }),
    db.tenantCatalogValue.findMany({ where: { tenantId, entityType: "STATION", entityId: { in: stationIds } } }),
  ]) : [[], []]
  const stationById = new Map(stations.map(({ governorateCode, ...row }) => [row.id, { ...row, gouvernorat: nomDefaut(governorateCode ?? row.gouvernorat) }]))
  for (const overlay of overlays) {
    if (!overlay.values || typeof overlay.values !== "object" || Array.isArray(overlay.values)) continue
    const base = stationById.get(overlay.entityId)
    if (!base && overlay.kind !== "PRIVATE") continue
    const values = overlay.values
    stationById.set(overlay.entityId, {
      id: overlay.entityId,
      name: typeof values.name === "string" ? values.name : base?.name ?? overlay.entityId,
      code: base?.code ?? (typeof values.code === "string" ? values.code : ""),
      gouvernorat: typeof values.governorateCode === "string" ? nomDefaut(values.governorateCode) : typeof values.gouvernorat === "string" ? nomDefaut(values.gouvernorat) : base?.gouvernorat ?? "",
    })
  }
  const reviewById = new Map(records.filter(row => row.entityType === entityType).flatMap(row => {
    const parsed = reviewData.safeParse(row.values)
    return parsed.success ? [[row.entityId, { ...parsed.data, version: row.version }] as const] : []
  }))
  function identity(register: Register, row: Stored, shared = false) {
    return { id: row.entityId, version: row.version, shared, review: shared ? null : reviewById.get(`${types[register]}:${row.entityId}`) ?? null }
  }
  function invalid(register: Register, row: Stored, shared = false): Row {
    return { ...identity(register, row, shared), title: row.entityId, governorate: null, source: null, detail: "", note: null, issues: ["Fiche incompatible avec le format actuel"] }
  }
  const sourceRows = (register: "segments" | "zones") => [
    ...pilot[register].map(({ id, version, shared, ...values }) => ({ row: { entityId: id, entityType: types[register], version, values }, shared })),
    ...records.filter(row => row.entityType === types[register]).map(row => ({ row, shared: false })),
  ]
  const segments: Row[] = sourceRows("segments").map(({ row, shared }) => {
    const parsed = trafficSegmentInput.safeParse(row.values)
    if (!parsed.success) return invalid("segments", row, shared)
    const item = parsed.data, m = item.measurement
    return {
      ...identity("segments", row, shared), title: `${item.code} · ${item.name}`, governorate: nomDefaut(item.governorate),
      source: m ? `${m.source} · ${m.post}` : item.geometrySource,
      detail: m ? `${ROAD_CLASSES[item.roadClass]} · ${MEASURE_TYPES[m.kind]} · ${m.year} · ${m.vehicles.toLocaleString("fr-TN")} véh./j` : ROAD_CLASSES[item.roadClass],
      note: m?.note || null, issues: m ? [] : ["Comptage non renseigné"],
    }
  })
  const segmentById = new Map(segments.filter(row => row.governorate).map(row => [row.id, row]))
  const sameArea = (a: string, b: string | null) => b !== null && nomDefaut(a) === nomDefaut(b)
  const zones: Row[] = sourceRows("zones").map(({ row, shared }) => {
    const parsed = trafficZoneInput.safeParse(row.values)
    if (!parsed.success) return invalid("zones", row, shared)
    const item = parsed.data
    const unrelated = item.segmentIds.filter(id => !sameArea(item.governorate, segmentById.get(id)?.governorate ?? null))
    return {
      ...identity("zones", row, shared), title: item.name, governorate: nomDefaut(item.governorate), source: item.source,
      detail: [ZONE_TYPES[item.zoneType], item.polygon ? "Périmètre tracé" : "Repère", item.observedOn].filter(Boolean).join(" · "),
      note: item.note || null, issues: unrelated.length ? [`${unrelated.length} tronçon(s) manquant(s) ou hors gouvernorat`] : [],
    }
  })
  const attached: Row[] = links.map(({ row, parsed }) => {
    if (!parsed.success) return invalid("links", row)
    const item = parsed.data, station = stationById.get(item.stationId), segment = segmentById.get(item.segmentId)
    const issues: string[] = []
    if (!station) issues.push("Station introuvable dans le référentiel de cette enseigne")
    if (!segment) issues.push("Tronçon introuvable dans ce périmètre")
    if (station && segment && !sameArea(station.gouvernorat, segment.governorate)) issues.push("Station et tronçon dans des gouvernorats différents")
    return {
      ...identity("links", row), title: station ? `${station.code} · ${station.name}` : item.stationId,
      governorate: station?.gouvernorat || segment?.governorate || null, source: item.source,
      detail: [segment?.title, DIRECTIONS[item.direction], item.observedOn].filter(Boolean).join(" · "), note: null, issues,
    }
  })
  return { tenant, registers: { segments, zones, links: attached } }
}

export function saveTrafficQuality(db: PrismaClient, actor: { id: string; name: string; email: string }, input: z.infer<typeof trafficQualityInput>) {
  return db.$transaction(async tx => {
    const tenant = await getTenant(tx, input.tenantId)
    const type = types[input.register]
    const [source] = await tx.$queryRaw<{ version: number }[]>`
      SELECT version FROM "TenantCatalogValue"
      WHERE "tenantId" = ${tenant.id} AND "entityType" = ${type} AND "entityId" = ${input.id} AND kind = 'PRIVATE'
      FOR UPDATE
    `
    if (!source) throw new TrafficPlatformError("Fiche privée introuvable dans cette enseigne.", 404)
    if (source.version !== input.sourceVersion) throw new TrafficPlatformError("La fiche a changé depuis son ouverture. Actualisez le registre.")
    const key = { tenantId: tenant.id, entityType, entityId: `${type}:${input.id}` }
    const previous = await tx.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: key } })
    if ((previous?.version ?? 0) !== input.reviewVersion) throw new TrafficPlatformError("Un autre contrôle a été enregistré. Actualisez le registre.")
    const values = { status: input.status, reason: input.reason, sourceVersion: source.version, checkedAt: new Date().toISOString(), checkedBy: actor.name }
    await tx.tenantCatalogValue.upsert({
      where: { tenantId_entityType_entityId: key }, create: { ...key, kind: "PRIVATE", values },
      update: { values, version: { increment: 1 } },
    })
    await tx.tenantDataAudit.create({ data: {
      tenantId: tenant.id, actorId: actor.id, actorName: actor.name, entityType, entityId: key.entityId,
      action: input.status, before: previous?.values ?? {}, after: values,
    } })
    await tx.auditEvent.create({ data: {
      kind: "MODERATION", actor: actor.email, brandSlug: tenant.slug,
      message: `Contrôle Trafic routier · ${type} · ${input.id} · ${input.status === "CHECKED" ? "examiné" : "à revoir"}`,
    } })
    return { ok: true }
  })
}
