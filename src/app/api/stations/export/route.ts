import {NextResponse} from 'next/server'
import {z} from 'zod'
import {loadTenantStations} from '@/lib/tenant/stations'
import {serializeStation} from '@/lib/serialize'
import {buildStationsCsv,exportCell} from '@/components/stations/station-utils'
import * as XLSX from 'xlsx'
import {withMatrix} from '@/lib/tenant/matrix-route-guard'
import {getSessionUser} from '@/lib/auth'
import {STATUS_LABELS,SERVICE_LABELS,type StationDTO} from '@/lib/types'
import {stationFieldKnown} from '@/lib/station-source'
import {calculerProximites,positionApprochee,positionExploitable} from '@/lib/proximite-stations'
import {nomDelegStation,nomGouvStation} from '@/lib/territoire/station'
import {casseNomStation} from '@/lib/libelles-station'
import {REPERES,SITUATIONS,situationConfirmee} from '@/lib/situation'
import {libelleClasse,origineClasse} from '@/lib/station-classification'

export const dynamic='force-dynamic'

/**
 * Export des stations (13 déc. 2026).
 * CSV : inchangé (séparateur « ; », tableurs FR).
 * Excel : un vrai classeur — colonnes typées (nombres et dates réels, cellule vide
 * quand la donnée est inconnue, jamais « Non renseigné » dans une colonne chiffrée),
 * largeurs, filtre automatique, en-tête figé, colonnes de concurrence, et une
 * feuille « Contexte » (auteur, date, filtres, définitions).
 */
type Colonne={titre:string;largeur:number;valeur:(s:StationDTO)=>string|number|Date|null;format?:string}
function colonnes(prox:ReturnType<typeof calculerProximites>):Colonne[]{
 const p=(s:StationDTO)=>prox.get(s.id)
 const date=(v:string|null|undefined)=>{if(!v)return null;const d=new Date(v);return Number.isNaN(d.getTime())?null:d}
 return [
  {titre:'Code',largeur:16,valeur:s=>s.code},
  {titre:'Nom',largeur:30,valeur:s=>casseNomStation(s.name)},
  {titre:'Nom (source)',largeur:30,valeur:s=>s.name},
  {titre:'Enseigne',largeur:14,valeur:s=>s.brandName},
  {titre:'Gouvernorat',largeur:14,valeur:s=>nomGouvStation(s)||null},
  {titre:'Délégation',largeur:20,valeur:s=>nomDelegStation(s)||null},
  {titre:'Adresse',largeur:32,valeur:s=>s.address||null},
  {titre:'Latitude',largeur:11,valeur:s=>positionExploitable(s)?s.lat:null,format:'0.000000'},
  {titre:'Longitude',largeur:11,valeur:s=>positionExploitable(s)?s.lng:null,format:'0.000000'},
  {titre:'Qualité de la position',largeur:22,valeur:s=>!positionExploitable(s)?'À compléter':positionApprochee(s)?'Approximative (à relever)':'Livrée'},
  {titre:'Code gouvernorat',largeur:14,valeur:s=>s.governorateCode??null},
  {titre:'Code délégation',largeur:20,valeur:s=>s.delegationCode??null},
  {titre:'État',largeur:20,valeur:s=>s.status==='UNKNOWN'||!stationFieldKnown(s,'status')?'À établir':STATUS_LABELS[s.status]??s.status},
  {titre:'Concurrent le plus proche',largeur:16,valeur:s=>p(s)?.concurrent?.brandName??null},
  {titre:'Distance concurrent (km)',largeur:13,valeur:s=>p(s)?.concurrent?Math.round(p(s)!.concurrent!.distanceKm*100)/100:null,format:'0.00'},
  {titre:'Concurrents à 2 km',largeur:11,valeur:s=>p(s)?p(s)!.concurrents2km:null,format:'0'},
  {titre:'Concurrents à 5 km',largeur:11,valeur:s=>p(s)?p(s)!.concurrents5km:null,format:'0'},
  {titre:'Même enseigne la plus proche (km)',largeur:14,valeur:s=>p(s)?.memeEnseigneKm!=null?Math.round(p(s)!.memeEnseigneKm!*100)/100:null,format:'0.00'},
  {titre:'Trafic captif (véh./j)',largeur:12,valeur:s=>stationFieldKnown(s,'traffic')?s.traffic:null,format:'#,##0'},
  {titre:'24h/24',largeur:8,valeur:s=>stationFieldKnown(s,'open24')?(s.open24?'Oui':'Non'):null},
  {titre:'7j/7',largeur:8,valeur:s=>stationFieldKnown(s,'open7j')?(s.open7j?'Oui':'Non'):null},
  {titre:'Nombre de services',largeur:10,valeur:s=>stationFieldKnown(s,'services')||s.services.length?s.services.length:null,format:'0'},
  {titre:'Services',largeur:40,valeur:s=>s.services.map(k=>SERVICE_LABELS[k]??k).join(', ')||null},
  {titre:'Note moyenne',largeur:9,valeur:s=>s.reviewsCount?s.rating:null,format:'0.0'},
  {titre:'Avis',largeur:7,valeur:s=>s.reviewsCount,format:'0'},
  {titre:'Classe',largeur:14,valeur:libelleClasse},
  {titre:'Score / 100',largeur:9,valeur:s=>s.classification?.score??null,format:'0.0'},
  {titre:'Origine de la classe',largeur:20,valeur:s=>origineClasse(s)||null},
  {titre:'Dernière vérification',largeur:13,valeur:s=>date(s.lastVerified),format:'dd/mm/yyyy'},
  {titre:'Vérifié par',largeur:18,valeur:s=>s.verifiedBy||null},
  {titre:'Réseau routier',largeur:16,valeur:s=>(s.roadLinks??[]).map(l=>l.code).join(', ')||null},
  {titre:'Situation',largeur:16,valeur:s=>s.situation?SITUATIONS[s.situation].libelle:'À établir'},
  {titre:'Situation confirmée',largeur:12,valeur:s=>s.situation?(situationConfirmee(s)?'Oui':'Non'):null},
  {titre:'Repères',largeur:24,valeur:s=>(s.reperes??[]).map(k=>REPERES[k]).join(', ')||null},
  {titre:'Fichier source',largeur:28,valeur:s=>s.source?.file??null},
  {titre:'Ligne source',largeur:8,valeur:s=>s.source?.row??null,format:'0'},
  {titre:'Date de livraison',largeur:13,valeur:s=>date(s.source?.deliveryDate),format:'dd/mm/yyyy'},
 ]
}

