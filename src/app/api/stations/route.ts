import {codesLieu} from '@/lib/territoire/rattacher'
import {memeGouvernorat} from '@/lib/territoire/station'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {randomUUID} from 'node:crypto'
import {ZodError} from 'zod'
import {stationPatch} from '@/lib/tenant/stations'
import {withTenantErrors} from '@/lib/tenant/route-errors'
﻿import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { serializeStation, STATION_INCLUDE } from "@/lib/serialize"
import type { Prisma, Brand } from "@prisma/client"
import { getSessionUser } from "@/lib/auth"
import { loadTenantStations, createPrivateStation } from "@/lib/tenant/stations"
import { canManageStation } from "@/lib/station-permissions"

export const dynamic = "force-dynamic"

// GET /api/stations?brand=agil,shell&services=lavage,cafe&status=ACTIVE&gouvernorat=Tunis&hours=24h&search=&limit=&offset=&sort=traffic
async function handleGET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const brand = sp.get("brand")?.split(",").filter(Boolean) ?? []
  const services = sp.get("services")?.split(",").filter(Boolean) ?? []
  const status = sp.get("status")?.split(",").filter(Boolean) ?? []
  const gouvernorat = sp.get("gouvernorat") ?? undefined
  const hours = sp.get("hours") ?? undefined
  const search = sp.get("search")?.trim() ?? ""
  const limit = Math.min(Math.max(Number(sp.get("limit") ?? 400), 1), 2200)
  const offset = Math.max(Number(sp.get("offset") ?? 0), 0)
  const sort = sp.get("sort") ?? "traffic"

  const rows=await loadTenantStations()
  const filtered=rows.filter(row=>(!brand.length || brand.includes(row.brand?.slug??''))
    && (!status.length || status.includes(row.status))
    && (!gouvernorat || gouvernorat==='ALL' || memeGouvernorat(row,gouvernorat))
    && (!hours || (hours==='24h'?row.open24:hours==='7j'?row.open7j:hours==='day'?!row.open24:true))
    && services.every(slug=>row.services.some(item=>item.service.slug===slug))
    && (!search || [row.name,row.address,row.delegation,row.gouvernorat,row.code,row.brand?.name??''].some(value=>value.toLocaleLowerCase('fr').includes(search.toLocaleLowerCase('fr')))))
  filtered.sort((a,b)=>(sort==='rating'?b.rating-a.rating:sort==='recent'?b.lastVerified.getTime()-a.lastVerified.getTime():sort==='name'?a.name.localeCompare(b.name,'fr'):b.traffic-a.traffic)||a.id.localeCompare(b.id))
  return NextResponse.json({stations:filtered.slice(offset,offset+limit).map(serializeStation),total:filtered.length},{headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}})
}

export const GET=withMatrix(withTenantErrors(handleGET))

export const POST=withMatrix(withTenantErrors(async(req:NextRequest)=>{
 const actor=await getSessionUser()
 if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401})
 if(!canManageStation(actor,null,'create'))return NextResponse.json({error:'Création de station non autorisée.'},{status:403})
 try{
  const body=await req.json()
  if(actor.role!=='SUPER_ADMIN')return NextResponse.json({station:await createPrivateStation(actor,body)},{status:201})
  const patch=stationPatch.required({name:true,gouvernorat:true,delegation:true,lat:true,lng:true}).parse(body)
  const brand=await db.brand.findFirst({where:typeof body.brandId==='string'?{id:body.brandId}:{slug:typeof body.brandSlug==='string'?body.brandSlug:'__NONE__'}})
  if(!brand)return NextResponse.json({error:'Enseigne inconnue.'},{status:400})
  if(brand.isIndependents)return NextResponse.json({error:'Une station doit être rattachée à une enseigne du réseau.'},{status:400})
  const {services,...fields}=patch
  const lieu=await codesLieu({gouvernorat:fields.gouvernorat,delegation:fields.delegation,lat:fields.lat,lng:fields.lng},{delegation:'facultative'})
  const row=await db.station.create({data:{...fields,governorateCode:lieu.governorateCode,delegationCode:lieu.delegationCode,address:fields.address??'',brandId:brand.id,code:'BB-'+randomUUID().slice(0,12),lastVerified:new Date(),verifiedBy:actor.name,...(services?{services:{create:services.map(slug=>({service:{connect:{slug}}}))}}:{})},include:STATION_INCLUDE})
  return NextResponse.json({station:serializeStation(row)},{status:201})
 }catch(error){if(error instanceof ZodError||error instanceof SyntaxError)return NextResponse.json({error:'Données de station invalides.'},{status:400});throw error}
}))
