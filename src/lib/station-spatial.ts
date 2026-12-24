import {Prisma} from '@prisma/client'
import {platformDb} from './db'

/** Input must already be authorized and resolved with the current tenant's overlays.
 * PostGIS measures these effective coordinates, including private stations/locations.
 * The base GiST index prepares viewport queries; this small resolved set is intentionally not claimed to use it.
 */
export async function nearbyStations(origin:{lat:number;lng:number},rows:{id:string;lat:number;lng:number}[],meters=40000){
 if(!rows.length)return []
 return platformDb.$queryRaw<{id:string;distanceMeters:number}[]>(Prisma.sql`
   WITH points AS (SELECT * FROM unnest(${rows.map(s=>s.id)}::text[],${rows.map(s=>s.lat)}::double precision[],${rows.map(s=>s.lng)}::double precision[]) AS p(id,lat,lng)),
   positions AS (SELECT id,ST_SetSRID(ST_MakePoint(lng,lat),4326)::geography AS point FROM points),
   origin AS (SELECT ST_SetSRID(ST_MakePoint(${origin.lng},${origin.lat}),4326)::geography AS point)
   SELECT id,ST_Distance(p.point,o.point) AS "distanceMeters" FROM positions p CROSS JOIN origin o
   WHERE ST_DWithin(p.point,o.point,${meters}) ORDER BY "distanceMeters",id LIMIT 6`)
}
