/* Référentiel territorial, lot R4f : parc d'affichage par codes. Sans base ni réseau.
   node --test tooling/check-territoire-panneaux.cjs */
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),assert=require('node:assert/strict'),Module=require('node:module'),{test}=require('node:test')
const resoudre=Module._resolveFilename;Module._resolveFilename=function(n,...r){return resoudre.call(this,n.startsWith('@/')?path.resolve('src',n.slice(2)):n,...r)}
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f)
const P=require('../src/lib/media/urban-park.ts'),{URBAN_DEMO}=require('../src/lib/media/urban-demo.ts')
const s=(id,o)=>({...URBAN_DEMO[0],id,code:id,faces:[{id:id+'-f',code:id+'F',access:'FULL',orientation:null,direction:null}],...o})
const rows=[s('a',{governorat:'Le Kef',governorateCode:'TN-33',delegation:'Kef Est',delegationCode:'DIS-02-TN-33-DE-01'}),s('b',{governorat:'Kef',governorateCode:'TN-33',delegation:'El Kef Est',delegationCode:'DIS-02-TN-33-DE-01'}),s('c',{governorat:'Lieu inconnu',governorateCode:null,delegation:'X',delegationCode:null})]
const ids=f=>P.filterUrbanSupports(rows,{...P.freshUrbanFilters(),...f}).map(p=>p.id)
test('deux écritures d’un même lieu se filtrent ensemble, par le code',()=>{assert.deepEqual(ids({governorats:['TN-33']}),['a','b']);assert.deepEqual(ids({delegationKeys:['DIS-02-TN-33-DE-01']}),['a','b'])})
test('un lieu sans code garde sa propre clé et ne rejoint personne',()=>{const k=P.urbanGovernorateKey(rows[2]);assert.equal(k,'Lieu inconnu');assert.deepEqual(ids({governorats:[k]}),['c'])})
test('l’export donne les noms et les codes officiels',()=>{const csv=P.urbanCsv(rows,['a-f']);assert.ok(csv.includes('"Le Kef";"TN-33";"Kef Est";"DIS-02-TN-33-DE-01"'));assert.ok(csv.includes('"Code gouvernorat"'))})
test('la démonstration porte des codes, pour ses districts',()=>assert.ok(URBAN_DEMO.every(p=>/^TN-\d{2}$/.test(p.governorateCode))))
