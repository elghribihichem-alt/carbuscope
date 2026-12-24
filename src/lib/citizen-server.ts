import {createHash,createHmac,randomBytes,randomUUID} from 'node:crypto'
import {Prisma} from '@prisma/client'
import {refreshPublishedStationRating} from "@/lib/citizen-governance"
import {platformDb} from '@/lib/db'
import {STATION_INCLUDE,serializeStation} from '@/lib/serialize'
import {CITIZEN_BRANDS,CITIZEN_PROFILE_LIFETIME,citizenDay,reviewInput,signalInput,type CitizenStation,type CitizenProfile,type CitizenActivity} from './citizen'
export const CITIZEN_COOKIE='bb_citizen'
export class CitizenError extends Error{constructor(message:string,public status=400){super(message)}}
const hash=(value:string)=>createHash('sha256').update(value).digest('hex')
const cookie=(req:Request)=>req.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(CITIZEN_COOKIE+'='))?.slice(CITIZEN_COOKIE.length+1)
type ProfileRow={id:string;displayName:string;createdAt:Date;active:boolean;contributionSuspended:boolean}
export async function citizenProfile(req:Request):Promise<CitizenProfile|null>{const token=cookie(req);if(!token||!/^[a-f0-9]{64}$/.test(token))return null;const rows=await platformDb.$queryRaw<ProfileRow[]>`SELECT "id","displayName","createdAt","active","contributionSuspended" FROM "CitizenProfile" WHERE "tokenHash"=${hash(token)} LIMIT 1`;const p=rows[0];return p?.active&&p.createdAt.getTime()+CITIZEN_PROFILE_LIFETIME>Date.now()?{id:p.id,displayName:p.displayName,createdAt:p.createdAt.toISOString(),contributionSuspended:p.contributionSuspended}:null}
export async function revokeCitizenProfile(req:Request){const token=cookie(req);if(token&&/^[a-f0-9]{64}$/.test(token))await platformDb.$executeRaw`UPDATE "CitizenProfile" SET "active"=false WHERE "tokenHash"=${hash(token)}`}
export function citizenOrigin(req:Request){if(req.headers.get('origin')!==new URL(new URL(req.url).protocol+'//'+(req.headers.get('host')??new URL(req.url).host)).origin||!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw new CitizenError('Ouvrez le formulaire depuis BLACK BARIL pour envoyer une contribution.',403)}
function networkKey(req:Request){const supplied=process.env.TRUST_PROXY==='1'?req.headers.get('x-forwarded-for')?.split(',')[0]?.trim():null;return createHmac('sha256',process.env.AUTH_SECRET||'carbuscope-dev-secret-v7').update('citizen-rate:'+ (supplied?.slice(0,80)||'local-network')).digest('hex')}
type Tx=Prisma.TransactionClient
async function rate(tx:Tx,key:string,max:number,expires:Date){
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${key}))`
 const rows=await tx.$queryRaw<{count:number}[]>`INSERT INTO "CitizenRateBucket"("id","count","expiresAt") VALUES(${key},1,${expires}) ON CONFLICT("id") DO UPDATE SET "count"="CitizenRateBucket"."count"+1 RETURNING "count"`
 if(rows[0].count>max)throw new CitizenError('Trop de demandes sur cette période. Réessayez plus tard.',429)
}
export async function createCitizenProfile(req:Request,displayName:string){
 const existing=await citizenProfile(req);if(existing)return {profile:existing,token:null}
 const token=randomBytes(32).toString('hex'),id=randomUUID(),day=citizenDay()
 const profile=await platformDb.$transaction(async tx=>{await rate(tx,'profile:'+networkKey(req)+':'+day,5,new Date(Date.now()+2*864e5));const rows=await tx.$queryRaw<ProfileRow[]>`INSERT INTO "CitizenProfile"("id","tokenHash","displayName") VALUES(${id},${hash(token)},${displayName}) RETURNING "id","displayName","createdAt","active","contributionSuspended"`;const p=rows[0];return {id:p.id,displayName:p.displayName,createdAt:p.createdAt.toISOString(),contributionSuspended:p.contributionSuspended}},{timeout:15000})
 return {profile,token}
}
export async function citizenCatalog():Promise<{stations:CitizenStation[];loadedAt:string}>{
 // Deliberately read the common reference directly. Never merge tenant overlays.
 const [rows,ratings]=await Promise.all([platformDb.station.findMany({where:{brand:{slug:{in:[...CITIZEN_BRANDS]}}},include:STATION_INCLUDE,orderBy:{name:'asc'}}),platformDb.review.groupBy({where:{moderationHidden:false},by:['stationId'],_avg:{rating:true},_count:{_all:true}})])
 const summary=new Map(ratings.map(r=>[r.stationId,r]))
 const stations=rows.map(row=>{const s=serializeStation(row),unknown=new Set(s.source?.unknownFields??['status','open24','open7j','lastVerified','services']),coordinates=Number.isFinite(s.lat)&&Number.isFinite(s.lng)&&s.lat>=30&&s.lat<=38&&s.lng>=7&&s.lng<=13&&!unknown.has('lat')&&!unknown.has('lng'),r=summary.get(s.id)
  return {id:s.id,code:s.code,name:s.name,brandSlug:s.brandSlug!,brandName:s.brandName,gouvernorat:s.gouvernorat,delegation:s.delegation,address:unknown.has('address')?'':s.address,lat:coordinates?s.lat:null,lng:coordinates?s.lng:null,status:unknown.has('status')?'UNKNOWN':s.status,open24:unknown.has('open24')?null:s.open24,open7j:unknown.has('open7j')?null:s.open7j,services:s.services,servicesComplete:!unknown.has('services'),source:s.source?.provider??null,sourceDate:s.source?.declaredSourceDate??s.source?.deliveryDate??null,lastVerified:!unknown.has('lastVerified')&&s.lastVerified?s.lastVerified:null,rating:r?Math.round((r._avg.rating??0)*10)/10:null,reviewsCount:r?._count._all??0}
 })
 return {stations,loadedAt:new Date().toISOString()}
}
export async function citizenActivity(profile:CitizenProfile):Promise<CitizenActivity[]>{
 const entries=await platformDb.$queryRaw<{id:string;kind:'REVIEW'|'SIGNAL';stationId:string;stationLabel:string;brandSlug:string;recordId:string;createdAt:Date}[]>`SELECT "id","kind","stationId","stationLabel","brandSlug","recordId","createdAt" FROM "CitizenSubmission" WHERE "citizenId"=${profile.id} ORDER BY "createdAt" DESC LIMIT 100`
 const [reviews,signals]=await Promise.all([platformDb.review.findMany({where:{id:{in:entries.filter(e=>e.kind==='REVIEW').map(e=>e.recordId)}},select:{id:true,rating:true,comment:true,replyText:true,moderationHidden:true}}),platformDb.contribution.findMany({where:{id:{in:entries.filter(e=>e.kind==='SIGNAL').map(e=>e.recordId)}},select:{id:true,type:true,comment:true,status:true}})])
 return entries.map(e=>{const review=reviews.find(r=>r.id===e.recordId),signal=signals.find(r=>r.id===e.recordId);return {id:e.id,kind:e.kind,stationId:e.stationId,stationLabel:e.stationLabel,brandSlug:e.brandSlug,createdAt:e.createdAt.toISOString(),status:e.kind==='REVIEW'?(review?(review.moderationHidden?'HIDDEN':'RECEIVED'):'UNAVAILABLE'):signal?.status??'UNAVAILABLE',rating:review?.rating??null,comment:review?.comment??signal?.comment??'',type:signal?.type??null,reply:review?.moderationHidden?null:review?.replyText??null}})
}
export async function submitCitizen(req:Request,profile:CitizenProfile,input:Prisma.JsonObject){
 const parsed=input.action==='review'?reviewInput.parse(input):signalInput.parse(input),kind=parsed.action==='review'?'REVIEW':'SIGNAL',payloadHash=hash(JSON.stringify(parsed)),day=citizenDay()
 return platformDb.$transaction(async tx=>{
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${profile.id}))`
  const [state]=await tx.$queryRaw<ProfileRow[]>`SELECT "active","createdAt","contributionSuspended" FROM "CitizenProfile" WHERE id=${profile.id} FOR UPDATE`
  if(!state?.active||state.createdAt.getTime()+CITIZEN_PROFILE_LIFETIME<=Date.now())throw new CitizenError('Le profil citoyen a expiré ou a été déconnecté.',401)
  const prior=await tx.$queryRaw<{id:string;payloadHash:string}[]>`SELECT "id","payloadHash" FROM "CitizenSubmission" WHERE "citizenId"=${profile.id} AND "requestId"=${parsed.requestId}`
  if(prior.length){if(prior[0].payloadHash!==payloadHash)throw new CitizenError('Cette demande a déjà été utilisée avec un autre contenu.',409);return {id:prior[0].id,replay:true}}
  if(state.contributionSuspended)throw new CitizenError('Les nouvelles contributions sont suspendues pour ce profil.',403)
  const duplicate=await tx.$queryRaw<{id:string}[]>`SELECT "id" FROM "CitizenSubmission" WHERE "citizenId"=${profile.id} AND "stationId"=${parsed.stationId} AND "kind"=${kind} AND "day"=${day}`
  if(duplicate.length)throw new CitizenError('Vous avez déjà envoyé ce type de contribution pour cette station aujourd’hui.',409)
  await rate(tx,'citizen:'+profile.id+':'+day,10,new Date(Date.now()+2*864e5))
  await rate(tx,'intake:'+networkKey(req)+':'+Math.floor(Date.now()/36e5),40,new Date(Date.now()+7200000))
  await tx.$queryRaw`SELECT "id" FROM "Station" WHERE "id"=${parsed.stationId} FOR UPDATE`
  const station=await tx.station.findUnique({where:{id:parsed.stationId},include:{brand:true}})
  if(!station||!station.brand||!CITIZEN_BRANDS.includes(station.brand.slug as typeof CITIZEN_BRANDS[number]))throw new CitizenError('Cette station n’appartient pas au référentiel public.',404)
  if(parsed.action==='review'&&station.status==='PROJECT')throw new CitizenError('Une station en projet ne reçoit pas encore d’avis.')
  let recordId:string
  if(parsed.action==='review'){
   const review=await tx.review.create({data:{stationId:station.id,author:profile.displayName,rating:parsed.rating,comment:parsed.comment,criteria:parsed.criteria}});recordId=review.id
   await refreshPublishedStationRating(tx,station.id)
  }else{const signal=await tx.contribution.create({data:{stationCode:station.code,type:parsed.type,comment:parsed.comment,author:profile.displayName,status:'PENDING',lat:null,lng:null}});recordId=signal.id}
  const id=randomUUID()
  await tx.$executeRaw`INSERT INTO "CitizenSubmission"("id","citizenId","stationId","stationLabel","brandSlug","kind","recordId","day","requestId","payloadHash") VALUES(${id},${profile.id},${station.id},${station.name},${station.brand.slug},${kind},${recordId},${day},${parsed.requestId},${payloadHash})`
  await tx.tenantDataAudit.create({data:{tenantId:station.brand.id,actorId:'citizen:'+profile.id,actorName:'Application citoyenne',entityType:kind==='REVIEW'?'REVIEW_INTAKE':'CITIZEN_SIGNAL',entityId:recordId,action:'CREATE',before:{},after:{stationId:station.id,source:'CITIZEN',kind}}})
  return {id,replay:false}
 },{timeout:20000})
}
