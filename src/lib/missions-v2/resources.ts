import {platformDb} from '@/lib/db'
import {loadTenantStations} from '@/lib/tenant/stations'
import {allows} from '@/lib/tenant/matrix-policy'
import {resolveMatrixAccess} from '@/lib/tenant/matrix'
import type {MatrixAccess} from '@/lib/tenant/matrix-policy'
import type {SessionUser} from '@/lib/types'
export async function preparationResources(actor:SessionUser&{tenantId:string},includeUnavailable=false){
 const [stations,users]=await Promise.all([allows(actor.matrix,'stations','read')?loadTenantStations(actor):Promise.resolve([]),platformDb.user.findMany({where:{tenantId:actor.tenantId,active:true,role:{not:'SUPER_ADMIN'}},select:{id:true,name:true,tenantId:true,role:true},orderBy:{name:'asc'}})])
 const roster=await platformDb.tenantCatalogValue.findMany({where:{tenantId:actor.tenantId,entityType:'MISSION_AGENT'}}),activeRoster=new Set(roster.filter(r=>r.kind!=='ARCHIVED').map(r=>(r.values as Record<string,unknown>).userId)),unavailable=new Set(roster.filter(r=>r.kind==='ARCHIVED'?!activeRoster.has((r.values as Record<string,unknown>).userId):(r.values as Record<string,unknown>).available===false).map(r=>(r.values as Record<string,unknown>).userId))
 const scopes=new Map<string,MatrixAccess>();const people:{id:string;name:string}[]=[],allPeople:{id:string;name:string}[]=[];for(const user of users){const access=await resolveMatrixAccess(platformDb,user);if(access&&allows(access,'missions','update')){allPeople.push({id:user.id,name:user.name});if(includeUnavailable||!unavailable.has(user.id)){people.push({id:user.id,name:user.name});scopes.set(user.id,access)}}}
 return {scopes,allPeople,stations:stations.map(s=>({id:s.id,code:s.code,name:s.name,brandId:s.brandId,brand:s.brand?.name??'Non renseignée',governorat:s.gouvernorat,delegation:s.delegation,lat:s.lat,lng:s.lng})),people}
}

