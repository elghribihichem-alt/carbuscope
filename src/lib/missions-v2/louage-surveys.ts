import { observation, validateAnswers, type Observation } from './contracts'
import type { MissionQuestion, MissionTemplate } from './templates'
import type { VisitReport } from './report-contract'

export const LOUAGE_STATION_FORM = 'louage-station-count-v1'
export const LOUAGE_DRIVER_FORM = 'louage-driver-tally-v1'
export const SURVEY_IDS = [LOUAGE_STATION_FORM, LOUAGE_DRIVER_FORM] as const
const q = (id:string,label:string,kind:MissionQuestion['kind'],help:string,extra:Partial<MissionQuestion>={}):MissionQuestion => ({id,label,kind,help,theme:'LOUAGES',required:true,...extra})
const count = (id:string,label:string,help='Saisir un comptage entier. Zéro est une réponse explicite, pas une valeur par défaut.'):MissionQuestion => q(id,label,'NUMBER',help,{integer:true,min:0,max:1000000,unit:'comptages'})
const common = ():MissionQuestion[] => [
 q('survey.start','Début du créneau observé','DATETIME','Date et heure locales du lieu d’enquête ; même référentiel horaire pour tout le recueil.'),
 q('survey.end','Fin du créneau observé','DATETIME','Après le début, sur une durée maximale de 24 heures. Une période plus longue se répartit en plusieurs recueils.'),
 q('survey.protocol','Méthode et périmètre du recueil','TEXT','Préciser lieu, créneaux couverts, source et méthode : observation continue, registre, questionnaires dépouillés ou sélection des répondants. 300 caractères maximum.'),
]
export function louageSurveyTemplates():MissionTemplate[] {
 const station:MissionTemplate = {id:LOUAGE_STATION_FORM,family:'louage-station-count',version:1,name:'Louages · comptage en station',description:'Recueil quantitatif par station et créneau : entrées, ravitaillements et litres documentés. Les périodes restent séparées ; aucune vente n’est déduite des simulations.',ratingScale:10,commentMax:300,questions:[...common(),
  count('station.entries','Entrées de louages','Compter les entrées pendant le créneau. Un même véhicule revenant compte plusieurs entrées.'),
  count('station.fuelings','Entrées ayant donné lieu à ravitaillement','Une entrée avec achat de carburant compte une fois ; inférieur ou égal au nombre d’entrées.'),
  {...count('station.distinct','Véhicules distincts identifiés','Uniquement si la méthode permet de distinguer les véhicules. Sinon choisir « Non observé ».'),allowNotObserved:true},
  count('station.documented','Ravitaillements avec volume documenté','Nombre de ravitaillements dont les litres ont été relevés. Ne pas utiliser le nombre total si certains volumes sont inconnus.'),
  q('station.litres','Litres effectivement documentés','NUMBER','Somme des seuls volumes relevés. Si aucun volume n’est documenté, choisir « Non observé » ou indiquer zéro litre documenté.',{min:0,max:10000000,unit:'L',allowNotObserved:true}),
  q('station.volumeSource','Source des volumes','CHOICE','Préciser la provenance des litres et documenter les limites du relevé.',{choices:['REGISTER','RECEIPTS','DISPENSER','NONE'],choiceLabels:{REGISTER:'Registre de la station',RECEIPTS:'Tickets / justificatifs',DISPENSER:'Relevé de distribution',NONE:'Aucun volume disponible'}}),
  q('station.access','Accès depuis l’axe observé','CHOICE','Constat d’accès réel ; ne pas déduire l’accessibilité d’une distance à vol d’oiseau.',{choices:['EASY','DIFFICULT','INACCESSIBLE'],choiceLabels:{EASY:'Accès praticable',DIFFICULT:'Détour / difficulté observée',INACCESSIBLE:'Accès impraticable'},allowNotObserved:true}),
  q('station.waiting','Attente moyenne observée','NUMBER','Seulement si des durées ont été relevées ; préciser la méthode dans le commentaire.',{min:0,max:1440,unit:'min',allowNotObserved:true}),
  q('station.services','Services utilisés et difficultés constatées','TEXT','Court constat factuel : lavage, boutique, vidange, attente ou indisponibilité. Ne pas transformer une absence de recueil en absence de service.',{required:false,allowNotObserved:true}),
 ]}
 const habits = ['usual.station','usual.brand','usual.other','usual.variable','usual.unknown']
 const reasons = ['reason.access','reason.wait','reason.service','reason.habit','reason.agreement','reason.other','reason.unknown']
 const frequency = ['frequency.daily','frequency.weekly','frequency.other','frequency.unknown']
 const driver:MissionTemplate = {id:LOUAGE_DRIVER_FORM,family:'louage-driver-tally',version:1,name:'Louages · habitudes chauffeurs (bilan agrégé)',description:'Dépouillement de questionnaires sur un créneau. Un répondant distinct par recueil ; une réponse par répartition. Résultats descriptifs de l’échantillon, sans représentativité nationale présumée.',ratingScale:10,commentMax:300,questions:[...common(),
  q('drivers.batch','Référence du lot de questionnaires','TEXT','Code de lot conservé dans votre méthode pour reconnaître une saisie répétée. Ne pas saisir de noms ou d’immatriculations.'),
  {...count('drivers.sample','Chauffeurs distincts interrogés','Nombre de questionnaires uniques inclus dans ce recueil. Les non-réponses par question vont dans la catégorie prévue.'),min:1},
  ...habits.map((id,i)=>count(id,['Station observée habituellement choisie','Autre station de la même enseigne habituellement choisie','Station d’une autre enseigne habituellement choisie','Approvisionnement variable / sans préférence','Habitude : non-réponses'][i],'Une catégorie par chauffeur. La somme de cette répartition doit égaler l’échantillon.')),
  ...reasons.map((id,i)=>count(id,['Motif principal : proximité / accès','Motif principal : attente','Motif principal : accueil / services','Motif principal : habitude','Motif principal : accord commercial','Motif principal : autre','Motif principal : non-réponses'][i],'Retenir un seul motif principal par chauffeur. La somme doit égaler l’échantillon.')),
  ...frequency.map((id,i)=>count(id,['Fréquence : quotidienne','Fréquence : plusieurs fois par semaine','Fréquence : autre','Fréquence : non-réponses'][i],'Fréquence d’approvisionnement déclarée. Une seule catégorie par chauffeur ; somme égale à l’échantillon.')),
 ]}
 return [station,driver]
}
const numeric = (answers:Observation[],id:string) => {const result=answers.find(a=>a.questionId===id)?.result;return result?.kind==='NUMBER'?result.value:null}
const text = (answers:Observation[],id:string) => {const result=answers.find(a=>a.questionId===id)?.result;return result&&'value'in result&&typeof result.value==='string'?result.value:null}
export function checkLouageSurveyAnswers(templateId:string, answers:Observation[]):string[] {
 if(!SURVEY_IDS.some(id=>id===templateId))return []
 const errors:string[]=[],start=text(answers,'survey.start'),end=text(answers,'survey.end')
 if(start&&end){const duration=Date.parse(end+':00Z')-Date.parse(start+':00Z');if(!Number.isFinite(duration)||duration<=0||duration>86400000)errors.push('Le créneau doit être ordonné et durer au maximum 24 heures.')}
 if(templateId===LOUAGE_STATION_FORM){
  const entries=numeric(answers,'station.entries'),fuelings=numeric(answers,'station.fuelings'),distinct=numeric(answers,'station.distinct'),documented=numeric(answers,'station.documented'),litres=numeric(answers,'station.litres'),source=text(answers,'station.volumeSource')
  if(entries!==null&&fuelings!==null&&fuelings>entries)errors.push('Les ravitaillements ne peuvent pas dépasser les entrées.')
  if(entries!==null&&distinct!==null&&(distinct>entries||entries>0&&distinct===0))errors.push('Le nombre de véhicules distincts doit être cohérent avec les entrées.')
  if(fuelings!==null&&documented!==null&&documented>fuelings)errors.push('Les volumes documentés ne peuvent pas concerner plus de ravitaillements que ceux observés.')
  if(documented!==null&&litres!==null&&(documented===0&&litres>0||documented>0&&litres<=0))errors.push('Les litres doivent correspondre aux ravitaillements documentés.')
  if(documented!==null&&documented>0&&answers.some(a=>a.questionId==='station.litres'&&a.result.kind==='NOT_OBSERVED'))errors.push('Des ravitaillements documentés demandent un total de litres relevé.')
  if(source==='NONE'&&documented!==null&&documented>0)errors.push('Une source des volumes est requise lorsque des ravitaillements sont documentés.')
 }else{
  const sample=numeric(answers,'drivers.sample')
  for(const [label,ids]of [['habitudes',['usual.station','usual.brand','usual.other','usual.variable','usual.unknown']],['motifs',['reason.access','reason.wait','reason.service','reason.habit','reason.agreement','reason.other','reason.unknown']],['fréquences',['frequency.daily','frequency.weekly','frequency.other','frequency.unknown']]] as const){
   const values=ids.map(id=>numeric(answers,id));if(sample!==null&&values.every((value):value is number=>value!==null)&&values.reduce((sum,value)=>sum+value,0)!==sample)errors.push(`La répartition des ${label} doit totaliser le nombre de chauffeurs interrogés.`)
  }
 }
 return errors
}
export function surveyLocalNow(now=new Date()):string {
 return new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Tunis',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now).replace(' ','T').slice(0,16)
}
export function surveyPeriodErrors(templateId:string,answers:Observation[],from:string|null,to:string|null,nowLocal?:string):string[]{
 if(!SURVEY_IDS.some(id=>id===templateId))return []
 const start=text(answers,'survey.start'),end=text(answers,'survey.end'),endTime=end?Date.parse(end+':00Z'):NaN
 // End is exclusive: a full day ending at 00:00 next day still belongs to
 // the campaign's last observation day.
 const lastDay=Number.isFinite(endTime)?new Date(endTime-1).toISOString().slice(0,10):end?.slice(0,10)
 const errors=start&&end&&(from&&start.slice(0,10)<from||to&&lastDay!>to)?['Le créneau observé doit rester dans la période de la mission.']:[]
 if(end&&nowLocal&&end>nowLocal)errors.push('Le créneau observé ne peut pas se terminer dans le futur.')
 return errors
}

