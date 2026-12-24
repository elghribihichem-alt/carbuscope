import {NextResponse} from 'next/server'
import {ZodError,z} from 'zod'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {hubsWorkspace,mutateHubSite} from '@/lib/tenant/hubs-workspace'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async()=>{const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401});return NextResponse.json(await hubsWorkspace(actor))}))
const createBody=z.object({requestId:z.string().uuid(),values:z.unknown()}).strict(),patchBody=z.object({id:z.string().min(1).max(150),version:z.number().int().min(1),action:z.enum(['SAVE','ARCHIVE','RESTORE']),values:z.unknown().optional()}).strict()
async function mutate(req:Request,create:boolean){try{const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401});const raw=await req.json().catch(()=>null),body=create?createBody.parse(raw):patchBody.parse(raw),result=await mutateHubSite(actor,body,create);if(result.missing)return NextResponse.json({error:'Site introuvable dans votre espace.'},{status:404});if(result.conflict)return NextResponse.json({error:'Ce site a été modifié. Actualisez avant de recommencer.'},{status:409});return NextResponse.json(result,{status:create?201:200})}catch(error){if(error instanceof ZodError)return NextResponse.json({error:error.issues.map(i=>i.message).join(' ')},{status:400});throw error}}
export const POST=withMatrix(withTenantErrors((req:Request)=>mutate(req,true)))
export const PATCH=withMatrix(withTenantErrors((req:Request)=>mutate(req,false)))
