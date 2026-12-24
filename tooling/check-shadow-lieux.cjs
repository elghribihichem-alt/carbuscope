/* Référentiel territorial, lot R4e : noms du Shadow Market par codes. Sans base ni réseau.
   node --test tooling/check-shadow-lieux.cjs */
const fs=require('node:fs'),ts=require('typescript'),assert=require('node:assert/strict'),Module=require('node:module'),{test}=require('node:test')
const charger=Module._load;Module._load=function(n,...r){return n==='@/lib/territoire/referentiel'?{}:charger.call(this,n,...r)}
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f)
const {nommerTerritoire}=require('../src/lib/shadow-v2/lieux.ts'),{buildShadowPointsReport}=require('../src/lib/shadow-v2/points-report.ts')
const noms=new Map([['TN-33','Le Kef'],['DIS-1','Kef Est']])
const point=(id,zones,del=[])=>({id,code:id,label:id,address:'',lat:36,lng:8.7,location:{status:'RESOLVED',governorates:zones,delegations:del}})
const brut=point('a',[{code:'TN-33',name:'Kef'}],[{code:'DIS-1',name:'El Kef Est'}])
test('le nom suit le code ; un code inconnu garde le nom enregistré',()=>{const p=nommerTerritoire(point('a',[{code:'TN-33',name:'Kef'},{code:'X',name:'Ancien'}]),noms);assert.deepEqual(p.location.governorates.map(z=>z.name),['Le Kef','Ancien'])})
test('le point d’origine n’est pas modifié (relevés figés)',()=>{nommerTerritoire(brut,noms);assert.equal(brut.location.governorates[0].name,'Kef')})
test('le rapport filtre par code et affiche les noms de l’enseigne',()=>{const o={id:'o',siteId:'a',status:'VALIDATED',receivedAt:'2026-12-01T10:00:00Z',values:{observedAt:'2026-12-01T10:00:00Z',activity:'ACTIVE',sourceKind:'FIELD',sourceReference:'Passage',products:[]}};const r=buildShadowPointsReport({tenantName:'T',sites:[nommerTerritoire(brut,noms)],observations:[o]},{from:'',to:'',governorate:'TN-33'});assert.equal(r.governorateLabel,'Le Kef');assert.equal(r.rows[0].territory,'Le Kef / Kef Est')})
