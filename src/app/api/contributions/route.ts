import {NextResponse} from 'next/server'
import {platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {withTenantErrors} from '@/lib/tenant/route-errors'
import {loadTenantStations} from '@/lib/tenant/stations'
import { withPlatformSession } from '@/lib/tenant/route-errors'
import { moderateContribution, moderationInput, ModerationError } from '@/lib/citizen-moderation'
export const dynamic='force-dynamic'
async function list(req:Request){
 const actor=await getSessionUser();if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401})
 const params=new URL(req.url).searchParams,limit=Number(params.get('limit')??50),status=params.get('status')
 if(!Number.isInteger(limit)||limit<1||limit>200||status&&!['PENDING','VALIDATED','REJECTED'].includes(status))return NextResponse.json({error:'Filtre invalide.'},{status:400})
 const codes=actor.role==='SUPER_ADMIN'?null:(await loadTenantStations(actor)).filter(s=>s.brandId===actor.tenantId).map(s=>s.code)
 const rows=await platformDb.contribution.findMany({where:{...(status?{status}:{}),...(codes?{stationCode:{in:codes}}:{})},orderBy:{createdAt:'desc'},take:limit})
 return NextResponse.json({contributions:rows.map(c=>({...c,createdAt:c.createdAt.toISOString(),updatedAt:c.updatedAt?.toISOString()??null}))})
}
async function submit(){return NextResponse.json({error:'Utilisez le parcours citoyen et son profil dédié pour transmettre un signalement.',replacement:'/api/citizen'},{status:410})}
async function moderate(req: Request) {
 const parsed = moderationInput.omit({ brandSlug: true }).safeParse(await req.json().catch(() => null))
 if (!parsed.success) return NextResponse.json({error:'Précisez un motif de traitement de 5 à 300 caractères.'},{status:400})
 const actor = (await getSessionUser())!
 try {
  return NextResponse.json(await moderateContribution(platformDb, actor, parsed.data))
 } catch (error) {
  if (!(error instanceof ModerationError)) throw error
  return NextResponse.json({error:error.message},{status:error.status})
 }
}
export const GET=withMatrix(withTenantErrors(list))
export const POST=withMatrix(submit)
export const PATCH=withPlatformSession(moderate)
