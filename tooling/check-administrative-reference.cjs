const fs=require('node:fs')
const {parseEnv}=require('node:util')
const assert=require('node:assert/strict')
const Module=require('node:module')
const ts=require('typescript')
const {PrismaClient}=require('@prisma/client')

const settings={...process.env}
for(const file of ['.env','.env.local'])if(fs.existsSync(file))Object.assign(settings,parseEnv(fs.readFileSync(file,'utf8')))
const db=new PrismaClient({datasourceUrl:settings.DATABASE_URL,log:[]})
require.extensions['.ts']=(module,file)=>module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file)
const originalLoad=Module._load
Module._load=function(request,parent,...rest){
  if(request==='@/lib/db'||request==='./db'&&parent?.filename.endsWith('administrative-reference.ts'))return {platformDb:db}
  if(request.startsWith('@/'))request=require('node:path').resolve(__dirname,'../src',request.slice(2))+'.ts'
  return originalLoad.call(this,request,parent,...rest)
}
const {administrativeBoundaries,districtBoundaries,locateAdministrativeArea}=require('../src/lib/administrative-reference.ts')
const {DEFAULT_DISTRICTS}=require('../src/lib/tenant/districts.ts')
const {boundaryQuery,locationQuery}=require('../src/lib/administrative-contract.ts')
const {matrixRoutePolicy}=require('../src/lib/tenant/matrix-routes.ts')
const {allows}=require('../src/lib/tenant/matrix-policy.ts')

