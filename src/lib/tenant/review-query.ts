import {reviewPeriod} from '@/lib/intelligence'
import type {Prisma} from '@prisma/client'
import type {SessionUser} from '@/lib/types'
export function reviewFilter(params:URLSearchParams,actor:SessionUser):Prisma.ReviewWhereInput{
 const AND:Prisma.ReviewWhereInput[]=[]
 if(actor.role!=='SUPER_ADMIN')AND.push({station:{brandId:actor.tenantId??'__NO_TENANT__'}})
 const stationId=params.get('stationId');if(stationId)AND.push({stationId})
 const rating=params.get('rating');if(rating){if(!/^[1-5]$/.test(rating))throw Error('Note invalide.');AND.push({rating:Number(rating)})}
 const status=params.get('status');if(status){if(!['pending','replied','critical'].includes(status))throw Error('Statut invalide.');AND.push(status==='replied'?{replyText:{not:null}}:status==='critical'?{rating:{lte:2},replyText:null}:{replyText:null})}
 const q=params.get('q')?.trim();if(q){if(q.length>120)throw Error('Recherche trop longue.');AND.push({OR:[{author:{contains:q}},{comment:{contains:q}},{station:{name:{contains:q}}},{station:{code:{contains:q}}}]})}
 const from=params.get('from'),to=params.get('to');if(from||to){try{AND.push({createdAt:reviewPeriod(from||'1900-01-01',to||'9998-12-31')})}catch{throw Error('Date invalide ou période inversée.')}}
 return {AND}
}
