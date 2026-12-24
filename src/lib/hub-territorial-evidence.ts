import {z} from 'zod'
import {GOVERNORATES,territoryKey,tunisToday} from './hubs-workspace'

export const EVIDENCE_METHOD='HUBS-REFERENCES-1'
export const TERRITORIAL_CRITERIA={DEMAND:'Demande documentée',OFFER:'Offre et insuffisances',ACCESSIBILITY:'Accessibilité',CONTEXT:'Contexte d’activité'} as const
export const EVIDENCE_KINDS={REGISTERED_FLEET:'Parc enregistré',TRAFFIC:'Circulation et trafic',SERVICE_OFFER:'Offre de services',ACCESS:'Connexions et obstacles',ACTIVITY:'Pôles et rythmes d’activité',SURVEY:'Enquête',OTHER:'Autre référence'} as const
export const EVIDENCE_NATURES={OBSERVATION:'Observation ou mesure',DECLARATION:'Déclaration',HYPOTHESIS:'Hypothèse'} as const
export const EVIDENCE_LEVELS={COUNTRY:'Tunisie entière',GOVERNORATES:'Gouvernorat(s)',DELEGATION:'Délégation',LOCAL_ZONE:'Secteur local identifié'} as const
export const EVIDENCE_COVERAGE={UNKNOWN:'Couverture inconnue',PARTIAL:'Couverture partielle',COMPLETE_REPORTED:'Recensement déclaré complet'} as const
export const EVIDENCE_STATES={TO_DOCUMENT:'À compléter',SOURCED:'Référence sourcée'} as const
const text=(max:number)=>z.string().trim().max(max)
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>{const date=new Date(value+'T12:00:00Z');return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value&&value<=tunisToday()},'Une date de référence est invalide ou future.')
export const territorialEvidence=z.object({
 id:z.string().uuid(),criterion:z.enum(['DEMAND','OFFER','ACCESSIBILITY','CONTEXT']),
 kind:z.enum(['REGISTERED_FLEET','TRAFFIC','SERVICE_OFFER','ACCESS','ACTIVITY','SURVEY','OTHER']),
 title:z.string().trim().min(3,'Nommez chaque référence en trois caractères au moins.').max(160),
 status:z.enum(['TO_DOCUMENT','SOURCED']),nature:z.enum(['OBSERVATION','DECLARATION','HYPOTHESIS']),
 source:text(300),sourceOn:day.nullable(),periodFrom:day.nullable(),periodTo:day.nullable(),
 level:z.enum(['COUNTRY','GOVERNORATES','DELEGATION','LOCAL_ZONE']),governorates:z.array(z.enum(GOVERNORATES)).max(24),territoryLabel:text(160),
 value:z.number().finite().nonnegative().max(1e12).nullable(),unit:text(80),
 sampleSize:z.number().int().min(1).max(1e9).nullable(),methodology:text(700),
 coverage:z.enum(['UNKNOWN','PARTIAL','COMPLETE_REPORTED']),finding:text(1200),limitations:text(1000)
}).strict().superRefine((v,c)=>{
 const issue=(message:string)=>c.addIssue({code:'custom',message})
 if(new Set(v.governorates).size!==v.governorates.length)issue('La référence contient des gouvernorats répétés.')
 if(v.level==='COUNTRY'&&v.governorates.length)issue('Une référence nationale ne doit pas porter une sélection de gouvernorats.')
 if(v.level!=='COUNTRY'&&!v.governorates.length)issue('Précisez les gouvernorats réellement couverts par la référence.')
 if(v.level==='DELEGATION'&&v.governorates.length!==1)issue('Une délégation doit relever d’un seul gouvernorat.')
 if(['DELEGATION','LOCAL_ZONE'].includes(v.level)&&v.territoryLabel.length<3)issue('Nommez précisément la délégation ou le secteur de la source.')
 if(v.periodFrom&&v.periodTo&&v.periodTo<v.periodFrom)issue('La fin de période précède son début.')
 if(v.kind==='REGISTERED_FLEET'&&v.criterion!=='DEMAND')issue('Le parc enregistré relève de la demande, sans attribution de points à un autre critère.')
 if(v.kind==='REGISTERED_FLEET'&&v.value!==null&&(!Number.isInteger(v.value)||v.unit!=='véhicules enregistrés'))issue('Un parc est un nombre entier de véhicules enregistrés, sans conversion en trafic journalier.')
 if(v.kind==='TRAFFIC'&&v.criterion!=='ACCESSIBILITY')issue('Le relevé de circulation relève de l’accessibilité dans cette grille.')
 if(v.kind==='SERVICE_OFFER'&&v.criterion!=='OFFER')issue('Le recensement de services relève de l’offre et de ses insuffisances.')
 if(v.kind==='ACCESS'&&v.criterion!=='ACCESSIBILITY')issue('Les connexions et obstacles relèvent de l’accessibilité.')
 if(v.kind==='ACTIVITY'&&v.criterion!=='CONTEXT')issue('Les pôles et rythmes d’activité relèvent du contexte.')
 if(v.value!==null&&!v.unit.trim())issue('Une valeur chiffrée exige une unité explicite.')
 if(v.kind!=='SURVEY'&&v.sampleSize!==null)issue('Un effectif de répondants ne concerne qu’une enquête.')
 if(v.status==='SOURCED'){
  if(v.source.length<8||!v.sourceOn||!v.periodFrom||!v.periodTo||v.finding.length<10)issue('Une référence sourcée exige une source précise, sa date, une période et un constat de dix caractères au moins.')
  if(v.kind==='SURVEY'&&(v.sampleSize===null||v.methodology.length<10))issue('Une enquête sourcée exige le nombre de répondants et un protocole explicite.')
 }
})
export type TerritorialEvidence=z.infer<typeof territorialEvidence>
export type TerritorialCriterion=keyof typeof TERRITORIAL_CRITERIA
export function blankEvidence(criterion:TerritorialCriterion,governorates:string[]):TerritorialEvidence{
 return {id:crypto.randomUUID(),criterion,kind:'OTHER',title:'',status:'TO_DOCUMENT',nature:'OBSERVATION',source:'',sourceOn:null,periodFrom:null,periodTo:null,level:'GOVERNORATES',governorates:GOVERNORATES.filter(g=>governorates.includes(g)),territoryLabel:'',value:null,unit:'',sampleSize:null,methodology:'',coverage:'UNKNOWN',finding:'',limitations:''}
}
export function evidenceTerritory(e:TerritorialEvidence,nom:(gouvernorat:string)=>string=g=>g){return e.level==='COUNTRY'?'Tunisie entière':e.governorates.map(nom).join(' · ')+(e.territoryLabel?' / '+e.territoryLabel:'')}
export function evidenceWarnings(e:TerritorialEvidence,referenceOn:string){
 const warnings:string[]=[]
 if(e.status!=='SOURCED')warnings.push('Référence à compléter ; elle ne compte pas parmi les constats sourcés.')
 if(e.nature==='HYPOTHESIS')warnings.push('Hypothèse distincte des observations et déclarations ; aucune preuve de demande acquise.')
 if(e.level==='COUNTRY')warnings.push('Contexte national : aucune répartition artificielle vers le territoire étudié.')
 if(e.level==='DELEGATION'||e.level==='LOCAL_ZONE')warnings.push('Constat local : il ne représente pas automatiquement tout le gouvernorat.')
 if(e.sourceOn&&e.sourceOn>referenceOn||e.periodTo&&e.periodTo>referenceOn)warnings.push('Cette référence est postérieure à la date de référence de l’étude.')
 if(e.coverage==='UNKNOWN')warnings.push('Couverture inconnue : l’absence de points recensés ne démontre pas une absence sur le terrain.')
 if(e.kind==='REGISTERED_FLEET')warnings.push('Stock de véhicules enregistrés ; ce nombre n’est ni un flux quotidien ni une clientèle acquise.')
 return warnings
}
export function evidenceSummary(entries:TerritorialEvidence[]){
 const sourced=entries.filter(e=>e.status==='SOURCED'&&e.nature!=='HYPOTHESIS'&&territorialEvidence.safeParse(e).success)
 // Count references, never sum populations, traffic or respondents across overlapping sources.
 const sourceKey=(e:TerritorialEvidence)=>territoryKey(e.source)+'|'+e.sourceOn
 return {total:entries.length,sourced:sourced.length,uniqueSources:new Set(sourced.map(sourceKey)).size,pending:entries.filter(e=>e.status!=='SOURCED').length,hypotheses:entries.filter(e=>e.nature==='HYPOTHESIS').length,criteria:(Object.keys(TERRITORIAL_CRITERIA) as TerritorialCriterion[]).map(criterion=>({criterion,entries:entries.filter(e=>e.criterion===criterion).length,sourced:sourced.filter(e=>e.criterion===criterion).length}))}
}