export type ValidatedLouageSurvey = {
 visitId:string;campaignId:string;campaignTitle:string;stationId:string;kind:'STATION'|'DRIVERS';start:string;end:string;protocol:string;reviewedAt:string
 entries:number|null;fuelings:number|null;distinctVehicles:number|null;documentedFuelings:number|null;documentedLitres:number|null;conversionPercent:number|null;meanDocumentedLitres:number|null;volumeCoveragePercent:number|null
 sample:number|null;batch:string|null;usual:Record<string,number>|null;reasons:Record<string,number>|null;frequency:Record<string,number>|null
 access:string|null;waitingMinutes:number|null;volumeSource:string|null;services:string|null
}
/** Accept only complete canonical survey answers from a validated report. No
 * pooling of periods/samples and no comparison denominator drawn from simulation. */
export function validatedLouageSurvey(report:VisitReport,context:{visitId:string;campaignId:string;campaignTitle:string;stationId:string}):ValidatedLouageSurvey|null {
 const template=louageSurveyTemplates().find(item=>item.id===report?.template?.id)
 if(!template||!report.submittedAt||!Number.isFinite(Date.parse(report.submittedAt))||report.review?.decision!=='VALIDATED'||!Number.isFinite(Date.parse(report.review.reviewedAt))||!Array.isArray(report.answers))return null
 const parsed=report.answers.map(value=>observation.safeParse(value));if(parsed.some(value=>!value.success))return null
 const answers=parsed.flatMap(value=>value.success?[value.data]:[])
 if(validateAnswers(template.questions,answers).length||checkLouageSurveyAnswers(template.id,answers).length)return null
 if(Date.parse(report.review.reviewedAt)<Date.parse(report.submittedAt)||text(answers,'survey.end')!>surveyLocalNow(new Date(report.submittedAt)))return null
 const entries=numeric(answers,'station.entries'),fuelings=numeric(answers,'station.fuelings'),documented=numeric(answers,'station.documented'),litres=numeric(answers,'station.litres')
 const group=(prefix:string)=>Object.fromEntries(answers.filter(a=>a.questionId.startsWith(prefix)&&a.result.kind==='NUMBER').map(a=>[a.questionId.slice(prefix.length),a.result.kind==='NUMBER'?a.result.value:0]))
 return {...context,kind:template.id===LOUAGE_STATION_FORM?'STATION':'DRIVERS',start:text(answers,'survey.start')!,end:text(answers,'survey.end')!,protocol:text(answers,'survey.protocol')!,reviewedAt:report.review.reviewedAt,
  entries,fuelings,distinctVehicles:numeric(answers,'station.distinct'),documentedFuelings:documented,documentedLitres:litres,
  conversionPercent:entries!==null&&entries>0&&fuelings!==null?fuelings/entries*100:null,
  meanDocumentedLitres:documented!==null&&documented>0&&litres!==null?litres/documented:null,
  volumeCoveragePercent:fuelings!==null&&fuelings>0&&documented!==null?documented/fuelings*100:null,
  sample:numeric(answers,'drivers.sample'),batch:text(answers,'drivers.batch'),usual:template.id===LOUAGE_DRIVER_FORM?group('usual.'):null,reasons:template.id===LOUAGE_DRIVER_FORM?group('reason.'):null,frequency:template.id===LOUAGE_DRIVER_FORM?group('frequency.'):null,
  access:text(answers,'station.access'),waitingMinutes:numeric(answers,'station.waiting'),volumeSource:text(answers,'station.volumeSource'),services:text(answers,'station.services'),
 }
}
