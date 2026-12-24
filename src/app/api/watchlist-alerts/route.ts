import {NextResponse} from 'next/server'
import {ZodError} from 'zod'
import {getSessionUser} from '@/lib/auth'
import {platformDb} from '@/lib/db'
import {computeWatchlist} from '@/lib/watchlist'
import {reputationAlertAllowed} from '@/lib/tenant/reputation'
import {mutateReputationAlert} from '@/lib/tenant/reputation-alerts'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
export const dynamic='force-dynamic'
export const GET=withMatrix(withTenantErrors(async(req:Request)=>{
 const actor=await getSessionUser(),brand=new URL(req.url).searchParams.get('brand');if(!actor?.tenantId||!actor.brandSlug||brand!==actor.brandSlug)return NextResponse.json({error:'Enseigne hors périmètre.'},{status:403})
 const [alerts,watchlist]=await Promise.all([platformDb.watchlistAlert.findMany({where:{OR:[{tenantId:actor.tenantId},{tenantId:null}],brandSlug:actor.brandSlug},orderBy:{createdAt:'desc'}}),computeWatchlist(actor.brandSlug)])
 const visible:(typeof alerts[number]&{nowExceedCount:number;nowExamples:string[]})[]=[];for(const a of alerts)if(await reputationAlertAllowed(actor,a.scope)){const hits=watchlist.filter(w=>w.delta>=a.thresholdPoints&&(a.scope==='ALL'||w.code===a.scope));visible.push({...a,nowExceedCount:hits.length,nowExamples:hits.slice(0,3).map(w=>w.name)})}
 return NextResponse.json({alerts:visible,watchlistCount:watchlist.length,watchlist:watchlist.map(w=>({code:w.code,name:w.name}))},{headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}})
}))
export const POST=withMatrix(withTenantErrors(async(req:Request)=>{
 const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401})
 try{const result=await mutateReputationAlert(actor,'create',{values:await req.json()});return NextResponse.json(result,{status:201})}catch(e){if(e instanceof ZodError||e instanceof SyntaxError)return NextResponse.json({error:'Configuration invalide : cible, seuil de 0,3 à 2, fréquence et email requis.'},{status:400});throw e}
}))
