import fs from 'node:fs'
import ts from 'typescript'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
class TenantScopeError extends Error {}
let actor=null,loaded=[],permissions=[]
const compile=(file,deps)=>{const unit={exports:{}};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(unit.exports,name=>{if(!(name in deps))throw Error('Unexpected dependency '+name);return deps[name]});return unit.exports}
const next={NextResponse:{json:(value,init)=>Response.json(value,init)}}
const {matrixRoutePolicy}=compile('src/lib/tenant/matrix-routes.ts',{})
const {withMatrix}=compile('src/lib/tenant/matrix-route-guard.ts',{
 'next/server':next,'@/lib/auth':{getSessionUser:async()=>actor},'./matrix-routes':{matrixRoutePolicy},'./prisma-scope':{TenantScopeError},'./request-audit':{auditRequest:async(_actor,_req,callback)=>callback()},'./matrix-policy':{allows:()=>false},
 './matrix':{requireMatrix:async(user,module,action)=>{permissions.push([user.tenantId,module,action]);if(!user.read)throw new TenantScopeError('Denied')}}
})
const {GET}=compile('src/app/api/calculations/louages/network/route.ts',{
 'next/server':next,'node:crypto':{createHash},'@/lib/auth':{getSessionUser:async()=>actor},'@/lib/serialize':{serializeStation:value=>value},'@/lib/tenant/matrix-route-guard':{withMatrix},'@/lib/tenant/route-errors':{withTenantErrors:callback=>callback},
 '@/lib/tenant/stations':{loadTenantStations:async user=>{loaded.push(user.tenantId);return [{id:'shared-station',name:'Private '+user.tenantId,editVersion:'same-version',lat:user.tenantId==='A'?35:36}]}}
})
const request=()=>new Request('http://localhost:3001/api/calculations/louages/network?tenantId=B&brand=shell&role=SUPER_ADMIN')
assert.equal((await GET(request())).status,401);assert.equal(loaded.length,0)
actor={tenantId:'A',role:'VIEWER',read:false,matrix:{stationScope:{type:'ALL'}}}
assert.equal((await GET(request())).status,403);assert.equal(loaded.length,0)
actor={...actor,read:true};const responseA=await GET(request()),a=await responseA.json()
assert.deepEqual(loaded,['A']);assert.equal(a.stations[0].name,'Private A');assert.match(responseA.headers.get('cache-control'),/private.*no-store/);assert.match(responseA.headers.get('vary'),/Cookie/)
actor={...actor,tenantId:'B',matrix:{stationScope:{type:'OWN'}}};const b=await(await GET(request())).json()
assert.equal(b.stations[0].name,'Private B');assert.notEqual(a.version,b.version);assert.equal(b.restricted,true);assert.equal(a.restricted,false)
assert(permissions.every(([,module,action])=>module==='calculations'&&action==='read'))
assert.equal(a.stations[0].name,'Private A','No cross-request shared state mutation')
console.log(JSON.stringify({checks:'Actual Matrice route guard: anonymous 401, denied 403, calculations.read, session actor only, ignored tenant/role query, distinct private snapshots, private/no-store responses',requests:permissions.length}))
