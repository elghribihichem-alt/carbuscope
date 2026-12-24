import type { Prisma } from "@prisma/client"
import type { z } from "zod"
import { parseRoadLinks } from "@/lib/station-roads"
import { parseStationSource } from "@/lib/station-source"
import { serializeStation, STATION_INCLUDE } from "@/lib/serialize"
import type { stationPatch } from "@/lib/tenant/stations"
import {invalidateSocle} from './tenant/socle-cache'
import { codesLieu, lieuActuel } from "@/lib/territoire/rattacher"

export class SharedStationError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

type FieldChange = { field: string; oldValue: string; newValue: string }

export async function patchSharedStation(
  tx: Prisma.TransactionClient, id: string, patch: z.infer<typeof stationPatch>, author: string,
  options: { expectedVersion?: string; requireChange?: boolean } = {},
) {
  await tx.$queryRaw`SELECT id FROM "Station" WHERE id = ${id} FOR UPDATE`
  const original = await tx.station.findUnique({ where: { id }, include: STATION_INCLUDE })
  if (!original) throw new SharedStationError("Station introuvable.", 404)
  if (options.expectedVersion !== undefined && options.expectedVersion !== `${original.updatedAt.toISOString()}:0`) {
    throw new SharedStationError("La référence commune a changé. Actualisez la fiche.", 409)
  }
  const { services, roadLinks, ...fields } = patch
  const changes: FieldChange[] = []
  const format = (value: unknown) => value === null ? "—" : typeof value === "object" ? JSON.stringify(value) : String(value)
  const addChange = (field: string, before: unknown, after: unknown) => {
    const oldValue = format(before), newValue = format(after)
    if (oldValue !== newValue) changes.push({ field, oldValue, newValue })
  }
  for (const field of Object.keys(fields) as Array<keyof typeof fields>) {
    if (fields[field] !== undefined) addChange(field, original[field], fields[field])
  }
  if (roadLinks) addChange("roadLinks", parseRoadLinks(original.roadLinks), roadLinks)
  if (services) {
    const wanted = [...new Set(services)]
    const present = original.services.map(item => item.service.slug)
    const removed = present.filter(slug => !wanted.includes(slug))
    const added = wanted.filter(slug => !present.includes(slug))
    if (removed.length || added.length) {
      const additions = await tx.service.findMany({ where: { slug: { in: added } }, select: { id: true } })
      if (additions.length !== added.length) throw new SharedStationError("Un service du référentiel est inconnu.", 400)
      if (removed.length) await tx.stationService.deleteMany({
        where: { stationId: id, serviceId: { in: original.services.filter(item => removed.includes(item.service.slug)).map(item => item.serviceId) } },
      })
      if (additions.length) await tx.stationService.createMany({ data: additions.map(service => ({ stationId: id, serviceId: service.id })) })
      addChange("services", present.join(", ") || "—", wanted.join(", ") || "—")
    }
  }
  if (options.requireChange && !changes.length) throw new SharedStationError("Indiquez au moins une correction différente de la référence commune.", 422)

  // Référentiel territorial (R4a) : lieu ou position modifiés → codes recalculés. Une position saisie par une personne
  // fait foi et lève le marquage « position douteuse » ; sinon une position douteuse est ignorée et le nom décide.
  const lieu: Record<string, unknown> = {}
  if (["gouvernorat", "delegation", "lat", "lng"].some(k => fields[k as keyof typeof fields] !== undefined)) {
    const positionSaisie = fields.lat !== undefined || fields.lng !== undefined
    const douteuse = original.territoryCheck === "POSITION_PAR_DEFAUT" || original.territoryCheck === "POSITION_A_VERIFIER"
    const avecPosition = positionSaisie || !douteuse
    const actuel = await lieuActuel(original)
    const codes = await codesLieu({
      gouvernorat: fields.gouvernorat ?? actuel.gouvernorat, delegation: fields.delegation ?? (fields.gouvernorat === undefined ? actuel.delegation : null),
      lat: avecPosition ? fields.lat ?? original.lat : null, lng: avecPosition ? fields.lng ?? original.lng : null,
    }, { delegation: "facultative" })
    lieu.governorateCode = codes.governorateCode; lieu.delegationCode = codes.delegationCode
    if (positionSaisie && douteuse) { lieu.territoryCheck = null; addChange("territoryCheck", original.territoryCheck, null) }
  }
  invalidateSocle()
  await tx.station.update({
    where: { id }, data: { ...fields, ...lieu, ...(roadLinks ? { roadLinks } : {}), lastVerified: new Date(), verifiedBy: author },
  })
  const source = original.history[0] ? parseStationSource(JSON.parse(original.history[0].newValue)) : undefined
  const entries = changes.map(change => ({ ...change, stationId: id, author, source: "Plateforme" }))
  if (source) entries.push({
    stationId: id, author, source: "Plateforme", field: "SOURCE_IMPORT", oldValue: "",
    newValue: JSON.stringify({ ...source, unknownFields: source.unknownFields.filter(field => field !== "lastVerified" && !Object.hasOwn(patch, field)) }),
  })
  if (entries.length) await tx.stationHistory.createMany({ data: entries })
  const updated = await tx.station.findUniqueOrThrow({ where: { id }, include: STATION_INCLUDE })
  return { station: serializeStation(updated), changes }
}
