// Read-only spatial checks against the installed administrative reference.
import fs from 'node:fs'
import { parseEnv } from 'node:util'
import { PrismaClient, Prisma } from '@prisma/client'
const env = { ...process.env }
for (const file of ['.env', '.env.local']) if (fs.existsSync(file)) Object.assign(env, parseEnv(fs.readFileSync(file, 'utf8')))
const db = new PrismaClient({ datasourceUrl: env.DATABASE_URL, log: [] })
const waveDate = process.argv[2] ?? '2026-11-19'
if (!/^\d{4}-\d{2}-\d{2}$/.test(waveDate)) throw Error('Date de livraison attendue : YYYY-MM-DD.')
const delivery = JSON.parse(fs.readFileSync(`src/data/louages/stations-wave-${waveDate}.json`, 'utf8'))
try {
  const [dataset] = await db.$queryRaw(Prisma.sql`SELECT id,source,"receivedOn" FROM "AdministrativeDataset" WHERE active ORDER BY "importedAt" DESC LIMIT 1`)
  if (!dataset) throw Error('Référentiel administratif actif requis.')
  const candidates = await db.$queryRaw(Prisma.sql`
    WITH points AS (SELECT id,ST_SetSRID(ST_MakePoint(lng,lat),4326) AS geom FROM jsonb_to_recordset(${JSON.stringify(delivery.stations.map(({id,lat,lng}) => ({id,lat,lng})))}::jsonb) AS p(id text,lat double precision,lng double precision))
    SELECT p.id,a.code,a.name,a.level,a."parentCode",ST_Covers(a.geometry,p.geom) AS inside,ST_Distance(ST_Boundary(a.geometry)::geography,p.geom::geography) AS "boundaryDistanceMeters"
    FROM points p JOIN "AdministrativeArea" a ON a."datasetId"=${dataset.id} AND a.geometry && ST_Expand(p.geom,0.001)
      AND (ST_Covers(a.geometry,p.geom) OR ST_DWithin(a.geometry::geography,p.geom::geography,50)) ORDER BY p.id,a.level,a.code`)
  const result = { deliveryId: delivery.id, checkedOn: waveDate, reference: { id: dataset.id, source: dataset.source, receivedOn: dataset.receivedOn.toISOString().slice(0,10) }, stations: delivery.stations.map(station => ({ id: station.id, candidates: candidates.filter(row => row.id === station.id).map(({id: _id, ...candidate}) => candidate) })) }
  fs.writeFileSync(`src/data/louages/stations-wave-${waveDate}-spatial.json`, JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(result.stations.map(row => ({id:row.id, areas:row.candidates.map(area => `${area.level}: ${area.name}${area.inside?'':' (proche limite)'}`)})), null, 2))
} finally { await db.$disconnect() }
