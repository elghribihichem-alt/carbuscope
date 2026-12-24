import {z} from 'zod'
import {platformDb} from '@/lib/db'
import type {SessionUser} from '@/lib/types'
import {codeGouvernorat,NOM_GOUVERNORAT_DEFAUT,CODES_GOUVERNORATS} from '@/lib/territoire/gouvernorats'
/** `codes` (TN-52…) fait foi depuis le lot R4a ; `gouvernorats` garde les noms par défaut jusqu'au lot R5. */
export type District={id:string;name:string;gouvernorats:string[];codes:string[]}
// Decoupage officiel tunisien : six districts, vingt-quatre gouvernorats.
// Le Grand Tunis n'est pas un district officiel ; ses quatre gouvernorats
// appartiennent au Nord Est. Le Sud est separe en Sud Est et Sud Ouest.
const DISTRICTS_OFFICIELS:Omit<District,'codes'>[]=[
 {id:'nord-est',name:'Nord Est',gouvernorats:['Tunis','Ariana','Ben Arous','Manouba','Nabeul','Zaghouan','Bizerte']},
 {id:'nord-ouest',name:'Nord Ouest',gouvernorats:['B\u00e9ja','Jendouba','Le Kef','Siliana']},
 {id:'centre-est',name:'Centre Est',gouvernorats:['Sousse','Monastir','Mahdia','Sfax']},
 {id:'centre-ouest',name:'Centre Ouest',gouvernorats:['Kairouan','Kasserine','Sidi Bouzid']},
 {id:'sud-est',name:'Sud Est',gouvernorats:['Gab\u00e8s','M\u00e9denine','Tataouine']},
 {id:'sud-ouest',name:'Sud Ouest',gouvernorats:['Gafsa','Tozeur','K\u00e9bili']},
]
export const DEFAULT_DISTRICTS:District[]=DISTRICTS_OFFICIELS.map(d=>avecCodes(d))
export const normalizeTerritory=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLocaleLowerCase('fr').replace(/^la manouba$/,'manouba').replace(/^kef$/,'le kef')
/** Ajoute les codes d'un district lu par ses noms ; les noms deviennent les noms par défaut du référentiel. */
function avecCodes(d:{id:string;name:string;gouvernorats:string[];codes?:string[]}):District{
 const codes=[...new Set((d.codes?.length?d.codes:d.gouvernorats.map(codeGouvernorat)).filter((c):c is string=>!!c))]
 return {id:d.id,name:d.name,codes,gouvernorats:codes.map(c=>NOM_GOUVERNORAT_DEFAUT.get(c)!)}
}
// Référentiel territorial (R4a) : contrôle par CODE, chaque gouvernorat une seule fois ; les noms reçus (écran actuel)
// ou les codes sont acceptés, le résultat porte les deux.
export const districtSchema=z.array(z.object({id:z.string().regex(/^[a-z0-9-]{1,60}$/),name:z.string().trim().min(2).max(60),gouvernorats:z.array(z.string().trim().min(1).max(80)).max(24).default([]),codes:z.array(z.string().regex(/^TN-\d{2}$/)).max(24).optional()}).strict()).min(1).max(24).superRefine((rows,ctx)=>{
 const codes=rows.flatMap(d=>d.codes?.length?d.codes:d.gouvernorats.map(codeGouvernorat))
 if(new Set(rows.map(d=>d.id)).size!==rows.length||new Set(rows.map(d=>d.name.toLowerCase())).size!==rows.length||rows.some(d=>!(d.codes?.length||d.gouvernorats.length))||codes.length!==24||new Set(codes).size!==24||codes.some(c=>!c||!CODES_GOUVERNORATS.includes(c)))ctx.addIssue({code:'custom',message:'Les 24 gouvernorats doivent apparaître une seule fois, dans des districts distincts.'})
}).transform(rows=>rows.map(avecCodes))
export async function loadDistricts(actor:SessionUser|null):Promise<{districts:District[];version:number;customized:boolean}>{
 const row=actor?.tenantId&&actor.role!=='SUPER_ADMIN'?await platformDb.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:{tenantId:actor.tenantId,entityType:'DISTRICT_CONFIG',entityId:'default'}}}):null
 const values=row?.values as {districts?:unknown}|undefined,parsed=districtSchema.safeParse(values?.districts)
 return {districts:parsed.success?parsed.data:DEFAULT_DISTRICTS,version:row?.version??0,customized:parsed.success}
}
/** District d'un gouvernorat donné par son code (TN-52) ou par un nom reconnu. */
export function districtFor(districts:District[],gouvernorat:string){const code=codeGouvernorat(gouvernorat);return code?districts.find(d=>d.codes.includes(code))?.name??null:null}
