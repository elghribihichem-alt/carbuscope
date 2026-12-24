import {PrismaClient} from '@prisma/client'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
const database=path.resolve(process.argv[2]??'')
if(!database.includes(path.sep+'local-recovery'+path.sep)||!fs.existsSync(database))throw new Error('Copie de recette requise.')
const db=new PrismaClient({datasourceUrl:'file:'+database.replaceAll('\\','/')})
const api=async(url,options={})=>fetch('http://localhost:3001'+url,options)
try{
 const {comptes}=await(await api('/api/auth/accounts')).json()
 const first=comptes.find(account=>account.brandSlug==='agil'&&account.role==='ADMIN'&&!account.totpEnabled)
 const second=comptes.find(account=>account.brandSlug&&account.brandSlug!==first.brandSlug&&account.role==='ADMIN'&&!account.totpEnabled)
 assert.ok(second)
 const login=async account=>{const response=await api('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:account.email,password:'carbuscope'})});assert.equal(response.status,200);return {cookie:response.headers.get('set-cookie').split(';')[0],user:(await response.json()).user}}
 const a=await login(first),b=await login(second)
 const fixture=await db.zoneAlert.create({data:{tenantId:a.user.tenantId,gouvernorat:'QA Radar',type:'OPPORTUNITE',score:90,threshold:70,message:'Recette privée'}})
 const response=await api('/api/radar/alerts',{headers:{cookie:a.cookie}});assert.equal(response.status,200,await response.clone().text());const alertsA=await response.json();assert.ok(alertsA.alerts.some(alert=>alert.id===fixture.id))
 const responseB=await api('/api/radar/alerts',{headers:{cookie:b.cookie}});assert.equal(responseB.status,200,await responseB.clone().text());const alertsB=await responseB.json();assert.ok(!alertsB.alerts.some(alert=>alert.id===fixture.id))
 assert.equal((await api('/api/radar/alerts',{method:'PATCH',headers:{cookie:b.cookie,'content-type':'application/json'},body:JSON.stringify({id:fixture.id,acknowledged:true})})).status,404)
 assert.equal((await api('/api/radar/alerts',{method:'PATCH',headers:{cookie:a.cookie,'content-type':'application/json'},body:JSON.stringify({id:fixture.id,acknowledged:true})})).status,200)
 assert.equal((await db.zoneAlert.findUniqueOrThrow({where:{id:fixture.id}})).acknowledged,true)
 assert.equal((await api('/api/radar/alerts')).status,401)
 fs.writeFileSync('local-recovery/radar-tenant-qa.json',JSON.stringify({ok:true,checks:['Détection Radar opérationnelle pour deux tenants','Alertes et acquittements privés','Acquittement étranger 404','Lecture anonyme 401']},null,2));console.log('Radar : détection et acquittements isolés, contrôles réussis.')
}finally{await db.$disconnect()}
