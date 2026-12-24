import {observation,validateAnswers,type QuestionRule,type Observation} from './contracts'
import {louageSurveyTemplates,checkLouageSurveyAnswers} from './louage-surveys'
import {watchTemplate} from './watch-template'
export type MissionQuestion=QuestionRule&{label:string;theme:'CLEANLINESS'|'SERVICES'|'WELCOME'|'WAITING'|'LOUAGES'|'WATCH';help:string;choiceLabels?:Record<string,string>}
export type MissionTemplate={id:string;family:string;version:number;name:string;description:string;ratingScale:10;commentMax:300;questions:MissionQuestion[]}
// Published IDs are immutable: changes require a new ID/version, never overwrite v1.
const first:MissionTemplate={id:'cleanliness-services-v1',family:'cleanliness-services',version:1,name:'Propreté et services',description:'Contrôle court des éléments visibles par un visiteur, identique pour votre réseau et les stations concurrentes.',ratingScale:10,commentMax:300,questions:[
 {id:'cleanliness.forecourt.v1',kind:'RATING',required:true,label:'Propreté des abords accessibles',theme:'CLEANLINESS',help:'Observer les déchets, les sols et l’entretien apparent des espaces accessibles au public.'},
 {id:'cleanliness.pumps.v1',kind:'RATING',required:true,label:'Propreté de la zone de distribution',theme:'CLEANLINESS',help:'Évaluer les sols et les équipements visibles de la zone de distribution, sans intervention technique.'},
 {id:'services.toilets-access.v1',kind:'CHOICE',required:true,label:'Accès aux toilettes',theme:'SERVICES',help:'Distinguer absence, fermeture et accès effectivement vérifié.',choices:['ACCESSIBLE','CLOSED','ABSENT'],choiceLabels:{ACCESSIBLE:'Accès vérifié',CLOSED:'Présentes mais fermées / accès refusé',ABSENT:'Absence constatée'},allowNotObserved:true},
 {id:'services.shop-access.v1',kind:'CHOICE',required:true,label:'Présence et ouverture de la boutique',theme:'SERVICES',help:'Renseigner uniquement ce qui est constaté pendant la visite.',choices:['OPEN','CLOSED','ABSENT'],choiceLabels:{OPEN:'Boutique ouverte',CLOSED:'Boutique présente, fermée',ABSENT:'Absence constatée'},allowNotObserved:true},
 {id:'welcome.observed.v1',kind:'RATING',required:false,label:'Accueil effectivement observé',theme:'WELCOME',help:'Ne pas noter sans interaction ou observation suffisante.',allowNotObserved:true,allowNotApplicable:true},
 {id:'waiting.observed.v1',kind:'CHOICE',required:true,label:'File d’attente observée',theme:'WAITING',help:'Observation au moment de la visite, sans extrapolation à toute la journée.',choices:['NONE','SHORT','MEDIUM','LONG'],choiceLabels:{NONE:'Aucune file',SHORT:'1 à 3 véhicules',MEDIUM:'4 à 7 véhicules',LONG:'8 véhicules ou plus'},allowNotObserved:true},
]}
export function missionTemplates():MissionTemplate[]{return structuredClone([first,...louageSurveyTemplates(),watchTemplate])}
export function findMissionTemplate(id:string):MissionTemplate|null{return missionTemplates().find(t=>t.id===id)??null}
export const RATING_GUIDE='1–2 : très insuffisant · 3–4 : insuffisant · 5–6 : acceptable · 7–8 : bon · 9–10 : excellent. La note décrit uniquement ce qui a été observé.'
export function checkTemplateAnswers(template:MissionTemplate,raw:unknown){
 if(!Array.isArray(raw)||raw.length>template.questions.length)return {valid:false,errors:['Liste de réponses invalide.'],answered:0,observedRatings:0}
 const answers:Observation[]=[],errors:string[]=[]
 for(const item of raw){const parsed=observation.safeParse(item);if(!parsed.success)errors.push('Réponse invalide : type prévu, valeur valide et commentaire de 300 caractères maximum.');else answers.push(parsed.data)}
 errors.push(...validateAnswers(template.questions,answers).map(error=>template.questions.reduce((text,q)=>text.replace(q.id,q.label),error)))
 errors.push(...checkLouageSurveyAnswers(template.id,answers))
 return {valid:errors.length===0,errors,answered:answers.length,observedRatings:answers.filter(a=>a.result.kind==='RATING').length}
}
