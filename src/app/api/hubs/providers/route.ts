import {NextResponse} from 'next/server'
import {z,ZodError} from 'zod'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {providerWorkspace,mutateProvider} from '@/lib/tenant/hub-providers'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:Request)=>{const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401});if([...new URL(req.url).searchParams.keys()].length)return NextResponse.json({error:'Paramètres inattendus.'},{status:400});return NextResponse.json(await providerWorkspace(actor),{headers:{'Cache-Control':'private, no-store'}})}))
const create=z.object({requestId:z.string().uuid(),values:z.unknown()}).strict()
const patch=z.object({id:z.string().uuid(),version:z.number().int().min(1),action:z.enum(['SAVE','ARCHIVE','RESTORE']),values:z.unknown().optional()}).strict().superRefine((v,c)=>{if(v.action!=='SAVE'&&v.values!==undefined)c.addIssue({code:'custom',message:'Les données ne se modifient que par Enregistrer.'})})
async function mutate(req:Request,isCreate:boolean){try{const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401});const raw=await req.json().catch(()=>null),body=isCreate?create.parse(raw):patch.parse(raw),result=await mutateProvider(actor,body,isCreate);if(result.missing)return NextResponse.json({error:'Fiche introuvable dans votre périmètre.'},{status:404});if(result.conflict)return NextResponse.json({error:'Fiche ou références modifiées. Rechargez avant de recommencer.'},{status:409});return NextResponse.json(result,{status:isCreate?201:200})}catch(error){if(error instanceof ZodError)return NextResponse.json({error:error.issues.map(i=>i.message).join(' ')},{status:400});throw error}}
export const POST=withMatrix(withTenantErrors(req=>mutate(req,true)))
export const PATCH=withMatrix(withTenantErrors(req=>mutate(req,false)))
