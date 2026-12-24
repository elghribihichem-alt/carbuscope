import {NextResponse} from 'next/server'
import {platformDb} from '@/lib/db'
import {getSessionUser} from '@/lib/auth'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {auditFilter} from '@/lib/tenant/audit-query'
import * as XLSX from 'xlsx'
export const dynamic='force-dynamic'
const safe=(s:string)=>/^[\s]*[=+@-]/.test(s)?"'"+s:s
const xml=(s:string)=>s.replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]!)).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'')
export const GET=withMatrix(async(req:Request)=>{
 const actor=await getSessionUser();if(!actor?.tenantId)return NextResponse.json({error:'Session enseigne requise.'},{status:403})
 const params=new URL(req.url).searchParams,format=params.get('format')??'json'
 if(!['csv','xml','json','xlsx','md'].includes(format))return NextResponse.json({error:'Format invalide.'},{status:400})
 let where;try{where=auditFilter(params,actor.tenantId)}catch(error){return NextResponse.json({error:error instanceof Error?error.message:'Filtre invalide.'},{status:400})}
 const snapshot=params.get('snapshot');if(snapshot){if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(snapshot)||!Number.isFinite(Date.parse(snapshot)))return NextResponse.json({error:'Instantané invalide.'},{status:400});where={AND:[where,{createdAt:{lte:new Date(snapshot)}}]}}
 const limit=10000,events=await platformDb.tenantDataAudit.findMany({where,orderBy:[{createdAt:'desc'},{id:'desc'}],take:limit+1})
 if(events.length>limit)return NextResponse.json({error:'Plus de 10 000 événements. Réduisez la période pour exporter sans troncature.'},{status:422})
 const rows=events.map(e=>({id:e.id,date:e.createdAt.toISOString(),acteur:e.actorName,acteurId:e.actorId,type:e.entityType,cible:e.entityId,action:e.action,avant:JSON.stringify(e.before),apres:JSON.stringify(e.after)}))
 const columns=['id','date','acteur','acteurId','type','cible','action','avant','apres'] as const
 let body:BodyInit,mime:string
 if(format==='json'){body=JSON.stringify({exportedAt:new Date().toISOString(),tenantId:actor.tenantId,count:rows.length,events:rows},null,2);mime='application/json'}
 else if(format==='xml'){body='<?xml version="1.0" encoding="UTF-8"?><historique>'+rows.map(row=>'<evenement>'+columns.map(key=>`<${key}>${xml(row[key])}</${key}>`).join('')+'</evenement>').join('')+'</historique>';mime='application/xml'}
 else if(format==='md'){const cell=(s:string)=>s.replace(/\\/g,'\\\\').replace(/\|/g,'\\|').replace(/[\r\n]/g,' ');body='# Historique BLACK BARIL\n\n| '+columns.join(' | ')+' |\n| '+columns.map(()=>'---').join(' | ')+' |\n'+rows.map(row=>'| '+columns.map(key=>cell(row[key])).join(' | ')+' |').join('\n');mime='text/markdown'}
 else if(format==='csv'){body='\ufeff'+[columns.join(';'),...rows.map(row=>columns.map(key=>'"'+safe(row[key]).replace(/"/g,'""')+'"').join(';'))].join('\r\n');mime='text/csv'}
 else{const sheet=XLSX.utils.json_to_sheet(rows.map(row=>Object.fromEntries(columns.map(key=>[key,safe(row[key])]))),{header:[...columns]});const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,sheet,'Historique');body=new Uint8Array(XLSX.write(book,{type:'buffer',bookType:'xlsx'}));mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}
 return new Response(body,{headers:{'Content-Type':mime+(format==='xlsx'?'':'; charset=utf-8'),'Content-Disposition':`attachment; filename="black-baril-historique.${format}"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
})
