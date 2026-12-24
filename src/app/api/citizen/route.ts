import {NextResponse} from 'next/server'
import {ZodError} from 'zod'
import {citizenInput} from '@/lib/citizen'
import {CITIZEN_COOKIE,CitizenError,citizenOrigin,citizenProfile,createCitizenProfile,citizenCatalog,citizenActivity,submitCitizen,revokeCitizenProfile} from '@/lib/citizen-server'
export const dynamic='force-dynamic'
const headers={'Cache-Control':'private, no-store',Vary:'Cookie'}
async function handle(req:Request){try{
 if(req.method==='GET'){
  const resource=new URL(req.url).searchParams.get('resource')??'catalog'
  if(resource==='catalog')return NextResponse.json(await citizenCatalog(),{headers})
  if(!['profile','activity'].includes(resource))throw new CitizenError('Ressource inconnue.')
  const profile=await citizenProfile(req)
  if(resource==='profile')return NextResponse.json({profile},{headers})
  if(!profile)throw new CitizenError('Créez votre profil citoyen pour retrouver vos contributions.',401)
  return NextResponse.json({profileId:profile.id,activity:await citizenActivity(profile)},{headers})
 }
 citizenOrigin(req)
 if(req.method==='DELETE'){await revokeCitizenProfile(req);const response=NextResponse.json({ok:true},{headers});response.cookies.set(CITIZEN_COOKIE,'',{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/',maxAge:0});return response}
 const reader=req.body?.getReader(),parts:Uint8Array[]=[];let size=0
 if(reader)while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>8192){await reader.cancel();throw new CitizenError('Message trop volumineux.',413)}parts.push(part.value)}
 const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.byteLength}const text=new TextDecoder().decode(bytes)
 const body=citizenInput.parse(JSON.parse(text))
 if(body.action==='profile'){const {profile,token}=await createCitizenProfile(req,body.displayName),response=NextResponse.json({profile},{status:token?201:200,headers});if(token)response.cookies.set(CITIZEN_COOKIE,token,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/',maxAge:180*86400});return response}
 const profile=await citizenProfile(req);if(!profile)throw new CitizenError('Un profil citoyen est nécessaire pour contribuer.',401)
 const result=await submitCitizen(req,profile,body);return NextResponse.json(result,{status:result.replay?200:201,headers})
}catch(e){if(e instanceof CitizenError)return NextResponse.json({error:e.message},{status:e.status,headers});if(e instanceof ZodError||e instanceof SyntaxError)return NextResponse.json({error:e instanceof ZodError?e.issues[0]?.message:'Données invalides.'},{status:400,headers});throw e}}
export const GET=handle
export const POST=handle
export const DELETE=handle
