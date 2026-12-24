import {NextResponse} from 'next/server'
import {getSessionUser} from '@/lib/auth'
import {platformDb} from '@/lib/db'
import {reputationAlertAllowed} from '@/lib/tenant/reputation'
import {mutateReputationAlert} from '@/lib/tenant/reputation-alerts'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
export const dynamic='force-dynamic'
type Context={params:Promise<{id:string}>}
async function mutate(req:Request,{params}:Context){const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401});const {id}=await params,body=req.method==='PATCH'?await req.json().catch(()=>null):null;if(req.method==='PATCH'&&typeof body?.active!=='boolean')return NextResponse.json({error:'État actif booléen requis.'},{status:400});const result=await mutateReputationAlert(actor,req.method==='DELETE'?'delete':'update',{id,active:body?.active});return NextResponse.json(result,{status:'missing'in result?404:200})}
export const PATCH=withMatrix(withTenantErrors(mutate))
export const DELETE=withMatrix(withTenantErrors(mutate))
// Historic preview URL: renders a preview only, never dispatches email.
export const POST=withMatrix(withTenantErrors(async(_req:Request,{params}:Context)=>{const actor=await getSessionUser(),{id}=await params;if(!actor?.tenantId)return NextResponse.json({error:'Connexion enseigne requise.'},{status:403});const a=await platformDb.watchlistAlert.findFirst({where:{id,OR:[{tenantId:actor.tenantId},{tenantId:null}],brandSlug:actor.brandSlug??''}});if(!a||!await reputationAlertAllowed(actor,a.scope))return NextResponse.json({error:'Surveillance introuvable.'},{status:404});return NextResponse.json({subject:'[BLACK BARIL] Surveillance des notes · '+a.stationLabel,preview:'Surveillance configurée avec un seuil de baisse de '+a.thresholdPoints+' point(s) sur 5. Consultez les correspondances actuelles dans Veille & réputation. Aucun email envoyé.',recipients:0})}))