async function run(){
  let checks=0
  function check(value,message){assert.ok(value,message);checks++}
  for(const value of [{},{lat:'',lng:'10'},{lat:'NaN',lng:'10'},{lat:'91',lng:'10'},{lat:'36',lng:'Infinity'}])check(!locationQuery.safeParse(value).success,'Reject malformed coordinates')
  check(locationQuery.safeParse({lat:'0',lng:'0'}).success,'Accept valid zero coordinates as outside')
  check(!boundaryQuery.safeParse({level:'city'}).success,'Reject unsupported boundary levels')
  check(!boundaryQuery.safeParse({level:'delegation',governorate:"TN-73';DROP"}).success,'Reject malformed codes')
  for(const path of ['/api/geography/boundaries','/api/geography/locate']){
    const policy=matrixRoutePolicy(path,'GET')
    check(!policy.public&&policy.anyOf?.includes('shadow')&&policy.anyOf.includes('media'),'Authenticated cross-module reference')
    for(const method of ['POST','PATCH','DELETE'])check(!matrixRoutePolicy(path,method).anyOf,'No reference mutations via map routes')
    const access={enabled:true,isOwner:false,disabledModules:[],permissions:{shadow:['read']}}
    check(policy.anyOf.some(module=>allows(access,module)),'Shadow-only profile may read shared boundaries')
    check(!policy.anyOf.some(module=>allows({...access,enabled:false},module)),'Disabled profile denied')
    check(!policy.anyOf.some(module=>allows({...access,disabledModules:['shadow']},module)),'Disabled module denied')
  }
  const governorates=await administrativeBoundaries('governorate')
  const [privileges]=await db.$queryRaw`SELECT has_table_privilege(current_user,'"AdministrativeArea"','UPDATE') AS writable,has_table_privilege(current_user,'"AdministrativeArea"','SELECT') AS readable`
  check(privileges.readable&&!privileges.writable,'Runtime role reads shared reference without write privilege')
  const delegations=await administrativeBoundaries('delegation')
  check(governorates.collection.features.length===24,'24 governorates')
  check(delegations.collection.features.length===279,'279 delegations')
  check(governorates.dataset.version===delegations.dataset.version,'Same active version')
  check(boundaryQuery.safeParse({level:'district'}).success,'District layer accepted')
  const districts=await districtBoundaries(DEFAULT_DISTRICTS)
  check(districts.collection.features.length===6,'Six configured districts')
  check(districts.collection.features.every(feature=>feature.geometry.type==='MultiPolygon'&&feature.properties.level==='district'),'District geometries dissolved as multipolygons')
  const members=districts.collection.features.flatMap(feature=>feature.properties.governorates)
  check(members.length===24&&new Set(members).size===24,'Every governorate belongs to one district')
  check(districts.dataset.version===governorates.dataset.version,'Districts use the active administrative source')
  const changed=structuredClone(DEFAULT_DISTRICTS)
  changed[0].name='Grand Tunis privé'
  changed[0].gouvernorats.push('Nabeul')
  changed[1].gouvernorats=changed[1].gouvernorats.filter(name=>name!=='Nabeul')
  const custom=await districtBoundaries(changed)
  const grandTunis=collection=>collection.features.find(feature=>feature.id==='grand-tunis')
  check(grandTunis(custom.collection).properties.name==='Grand Tunis privé'&&grandTunis(custom.collection).properties.governorates.length===5,'Tenant district regrouping changes its polygon and label')
  check(JSON.stringify(grandTunis(custom.collection).geometry)!==JSON.stringify(grandTunis(districts.collection).geometry),'Regrouping updates the actual outline')
  check(JSON.stringify((await districtBoundaries(DEFAULT_DISTRICTS)).collection)===JSON.stringify(districts.collection),'A custom grouping does not alter another grouping or the shared source')
  const [topology]=await db.$queryRaw`WITH districts AS (
    SELECT ST_SetSRID(ST_GeomFromGeoJSON(f->'geometry'),4326) AS geometry
    FROM jsonb_array_elements(${JSON.stringify(districts.collection.features)}::jsonb) AS f
  ), reference AS (
    SELECT ST_UnaryUnion(ST_Collect(a.geometry)) AS geometry,SUM(ST_Perimeter(a.geometry)) AS perimeter
    FROM "AdministrativeArea" a JOIN "AdministrativeDataset" d ON d.id=a."datasetId" AND d.active WHERE a.level='governorate'
  ) SELECT bool_and(ST_IsValid(d.geometry)) AS valid,
    SUM(ST_Perimeter(d.geometry))<(SELECT perimeter FROM reference) AS dissolved,
    ST_Area(ST_SymDifference(ST_UnaryUnion(ST_Collect(d.geometry)),(SELECT geometry FROM reference))) AS difference FROM districts d`
  check(topology.valid&&topology.dissolved,'District outlines are valid and internal governorate boundaries are removed')
  check(topology.difference<0.001,'Simplified district coverage preserves the country outline within display tolerance')
  const kebili=await administrativeBoundaries('delegation','TN-73')
  check(kebili.collection.features.length===7&&kebili.collection.features.every(f=>f.id.startsWith('DIS-06-TN-73-DE-')),'Corrected Kebili identifiers')
  check(delegations.collection.features.some(f=>f.id==='DIS-05-TN-82-DE-02'&&f.properties.name==='Medenine Sud'),'Medenine Sud')
  check(delegations.collection.features.some(f=>f.id==='DIS-01-TN-11-DE-21'&&f.properties.name==='La Marsa'),'La Marsa')
  check((await administrativeBoundaries('delegation','TN-00')).collection.features.length===0,'Unknown code returns empty set')
  const source=['tunisia-governorates','tunisia-delegations'].flatMap(name=>JSON.parse(fs.readFileSync(`data/administrative/${name}.geojson`,'utf8')).features).map(f=>({code:f.id,geometry:f.geometry}))
  const differences=await db.$queryRaw`SELECT a.code FROM "AdministrativeArea" a JOIN "AdministrativeDataset" d ON d.id=a."datasetId" AND d.active JOIN jsonb_to_recordset(${JSON.stringify(source)}::jsonb) s(code text,geometry jsonb) ON a.code=s.code WHERE ST_AsBinary(a.geometry)<>ST_AsBinary(ST_SetSRID(ST_GeomFromGeoJSON(s.geometry::text),4326))`
  check(differences.length===0,'All 303 stored geometries preserve input coordinates')
  const [inside]=await db.$queryRaw`SELECT ST_Y(p) AS lat,ST_X(p) AS lng FROM (SELECT ST_PointOnSurface(geometry) p FROM "AdministrativeArea" a JOIN "AdministrativeDataset" d ON d.id=a."datasetId" AND d.active WHERE code='DIS-01-TN-11-DE-21') t`
  const located=await locateAdministrativeArea(inside.lat,inside.lng)
  check(located.status==='RESOLVED'&&located.delegations[0].code==='DIS-01-TN-11-DE-21','Interior point resolves on original polygons')
  const [boundary]=await db.$queryRaw`SELECT ST_Y(p) AS lat,ST_X(p) AS lng FROM (SELECT ST_StartPoint(ST_ExteriorRing(ST_GeometryN(geometry,1))) p FROM "AdministrativeArea" a JOIN "AdministrativeDataset" d ON d.id=a."datasetId" AND d.active WHERE code='DIS-01-TN-11-DE-21') t`
  check((await locateAdministrativeArea(boundary.lat,boundary.lng)).status==='REVIEW','Boundary point requires review')
  check((await locateAdministrativeArea(0,0)).status==='OUTSIDE','Atlantic point remains outside')
  check((await locateAdministrativeArea(9,45)).status==='OUTSIDE','Somalia point remains outside')
  const sizes={governorates:Buffer.byteLength(JSON.stringify(governorates)),delegations:Buffer.byteLength(JSON.stringify(delegations))}
  console.log(JSON.stringify({ok:true,checks,version:governorates.dataset.version,responseBytes:sizes,interior:located.delegations[0].name}))
}
run().catch(error=>{console.error(error.code==='ERR_ASSERTION'?error.message:error.code||error.stack||error.name);process.exitCode=1}).finally(()=>db.$disconnect())
