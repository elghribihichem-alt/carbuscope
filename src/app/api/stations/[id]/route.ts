import {allows} from '@/lib/tenant/matrix-policy'
import {CatalogConflictError} from '@/lib/tenant/catalog'
import {nearbyStations} from '@/lib/station-spatial'
import {positionApprochee} from '@/lib/proximite-stations'
import {CLASSE_IMPOSEE,lireImposition} from '@/lib/tenant/classification'
import {ZodError} from 'zod'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {loadDistricts,districtFor} from '@/lib/tenant/districts'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import { NextRequest, NextResponse } from "next/server"
import { db, platformDb } from "@/lib/db"
import { patchSharedStation, SharedStationError } from "@/lib/shared-station-edit"
import { canWritePlatform } from "@/lib/tenant/platform-write-policy"
import { serializeStation } from "@/lib/serialize"
import { SERVICE_LABELS, STATUS_LABELS } from "@/lib/types"
import { getSessionUser } from "@/lib/auth"
import { loadTenantStations,customizeStation,stationPatch } from "@/lib/tenant/stations"
import { objectValues } from "@/lib/tenant/catalog"
import { canManageStation } from "@/lib/station-permissions"

export const dynamic = "force-dynamic"

/** Une valeur du journal, telle qu'on la lit dans la fiche. */
function valeurLisible(field:string,v:unknown):string{
  if(v===null||v===undefined||v==='')return ''
  if(typeof v==='boolean')return v?'Oui':'Non'
  if(typeof v==='string')return field==='status'?STATUS_LABELS[v]??v:field==='lastVerified'&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleDateString('fr-FR',{timeZone:'Africa/Tunis'}):v
  if(Array.isArray(v))return v.map(x=>typeof x==='string'?SERVICE_LABELS[x]??x:String(objectValues(x).code??JSON.stringify(x))).join(', ')
  return typeof v==='number'?v.toLocaleString('fr-FR',{maximumFractionDigits:6}):JSON.stringify(v)
}
/** Classe imposée, ou retour au calcul, dans l'historique de la fiche. */
const texteClasse=(values:unknown)=>{const i=lireImposition(values);return i?`${i.classe} · ${i.motif}`:'Calculée'}

async function handleGET(_req: NextRequest, {params}:{params:Promise<{id:string}>}){
  const {id}=await params
  const actor=await getSessionUser()
  const rows=await loadTenantStations(actor)
  const station=rows.find(row=>row.id===id)
  if(!station)return NextResponse.json({error:'Station introuvable'},{status:404})
  const reviews=await db.review.findMany({where:{stationId:id},orderBy:{createdAt:'desc'},take:50})
  const baseHistory=actor?.role==='SUPER_ADMIN'?await db.stationHistory.findMany({where:{stationId:id,field:{not:'SOURCE_IMPORT'}},orderBy:{createdAt:'desc'},take:100}):[]
  const ownHistory=actor?.tenantId&&actor.role!=='SUPER_ADMIN'?await db.tenantDataAudit.findMany({where:{tenantId:actor.tenantId,entityType:{in:['STATION',CLASSE_IMPOSEE,'STATION_ASSESSMENT']},entityId:id},orderBy:{createdAt:'desc'},take:100}):[]
  const history=[...baseHistory,...ownHistory.flatMap(entry=>entry.entityType===CLASSE_IMPOSEE?[{id:entry.id,field:'classe',oldValue:texteClasse(entry.before),newValue:texteClasse(entry.after),author:entry.actorName,source:'Décision de votre enseigne',createdAt:entry.createdAt}]:Object.keys(objectValues(entry.after)).filter(field=>entry.entityType!=='STATION_ASSESSMENT'||field==='assessment').map(field=>({id:entry.id+'-'+field,field:field==='assessment'?'Évaluation du classement':field,oldValue:valeurLisible(field,objectValues(entry.before)[field]),newValue:valeurLisible(field,objectValues(entry.after)[field]),author:entry.actorName,source:entry.entityType==='STATION_ASSESSMENT'?'Évaluation privée':'Personnalisation privée',createdAt:entry.createdAt})))].map(entry=>({...entry,createdAt:entry.createdAt.toISOString()}))
  const distances=positionApprochee(station)?[]:await nearbyStations(station,rows.filter(row=>row.id!==id&&!positionApprochee(row)&&(row.status==='ACTIVE'||row.status==='UNKNOWN')))
  const byId=new Map(rows.map(row=>[row.id,row]))
  const nearby=distances.map(row=>({...serializeStation(byId.get(row.id)!),distanceKm:Math.round(row.distanceMeters)/1000}))
  const district=districtFor((await loadDistricts(actor)).districts,station.governorateCode??station.gouvernorat)
  const customization=actor?.tenantId?await db.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:{tenantId:actor.tenantId,entityType:'STATION',entityId:id}}}):null
  return NextResponse.json({district,reviewsVisibility:actor?.role==='SUPER_ADMIN'||actor?.tenantId===station.brandId&&allows(actor?.matrix,'reviews')?'FULL':'AGGREGATED',station:serializeStation(station),reviews:reviews.map(row=>({...row,createdAt:row.createdAt.toISOString(),repliedAt:row.repliedAt?.toISOString()??null})),history,nearby,customizedFields:Object.keys(objectValues(customization?.values)),privateRecord:customization?.kind==='PRIVATE'},{headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}})
}

async function handlePATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getSessionUser()
  if (!actor) return NextResponse.json({ error: "Connexion requise" }, { status: 401 })
  const { id } = await params
  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: "Corps JSON invalide" }, { status: 400 })
  const parsed = stationPatch.safeParse(body)
  if(!parsed.success)return NextResponse.json({error:'Données de station invalides.'},{status:400})

  if(actor.role!=='SUPER_ADMIN'){
    if(!canManageStation(actor,null))return NextResponse.json({error:'Gestion du tenant requise.'},{status:403})
    try{const station=await customizeStation(actor,id,body);return station?NextResponse.json({station,changes:Object.keys(body).length}):NextResponse.json({error:'Station introuvable'},{status:404})}
    catch(error){if(error instanceof CatalogConflictError)return NextResponse.json({error:error.message},{status:409});if(error instanceof ZodError)return NextResponse.json({error:'Personnalisation invalide.'},{status:400});throw error}
  }
  if (!canWritePlatform(actor.platformMfa, req.url)) {
    return NextResponse.json({ error: "Activez la 2FA puis reconnectez-vous pour modifier le référentiel commun." }, { status: 403 })
  }
  if (body.expectedVersion !== undefined && typeof body.expectedVersion !== "string") {
    return NextResponse.json({ error: "Version de fiche invalide." }, { status: 400 })
  }
  try {
    const result = await platformDb.$transaction(tx => patchSharedStation(tx, id, parsed.data, actor.name, {
      expectedVersion: body.expectedVersion,
    }))
    return NextResponse.json({ station: result.station, changes: result.changes.length })
  } catch (error) {
    if (!(error instanceof SharedStationError)) throw error
    return NextResponse.json({ error: error.message }, { status: error.status })
  }
}

export const GET=withMatrix(withTenantErrors(handleGET))

export const PATCH=withMatrix(withTenantErrors(handlePATCH))
