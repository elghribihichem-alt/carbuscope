import {Prisma} from '@prisma/client'
import {platformDb} from './db'
import type {AdministrativeMetadata,AdministrativeBoundaries,AdministrativeLocation,AdministrativeCandidate} from './administrative-contract'
import {type District} from './tenant/districts'
import {cleGouvernorat} from './territoire/gouvernorats'

type DatasetRow = {id:string;source:string;receivedOn:Date;importedAt:Date}
const metadata = (row:DatasetRow):AdministrativeMetadata => ({version:row.id,source:row.source,receivedOn:row.receivedOn.toISOString().slice(0,10),importedAt:row.importedAt.toISOString()})

/** Dissolve each tenant's governorate groups against one consistent reference version. */
export async function districtBoundaries(districts:District[]):Promise<AdministrativeBoundaries> {
  return platformDb.$transaction(async (tx):Promise<AdministrativeBoundaries> => {
    const datasets = await tx.$queryRaw<DatasetRow[]>(Prisma.sql`SELECT id,source,"receivedOn","importedAt" FROM "AdministrativeDataset" WHERE active`)
    const dataset = datasets[0]
    if (!dataset) return {dataset:null,displayToleranceDegrees:0.0002,collection:{type:'FeatureCollection',features:[]}}
    const areas = await tx.$queryRaw<{code:string;name:string}[]>(Prisma.sql`SELECT code,name FROM "AdministrativeArea" WHERE "datasetId"=${dataset.id} AND level='governorate'`)
    const membership = districts.flatMap(district => district.gouvernorats.map(governorate => {
      const area = areas.find(item => item.code === cleGouvernorat(governorate))
      if (!area) throw Error(`Gouvernorat absent du référentiel cartographique : ${governorate}`)
      return {district:district.id,name:district.name,code:area.code}
    }))
    const features = await tx.$queryRaw<{feature:AdministrativeBoundaries['collection']['features'][number]}[]>(Prisma.sql`
      WITH membership AS (
        SELECT * FROM jsonb_to_recordset(${JSON.stringify(membership)}::jsonb) AS m(district text,name text,code text)
      )
      SELECT jsonb_build_object('type','Feature','id',m.district,'properties',jsonb_build_object(
        'code',m.district,'name',m.name,'nameAr','','parentCode',NULL,'level','district',
        'governorates',jsonb_agg(a.name ORDER BY a.code)),
        'geometry',ST_AsGeoJSON(ST_Multi(ST_SimplifyPreserveTopology(
          ST_UnaryUnion(ST_Collect(a.geometry)),0.0002)),9)::jsonb) AS feature
      FROM membership m JOIN "AdministrativeArea" a ON a."datasetId"=${dataset.id} AND a.code=m.code AND a.level='governorate'
      GROUP BY m.district,m.name ORDER BY m.district`)
    return {dataset:metadata(dataset),displayToleranceDegrees:0.0002,collection:{type:'FeatureCollection',features:features.map(row => row.feature)}}
  }, {isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:15000})
}

export async function administrativeBoundaries(level:'governorate'|'delegation',governorate?:string):Promise<AdministrativeBoundaries> {
  // One statement keeps the active version consistent during a dataset switch.
  const rows = await platformDb.$queryRaw<(DatasetRow & {collection:AdministrativeBoundaries['collection']})[]>(Prisma.sql`
    SELECT d.id,d.source,d."receivedOn",d."importedAt",
      jsonb_build_object('type','FeatureCollection','features',coalesce(jsonb_agg(
        jsonb_build_object('type','Feature','id',a.code,'properties',jsonb_build_object(
          'code',a.code,'name',a.name,'nameAr',a."nameAr",'parentCode',a."parentCode",'level',a.level),
          'geometry',ST_AsGeoJSON(ST_SimplifyPreserveTopology(a.geometry,0.0002),9)::jsonb)
        ORDER BY a.code) FILTER (WHERE a.code IS NOT NULL),'[]'::jsonb)) AS collection
    FROM "AdministrativeDataset" d LEFT JOIN "AdministrativeArea" a ON a."datasetId"=d.id AND a.level=${level}
      ${governorate ? Prisma.sql`AND (a.code=${governorate} OR a."parentCode"=${governorate})` : Prisma.empty}
    WHERE d.active GROUP BY d.id`)
  return {dataset:rows[0]?metadata(rows[0]):null,displayToleranceDegrees:0.0002,collection:rows[0]?.collection??{type:'FeatureCollection',features:[]}}
}

export async function locateAdministrativeArea(lat:number,lng:number):Promise<AdministrativeLocation> {
  const rows = await platformDb.$queryRaw<(DatasetRow & {candidates:AdministrativeCandidate[]})[]>(Prisma.sql`
    WITH point AS (SELECT ST_SetSRID(ST_MakePoint(${lng},${lat}),4326) AS geom)
    SELECT d.id,d.source,d."receivedOn",d."importedAt",coalesce(jsonb_agg(jsonb_build_object(
      'code',a.code,'name',a.name,'nameAr',a."nameAr",'parentCode',a."parentCode",'level',a.level,
      'inside',ST_Covers(a.geometry,p.geom),
      'boundaryDistanceMeters',ST_Distance(ST_Boundary(a.geometry)::geography,p.geom::geography))
      ORDER BY a.code) FILTER (WHERE a.code IS NOT NULL),'[]'::jsonb) AS candidates
    FROM "AdministrativeDataset" d CROSS JOIN point p LEFT JOIN "AdministrativeArea" a ON a."datasetId"=d.id
      AND a.geometry && ST_Expand(p.geom,0.001)
      AND (ST_Covers(a.geometry,p.geom) OR ST_DWithin(a.geometry::geography,p.geom::geography,50))
    WHERE d.active GROUP BY d.id`)
  const row=rows[0],candidates=row?.candidates??[]
  const governorates=candidates.filter(area=>area.level==='governorate')
  const delegations=candidates.filter(area=>area.level==='delegation')
  const resolved=governorates.length===1 && delegations.length===1
    && governorates[0].inside && delegations[0].inside
    && delegations[0].parentCode===governorates[0].code
    && candidates.every(area=>area.boundaryDistanceMeters>50)
  return {dataset:row?metadata(row):null,status:!row?'UNAVAILABLE':resolved?'RESOLVED':candidates.length?'REVIEW':'OUTSIDE',boundaryToleranceMeters:50,governorates,delegations}
}

/**
 * Population 2024 du référentiel administratif actif, par gouvernorat et par
 * délégation, indexée par code officiel (TN-52, DIS-…).
 * Source : propriété population_2024 des polygones importés (INS).
 */
export type PopulationReference = { dataset: AdministrativeMetadata | null; populations: Record<string, number> }
export async function administrativePopulation(): Promise<PopulationReference> {
  const rows = await platformDb.$queryRaw<(DatasetRow & { level: string; code: string; name: string; parentCode: string | null; population: number | null })[]>(Prisma.sql`
    SELECT d.id, d.source, d."receivedOn", d."importedAt", a.level, a.code, a.name, a."parentCode",
      NULLIF(regexp_replace(coalesce(a.properties->>'population_2024', ''), '[^0-9]', '', 'g'), '')::int AS population
    FROM "AdministrativeDataset" d JOIN "AdministrativeArea" a ON a."datasetId" = d.id
    WHERE d.active AND a.level IN ('governorate', 'delegation')`)
  const populations: Record<string, number> = {}
  for (const r of rows) {
    if (!r.population || r.population <= 0) continue
    populations[r.code] = r.population
  }
  return { dataset: rows[0] ? metadata(rows[0]) : null, populations }
}
