import {jsPDF} from 'jspdf'
import autoTable from 'jspdf-autotable'
import {DIMENSIONS,MEASURES,NETWORK_BRANDS,REPORT_STATES,type ReportState,type StatisticsSnapshot} from './station-statistics'
import {SERVICE_LABELS,STATUS_LABELS} from './types'

// Built-in Helvetica supports French accents; normalize typographic characters.
const text=(value:string)=>value.replace(/[’‘]/g,"'").replace(/[–—]/g,'-').replace(/\u202f|\u00a0/g,' ').replace(/…/g,'...')
export function statisticsPdf(snapshot:StatisticsSnapshot,title:string,state:ReportState,version:number,author:string,nomLieu:(code:string)=>string|null|undefined=()=>null){
 const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a4'}),{result:r,definition:d}=snapshot
 const color:[number,number,number]=[18,59,83],percent=d.measure==='share'||d.measure==='coverage',densite=d.measure==='density'
 const format=(v:number)=>v.toLocaleString('fr-FR',{maximumFractionDigits:percent||densite?1:0})+(percent?' %':'')
 const filterValue=(key:string,value:string)=>key==='scope'?({own:'Mon enseigne',all:'Toutes les enseignes',competitors:'Concurrents'}[value as 'own']):key==='district'?snapshot.districts.find(g=>g.id===value)?.name??value:key==='status'?STATUS_LABELS[value]??value:key==='service'?SERVICE_LABELS[value]??value:key==='governorate'||key==='delegation'?nomLieu(value)??value:value==='unrated'?'Non évaluées':value==='unassigned'?'Rattachement non renseigné':value
 const filterText=Object.entries(d.filters).filter(([key,value])=>key==='scope'||value!==''&&value!=='all').map(([key,value])=>`${({scope:'Réseau',status:'État',search:'Recherche',district:'District',governorate:'Gouvernorat',delegation:'Délégation',category:'Catégorie',service:'Service',road:'Axe'} as Record<string,string>)[key]} : ${filterValue(key,value)}`).join(' / ')
 doc.setFillColor(...color);doc.rect(0,0,297,23,'F');doc.setTextColor(255);doc.setFontSize(17);doc.text('BLACK BARIL',12,13);doc.setFontSize(9);doc.text(text(`${REPORT_STATES[state].toUpperCase()} · v${version}`),285,13,{align:'right'})
 doc.setTextColor(...color);doc.setFontSize(16);doc.text(text(title),12,34,{maxWidth:272})
 doc.setFontSize(9);doc.text(text(`${snapshot.tenantName??'Espace enseigne'} - ${DIMENSIONS[d.dimension]}${d.cross!=='none'?` / ${DIMENSIONS[d.cross]}`:''} - ${MEASURES[d.measure]}${d.measure==='coverage'?` (${SERVICE_LABELS[d.service]??d.service})`:''}`),12,47)
 const comparisonText=r.comparison?` / Comparaison : ${r.comparison.mode==='rivals'?Object.values(NETWORK_BRANDS).join(', '):r.comparison.lines.map(line=>line.label).join(', ')} (${r.comparison.mode==='rivals'?'enseigne / concurrents reunis':r.comparison.mode==='all'?'cinq enseignes':'selection libre'})`:''
 const filters=doc.splitTextToSize(text(filterText+comparisonText+(r.drillLabel?` / Groupe : ${r.drillLabel}`:'')),273)
 doc.setTextColor(80);doc.text(filters,12,54)
 const y=58+filters.length*4
 doc.setFontSize(11);doc.text(text(`${r.total} stations    |    ${(r.statusKnown??r.total)<r.total?'activité partiellement ou non renseignée':r.active+' actives'}    |    ${r.brands} enseignes    |    ${r.missing} sans information sur la dimension`),12,y)
 const top=r.groups.slice(0,12),max=Math.max(1,...top.map(g=>g.value)),chartY=y+8
 for(let i=0;i<top.length;i++){
  const g=top[i],rowY=chartY+i*5.3
  doc.setFontSize(7);doc.text(text(g.label.length>37?g.label.slice(0,34)+'...':g.label),12,rowY+3)
  doc.setFillColor(8,126,139);doc.rect(83,rowY,g.value/max*165,3.6,'F');doc.text(text(format(g.value)),252,rowY+3)
 }
 let tableY=chartY+top.length*5.3+8
 doc.setFontSize(8);doc.text(text(`Graphique : ${top.length} premiers groupes sur ${r.groups.length}. Tableau complet ci-dessous. ${r.overlapping?'Groupes non exclusifs : une station peut figurer plusieurs fois.':''}`),12,tableY,{maxWidth:270});tableY+=10
 const columns=r.columns.filter(c=>c.key!=='total'),wide=columns.length>6
 const head=wide?[DIMENSIONS[d.dimension],d.cross==='none'?'Croisement':DIMENSIONS[d.cross],'Stations',...(d.measure==='count'?[]:[MEASURES[d.measure]])]:[DIMENSIONS[d.dimension],'Stations',...(d.measure==='count'?[]:[MEASURES[d.measure]]),...columns.map(c=>text(c.label))]
 const body=wide?r.groups.flatMap(g=>columns.flatMap(c=>{const cell=g.cells[c.key];return cell?[[text(g.label),text(c.label),cell.count,...(d.measure==='count'?[]:[text(format(cell.value))])]]:[]})):r.groups.map(g=>[text(g.label),g.count,...(d.measure==='count'?[]:[text(format(g.value))]),...columns.map(c=>g.cells[c.key]?text(format(g.cells[c.key].value)):'0')])
 if(wide){doc.setFontSize(8);doc.text('Croisement en lignes pour rester lisible ; combinaisons vides (zero) non listees.',12,tableY);tableY+=7}
 autoTable(doc,{startY:tableY,margin:{left:12,right:12,top:14,bottom:18},head:[head],body,styles:{fontSize:8,cellPadding:2},headStyles:{fillColor:color},alternateRowStyles:{fillColor:[242,247,248]}})
 if(r.comparison){
  const c=r.comparison,pct=(v:number|null)=>v===null?'Non calculable':v.toFixed(1)+' %',gap=(v:number|null)=>v===null?'-':(v>0?'+':'')+v.toFixed(1)+' pts'
  doc.addPage();doc.setTextColor(...color);doc.setFontSize(16);doc.text('Comparaison des enseignes',12,22);doc.setFontSize(10)
  doc.text(text(`Reference : ${c.lines.find(line=>line.key===c.reference)?.label??'non disponible'} / Service : ${SERVICE_LABELS[c.service]??c.service}`),12,33)
  autoTable(doc,{startY:42,margin:{left:12,right:12,bottom:18},head:[['Enseigne','Stations','En activite','Service mentionne','Services renseignes','Fiches classees','Axes renseignes','Ecart activite','Ecart service']],body:c.lines.map(line=>[text(line.label),line.total,pct(line.activeRate)+` (${line.active}/${line.total})`,pct(line.serviceRate)+` (${line.servicePresent}/${line.total})`,`${line.servicesKnown}/${line.total}`,`${line.classified}/${line.total}`,`${line.roadAssigned}/${line.total}`,gap(line.activeGap),gap(line.serviceGap)]),styles:{fontSize:8,cellPadding:2},headStyles:{fillColor:color}})
  const note='Memes filtres pour tous les reseaux autorises. Taux calcules sur les effectifs de chaque ligne ; concurrents reunis ponderes par leurs stations. Ecarts en points de pourcentage. Aucun classement de performance ni part de marche des ventes. Service non mentionne : information a verifier.'
  const finalY=(doc as jsPDF&{lastAutoTable:{finalY:number}}).lastAutoTable.finalY
  doc.setFontSize(9);doc.text(doc.splitTextToSize(note,270),12,finalY+10)
 }
 doc.addPage();doc.setTextColor(...color);doc.setFontSize(16);doc.text('Sources, contexte et méthode',12,22);doc.setFontSize(10)
 const method=[`Auteur : ${author}`,`Capture serveur : ${new Date(snapshot.generatedAt).toLocaleString('fr-FR',{timeZone:'Africa/Tunis'})} (heure de Tunis)`,`État : ${REPORT_STATES[state]} / version ${version}`,snapshot.source,`Stations uniques : ${r.total}. Les services et axes routiers sont multivalués. Les parts utilisent toujours le nombre de stations uniques du périmètre comme dénominateur.`,`Mentions documentées : fiches mentionnant le service choisi / stations du groupe. Un service absent signifie « non renseigné », sans confirmation d'absence sur le terrain.`,`Dates de vérification déclarées : ${r.verified}/${r.total} fiches ; de ${r.oldestVerification??'non renseigné'} à ${r.latestVerification??'non renseigné'}. Il ne s'agit pas d'une série historique.`,`Catégories renseignées : ${r.classified}/${r.total}. Axes renseignés : ${r.roadAssigned}/${r.total}.`,`Les zéros indiquent un groupe vide ; les attributs manquants restent dans un groupe dédié. Les données de trafic, audiences et évolutions ne sont pas estimées.`,state==='FINAL'||state==='ARCHIVED'?'Résultats figés à la date de capture. Toute correction nécessite un nouveau rapport lié.':'DOCUMENT NON FINALISÉ : résultats susceptibles de changer avant finalisation.']
 let lineY=34;for(const line of method){const lines=doc.splitTextToSize(text(line),270);doc.text(lines,12,lineY);lineY+=lines.length*5+5}
 for(let i=1;i<=doc.getNumberOfPages();i++){doc.setPage(i);doc.setFontSize(8);doc.setTextColor(100);doc.text(text(`BLACK BARIL - ${REPORT_STATES[state]} - ${new Date(snapshot.generatedAt).toLocaleDateString('fr-FR')} - ${i}/${doc.getNumberOfPages()}`),12,202)}
 return new Uint8Array(doc.output('arraybuffer'))
}
