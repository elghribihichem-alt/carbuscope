/* Référentiel territorial, lot R4f : hubs par codes. Sans base ni réseau.
   node --test tooling/check-territoire-hubs.cjs */
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),assert=require('node:assert/strict'),Module=require('node:module'),{test}=require('node:test')
const resoudre=Module._resolveFilename;Module._resolveFilename=function(n,...r){return resoudre.call(this,n.startsWith('@/')?path.resolve('src',n.slice(2)):n,...r)}
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f)
const H=require('../src/lib/hubs-workspace.ts'),{codeGouvernorat}=require('../src/lib/territoire/gouvernorats.ts'),{scopeCovers}=require('../src/lib/hub-studies.ts')
const kef=codeGouvernorat('Le Kef'),acteur=stationScope=>({tenantId:'t',role:'ANALYSTE',matrix:{stationScope}})
const nomKef=H.GOVERNORATES.find(g=>codeGouvernorat(g)===kef),nomBeja=H.GOVERNORATES.find(g=>codeGouvernorat(g)===codeGouvernorat('Beja'))
test('chaque gouvernorat enregistré a un code, sans doublon',()=>{const c=H.GOVERNORATES.map(g=>codeGouvernorat(g));assert.ok(c.every(Boolean));assert.equal(new Set(c).size,24)})
test('« Kef » et « Le Kef » sont le même gouvernorat',()=>{assert.ok(H.memeGouvernorat('Kef','Le Kef'));assert.ok(!H.memeGouvernorat('Kef','Beja'))})
test('le périmètre se lit par code, quelle que soit l’écriture',()=>{for(const g of ['Kef','Le Kef']){const a=acteur({type:'GOVERNORATS',gouvernorats:[g]});assert.ok(H.siteInScope(a,nomKef));assert.ok(!H.siteInScope(a,nomBeja));assert.deepEqual(H.gouvernoratsAutorises(a),[nomKef]);assert.ok(scopeCovers(a,[nomKef]));assert.ok(!scopeCovers(a,[nomKef,nomBeja]))}})
test('périmètre complet : 24 gouvernorats ; sans session : aucun droit',()=>{assert.equal(H.gouvernoratsAutorises(acteur({type:'ALL'})).length,24);assert.equal(H.siteInScope({tenantId:null,matrix:{stationScope:{type:'ALL'}}},nomKef),false)})
test('une délégation codée doit appartenir au gouvernorat ; un ancien texte passe',()=>{const d='DIS-02-'+kef+'-DE-01';assert.ok(H.delegationCoherente({governorate:nomKef,delegation:d}));assert.ok(!H.delegationCoherente({governorate:nomBeja,delegation:d}));assert.ok(H.delegationCoherente({governorate:nomBeja,delegation:'Medjez'}))})