function classeur(stations:StationDTO[],reseau:StationDTO[],auteur:string,espace:string,contexte:string){
 const prox=calculerProximites(reseau),cols=colonnes(prox)
 const ws:XLSX.WorkSheet={}
 const ref=(c:number,r:number)=>XLSX.utils.encode_cell({c,r})
 cols.forEach((col,c)=>{ws[ref(c,0)]={t:'s',v:col.titre}})
 stations.forEach((s,i)=>cols.forEach((col,c)=>{
  const v=col.valeur(s)
  if(v===null||v==='')return
  ws[ref(c,i+1)]=v instanceof Date?{t:'d',v,z:col.format??'dd/mm/yyyy'}:typeof v==='number'?{t:'n',v,...(col.format?{z:col.format}:{})}:{t:'s',v:exportCell(v)}
 }))
 const fin=ref(cols.length-1,stations.length)
 ws['!ref']=`A1:${fin}`
 ws['!cols']=cols.map(c=>({wch:c.largeur}))
 ws['!autofilter']={ref:`A1:${fin}`}
 ;(ws as Record<string,unknown>)['!views']=[{state:'frozen',ySplit:1,xSplit:2,topLeftCell:'C2'}]
 const maintenant=new Date()
 const ctx=XLSX.utils.aoa_to_sheet([
  ['BLACK BARIL · Export des stations'],[],
  ['Espace',espace],['Généré par',auteur],['Généré le',maintenant.toLocaleString('fr-FR',{timeZone:'Africa/Tunis',dateStyle:'long',timeStyle:'short'})],
  ['Stations exportées',stations.length],['Périmètre et filtres',contexte||'Non précisé'],[],
  ['Définitions'],
  ['Cellule vide','Donnée non renseignée dans la source (ce n’est pas un zéro).'],
  ['État « À établir »','Aucun état connu : la station est comptée comme présente dans les calculs de concurrence.'],
  ['Distances','À vol d’oiseau, calculées sur tout le référentiel accessible à votre espace.'],
  ['Concurrent','Station d’une autre enseigne, en service ou à l’état non établi.'],
  ['Position approximative','Point livré par défaut (partagé par plusieurs stations) ou à moins de 10 m d’une autre : coordonnées conservées, mais exclues des distances.'],
  ['Situation','Où la station est placée (autoroute, porte de ville, grande route, centre-ville, quartier, village). « Non » confirmée : proposition calculée, à vérifier.'],
  ['Nom (source)','Nom tel que livré dans le fichier source ; « Nom » est sa forme lisible.'],
  [],['Diffusion restreinte','Données réservées à votre espace ; ne pas transmettre hors de l’enseigne.'],
 ])
 ctx['!cols']=[{wch:24},{wch:90}]
 const book=XLSX.utils.book_new()
 XLSX.utils.book_append_sheet(book,ws,'Stations')
 XLSX.utils.book_append_sheet(book,ctx,'Contexte')
 book.Props={Title:'BLACK BARIL · Stations',Author:auteur,Company:'BLACK BARIL',CreatedDate:maintenant}
 return XLSX.write(book,{type:'buffer',bookType:'xlsx',cellDates:true}) as Buffer
}

export const POST=withMatrix(async(req:Request)=>{
 const input=z.object({ids:z.array(z.string().min(1).max(120)).min(1).max(10000),format:z.enum(['csv','xlsx']).default('csv'),contexte:z.string().max(600).optional()}).strict().safeParse(await req.json().catch(()=>null))
 if(!input.success)return NextResponse.json({error:'Sélection invalide.'},{status:400})
 const all=await loadTenantStations()
 const rows=new Map(all.map(row=>[row.id,row]))
 const selected=[...new Set(input.data.ids)].map(id=>rows.get(id))
 if(selected.some(row=>!row))return NextResponse.json({error:'Une station de la sélection est hors de votre périmètre.'},{status:403})
 const stations=selected.map(row=>serializeStation(row!))
 if(input.data.format==='xlsx'){
  const user=await getSessionUser()
  const reseau=all.map(row=>serializeStation(row))
  const espace=user?.brandName??(user?.role==='SUPER_ADMIN'?'Plateforme':'Espace')
  const contenu=classeur(stations,reseau,user?.name??'Utilisateur',espace,input.data.contexte??'')
  return new Response(new Uint8Array(contenu),{headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="black-baril-stations.xlsx"','X-Export-Count':String(stations.length),'Cache-Control':'private, no-store'}})
 }
 return NextResponse.json({csv:buildStationsCsv(stations),count:stations.length})
})
