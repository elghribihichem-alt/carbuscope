/* Tableau de bord et compteurs de Mes stations (étude de l'espace enseigne, lot 1). Sans base ni réseau.
   node --test tooling/check-tableau-de-bord.cjs */
const fs=require('node:fs'),ts=require('typescript'),assert=require('node:assert/strict'),{test}=require('node:test');
require.extensions['.ts']=(module,file)=>module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file);
const {dashboardSnapshot}=require('../src/lib/dashboard-snapshot.ts'),{analyserTrous}=require('../src/lib/trous-reseau.ts');
const {selectCompetitionStations,defaultCompetitionFilters}=require('../src/lib/competition.ts');
const {compterManques,manque,MANQUES}=require('../src/lib/station-completude.ts');
const st=(id,o={})=>({id,code:id,name:id,brandSlug:'agil',brandName:'Agil',brandColor:'#000',gouvernorat:'Tunis',delegation:'Centre',governorateCode:'TN-11',delegationCode:'D1',gouvernoratNom:'Tunis',delegationNom:'Centre',territoryCheck:'CONFIRMEE_TERRAIN',address:'Rue 1',lat:36.8,lng:10.1,status:'ACTIVE',traffic:0,services:['lavage'],roadLinks:[{code:'RN1'}],classification:null,lastVerified:'2026-12-22T12:00:00Z',...o});
const rows=[st('a'),st('b',{roadLinks:[],services:[]}),st('c',{brandSlug:'shell',brandName:'Shell'}),
 st('d',{brandSlug:'ola',brandName:'OLA',governorateCode:'TN-61',gouvernorat:'Sfax',gouvernoratNom:'Sfax',delegationCode:'D2',delegationNom:'Skhira',status:'UNKNOWN',territoryCheck:'POSITION_PAR_DEFAUT'}),
 st('e',{brandSlug:'shell',brandName:'Shell',governorateCode:'TN-61',gouvernorat:'Sfax',gouvernoratNom:'Sfax',delegationCode:'D2',delegationNom:'Skhira'}),
 st('f',{brandSlug:'shell',brandName:'Shell',delegationCode:'D3',delegationNom:'Marsa',status:'CLOSED'})];
const espace=(events=[])=>({sessionKey:'',brand:'agil',brandName:'Agil',generatedAt:'2026-12-24T00:00:00Z',scope:'',stations:rows,events,watchAvailable:true,permissions:{stations:true,competition:true,watch:true}});
test('la présence par gouvernorat donne tous les gouvernorats, avec le bon dénominateur',()=>{const s=dashboardSnapshot(espace());assert.equal(s.governorates.length,2);const t=s.governorates.find(g=>g.key==='TN-11'),x=s.governorates.find(g=>g.key==='TN-61');assert.deepEqual([t.mine,t.total],[2,4]);assert.deepEqual([x.mine,x.total],[0,2])});
test('choisir un gouvernorat limite les chiffres sans toucher au réseau',()=>{const s=dashboardSnapshot(espace(),'TN-61');assert.equal(s.stations.length,2);assert.equal(s.mine.length,0);assert.equal(s.presencePct,0)});
test('trous du réseau : délégation sans l’enseigne comptée, station fermée ignorée',()=>{const r=analyserTrous(selectCompetitionStations(rows,defaultCompetitionFilters(),'agil',[]),'agil',rows.filter(s=>s.brandSlug==='agil'));assert.equal(r.totaux.ABSENTE,1);assert.equal(r.lignes[0].delegation,'Skhira');assert.equal(r.lignes[0].concurrents,2);assert.ok(r.lignes[0].plusProche.distanceKm>=0);assert.equal(r.lignes.some(l=>l.delegation==='Marsa'),false)});
test('compteurs à compléter : chaque nombre est celui des fiches affichées au clic',()=>{const c=compterManques(rows);assert.deepEqual(c,{position:1,territoire:0,etat:1,adresse:0,services:1,axe:1});for(const cle of MANQUES)assert.equal(rows.filter(s=>manque(s,cle)).length,c[cle])});
test('champ déclaré inconnu par la source : l’état et l’adresse restent à compléter',()=>{const s=st('g',{source:{unknownFields:['status','address']}});assert.equal(manque(s,'etat'),true);assert.equal(manque(s,'adresse'),true);assert.equal(manque(s,'services'),false)});
