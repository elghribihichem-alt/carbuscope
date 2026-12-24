import {Prisma, PrismaClient} from '@prisma/client'
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'

const root=process.cwd(), index=process.argv.indexOf('--database')
const target=path.resolve(root,index>=0?process.argv[index+1]:'db/custom.db')
if(!target.startsWith(root+path.sep)||!fs.existsSync(target))throw new Error('Base existante dans le projet requise.')
const db=new PrismaClient({datasourceUrl:'file:'+target.replaceAll('\\','/')})
const source=fs.readFileSync('src/lib/tenant/models.ts','utf8')
const names=JSON.parse(source.match(/TENANT_PRIVATE_MODELS = ([\s\S]*?) as const/)[1])
const apply=process.argv.includes('--apply')
try{
 const brands=await db.brand.findMany({where:{slug:{in:['totalenergies','shell','ola','agil','staroil']}},orderBy:{slug:'asc'}})
 if(brands.length!==5)throw new Error('Les cinq enseignes doivent exister.')
 const bySlug=new Map(brands.map(b=>[b.slug,b])), rows=new Map(), parent=new Map()
 const key=(name,id)=>name+':'+id
 const find=k=>{let p=parent.get(k);if(p!==k){p=find(p);parent.set(k,p)}return p}
 const join=(a,b)=>{if(parent.has(a)&&parent.has(b))parent.set(find(a),find(b))}
 for(const name of names){const data=await db[name[0].toLowerCase()+name.slice(1)].findMany();for(const row of data){const k=key(name,row.id??row.userId);rows.set(k,{name,row});parent.set(k,k)}}
 for(const [k,{name,row}] of rows){const model=Prisma.dmmf.datamodel.models.find(m=>m.name===name);for(const f of model.fields){if(f.kind==='object'&&names.includes(f.type)&&f.relationFromFields?.length===1&&f.relationToFields?.[0]==='id'&&row[f.relationFromFields[0]])join(k,key(f.type,row[f.relationFromFields[0]]))}}
 const groups=new Map();for(const [k,value] of rows){const p=find(k);if(!groups.has(p))groups.set(p,[]);groups.get(p).push(value)}
 const assigned=Object.fromEntries(brands.map(b=>[b.id,0])), byModel={}, changes=[], conflicts=[], retained=[]
 for(const group of [...groups.values()].sort((a,b)=>String(a[0].row.id??a[0].row.userId).localeCompare(String(b[0].row.id??b[0].row.userId)))){
  const missing=group.filter(v=>!v.row.tenantId);if(!missing.length)continue
  if(group.some(v=>v.name==='MediaMemberSetting')){const member=await db.user.findUnique({where:{id:group[0].row.userId}});if(!member?.tenantId){retained.push({model:'MediaMemberSetting',reason:'Paramètre personnel sans membre client actif rattachable'});continue}}
  const owners=[...new Set(group.map(v=>v.row.tenantId).filter(Boolean))]
  if(owners.length>1){conflicts.push(group.map(v=>({model:v.name,id:v.row.id,tenantId:v.row.tenantId})));continue}
  const hints=group.map(v=>bySlug.get(v.row.brandSlug)||bySlug.get(v.row.brandThreat)).filter(Boolean)
  const family=['MobilityHub','FieldAgent','Mission','ShadowPoint'].find(name=>group.some(v=>v.name===name))??group[0].name
  byModel[family]??=Object.fromEntries(brands.map(b=>[b.id,0]))
  const tenantId=owners[0]??hints[0]?.id??brands.toSorted((a,b)=>byModel[family][a.id]-byModel[family][b.id]||assigned[a.id]-assigned[b.id]||a.slug.localeCompare(b.slug))[0].id
  if(tenantId in byModel[family])byModel[family][tenantId]++
  const reason=owners.length?'PARENT_OWNER':hints.length?'EXISTING_BRAND_HINT':'USER_AUTHORIZED_DISTRIBUTION'
  for(const {name,row} of missing){changes.push({model:name,id:row.id??row.userId,key:row.id?'id':'userId',tenantId,reason,oldBrandSlug:row.brandSlug??null,hasBrandSlug:'brandSlug' in row});if(tenantId in assigned)assigned[tenantId]++}
 }
 if(conflicts.length)throw new Error('Groupes de propriétaires contradictoires : '+JSON.stringify(conflicts))
 const counts={};for(const change of changes){const slug=brands.find(b=>b.id===change.tenantId)?.slug??change.tenantId;counts[slug]??={};counts[slug][change.model]=(counts[slug][change.model]??0)+1}
 let backup=null
 if(apply&&changes.length){
  backup=path.resolve('local-recovery','legacy-allocation-backup-'+Date.now()+'.db').replaceAll('\\','/')
  await db.$executeRawUnsafe("VACUUM INTO '"+backup.replaceAll("'","''")+"'")
  await db.$transaction(async tx=>{for(const change of changes){const brand=brands.find(b=>b.id===change.tenantId);await tx[change.model[0].toLowerCase()+change.model.slice(1)].update({where:{[change.key]:change.id},data:{tenantId:change.tenantId,...(change.hasBrandSlug&&brand?{brandSlug:brand.slug}:{})}});await tx.tenantDataAudit.create({data:{id:randomUUID(),tenantId:change.tenantId,actorId:'platform-legacy-allocation',actorName:'BLACK BARIL · répartition autorisée',entityType:change.model,entityId:change.id,action:'LEGACY_ASSIGNMENT',before:{tenantId:null,brandSlug:change.oldBrandSlug},after:{tenantId:change.tenantId,reason:change.reason,...(change.hasBrandSlug&&brand?{brandSlug:brand.slug}:{})}}})}}, {timeout:120000})
 }
 const result={ok:true,applied:apply,database:target,backup,total:changes.length,counts,retained,changes}
 fs.mkdirSync('local-recovery',{recursive:true});const report='local-recovery/legacy-allocation-'+(apply?'applied':'plan')+'.json';fs.writeFileSync(report,JSON.stringify(result,null,2));console.log(JSON.stringify({ok:true,applied:apply,total:changes.length,counts,backup,report}))
}catch(error){console.error(error.message);process.exitCode=1}finally{await db.$disconnect()}
