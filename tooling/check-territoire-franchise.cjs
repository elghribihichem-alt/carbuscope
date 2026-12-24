/* Référentiel territorial, lot R4f : franchise par codes. Sans base ni réseau.
   node --test tooling/check-territoire-franchise.cjs */
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),assert=require('node:assert/strict'),Module=require('node:module'),{test}=require('node:test')
const EST='DIS-02-TN-33-DE-02',GAFSA='DIS-06-TN-71-DE-01'
const lieux=[['TN-33','GOUVERNORAT',null,'Le Kef'],['TN-71','GOUVERNORAT',null,'Gafsa'],[EST,'DELEGATION','TN-33','Kef Est'],[GAFSA,'DELEGATION','TN-71','Gafsa Nord']].map(([code,niveau,parentCode,nomDefaut])=>({code,niveau,parentCode,nomDefaut,variantes:[]})),parCode=new Map(lieux.map(l=>[l.code,l]))
const defaut=new Map(lieux.map(l=>[l.code,l.nomDefaut])),enseigne=new Map([...defaut,['TN-33','LE KEF'],[EST,'El Kef Est']])
const crees=[],acteur={id:'u',email:'a@b.c',name:'A',role:'ADMIN',tenantId:'t',brandSlug:'agil',matrix:null}
const reponse=(corps,o)=>({corps,status:o?.status??200})
const faux={
 'next/server':{NextResponse:{json:reponse}},'@/lib/tenant/matrix-route-guard':{withMatrix:f=>f},'@/lib/tenant/route-errors':{withTenantErrors:f=>f},'@/lib/tenant/platform-write-route':{withPlatformWritePolicy:f=>f},
 '@/lib/db':{db:{franchiseCandidate:{create:async({data})=>{const r={id:'c1',tenantId:'t',createdAt:new Date(0),updatedAt:new Date(0),...data};crees.push(r);return r},findMany:async()=>[{id:'c0',tenantId:'t',brandSlug:'agil',fullName:'Ancienne',email:'',phone:'',gouvernorat:'Kef',delegation:'Quartier X',governorateCode:'TN-33',delegationCode:null,city:null,experience:'NONE',investmentRange:'<500K',status:'NEW',notes:null,createdAt:new Date(0),updatedAt:new Date(0)}]}},platformDb:{}},
 '@/lib/sa-server':{logAudit:async()=>{}},'@/lib/auth':{getSessionUser:async()=>acteur},
}
const ref={referentielTerritorial:async()=>({lieux,parCode}),nomsEnseigne:async id=>({noms:id?enseigne:defaut}),reconnaitreLieu:async()=>({code:null,raison:'INCONNU',candidats:[]})}
const charger=Module._load;Module._load=function(n,...r){if(/territoire\/referentiel$|^\.\/referentiel$/.test(n))return ref;return faux[n]??charger.call(this,n.startsWith('@/')?path.resolve('src',n.slice(2)):n,...r)}
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f)
const {GET,POST}=require('../src/app/api/franchise/candidates/route.ts')
const envoyer=o=>POST({json:async()=>({fullName:'Test',email:'t@t.tn',phone:'+216 98 123 456',experience:'NONE',investmentRange:'<500K',...o})})
test('codes de la liste : enregistrés, noms par défaut en base, noms de l’enseigne en réponse',async()=>{const r=await envoyer({governorateCode:'TN-33',delegationCode:EST});assert.equal(r.status,201);const c=crees.at(-1);assert.deepEqual([c.governorateCode,c.delegationCode,c.gouvernorat,c.delegation],['TN-33',EST,'Le Kef','Kef Est']);assert.deepEqual([r.corps.candidate.gouvernorat,r.corps.candidate.delegation],['LE KEF','El Kef Est'])})
test('délégation facultative, mais jamais celle d’un autre gouvernorat',async()=>{assert.equal((await envoyer({governorateCode:'TN-33',delegationCode:null})).status,201);assert.equal(crees.at(-1).delegation,null);const n=crees.length;assert.equal((await envoyer({governorateCode:'TN-33',delegationCode:GAFSA})).status,400);assert.equal((await envoyer({governorateCode:'TN-99'})).status,400);assert.equal((await envoyer({})).status,400);assert.equal(crees.length,n)})
test('une ancienne candidature garde son texte quand la délégation n’a pas de code',async()=>{const r=await GET({nextUrl:new URL('http://x/')});assert.deepEqual([r.corps.candidates[0].gouvernorat,r.corps.candidates[0].delegation],['LE KEF','Quartier X'])})
