import {NextRequest,NextResponse} from 'next/server'
import {getSessionUser} from '@/lib/auth'
import {platformDb} from '@/lib/db'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {calculationResponse} from '@/lib/calculations/http.server'
import {CalculationContractError} from '@/lib/calculations/rules'
export const dynamic='force-dynamic'
const historicalTypes=['trafic-captif','couverture','parc-auto','rentabilite','multi-sites','veille-concurrentielle']
async function handleGET(req:NextRequest){return calculationResponse(async()=>{
 const actor=await getSessionUser();if(!actor?.tenantId||actor.matrix?.stationScope.type!=='ALL')throw new CalculationContractError('FORBIDDEN','Les archives historiques sans périmètre certifié sont réservées aux profils couvrant toute l’enseigne.')
 const raw=req.nextUrl.searchParams.get('page')??'1',page=Number(raw),pageSize=20;if(!/^\d+$/.test(raw)||!Number.isSafeInteger(page)||page<1||page>100000)return NextResponse.json({error:'Page invalide.'},{status:400})
 const where={tenantId:actor.tenantId,type:{in:historicalTypes}},[rows,total]=await Promise.all([platformDb.savedCalculation.findMany({where,orderBy:[{createdAt:'desc'},{id:'asc'}],skip:(page-1)*pageSize,take:pageSize}),platformDb.savedCalculation.count({where})])
 return NextResponse.json({calculations:rows.map(c=>({...c,createdAt:c.createdAt.toISOString()})),total,page,pageSize,historical:true},{headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}})
})}
async function handlePOST(){return NextResponse.json({error:'Cet enregistrement historique est fermé. Utilisez les scénarios avec calcul serveur.',replacement:'/api/calculations/scenarios'},{status:410})}
export const GET=withMatrix(handleGET)
export const POST=withMatrix(handlePOST)
