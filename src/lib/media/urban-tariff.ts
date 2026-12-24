import {z} from 'zod'
import {foldUrban,type UrbanSupport,urbanSelection} from './urban-park'
import type {UrbanBudget} from './urban-scenario'
const formatKey=(s:string)=>foldUrban(s).replaceAll('×','x').replaceAll(',', '.').replace(/\s+/g,'')
const price=z.number().finite().min(0).max(100000000).refine(n=>Math.abs(n*1000-Math.round(n*1000))<0.0001,'Trois décimales maximum.').nullable()
export const tariffRow=z.object({id:z.string().min(1).max(100),owner:z.string().trim().min(1).max(180),format:z.string().trim().min(1).max(80),basis:z.enum(['face','support']),tax:z.enum(['HT','TTC']),p7:price,p14:price,p30:price,source:z.string().trim().max(250),sourceDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s}).nullable(),qualification:z.enum(['internal','documented'])}).strict()
export const tariffGrid=z.object({rows:z.array(tariffRow).max(500)}).strict().superRefine((v,c)=>{const keys=v.rows.map(r=>foldUrban(r.owner)+'|'+formatKey(r.format));if(new Set(keys).size!==keys.length||new Set(v.rows.map(r=>r.id)).size!==v.rows.length)c.addIssue({code:'custom',message:'Une seule ligne par régie et format.'})})
export type TariffRow=z.infer<typeof tariffRow>
export type TariffGrid={rows:TariffRow[];version:number}
export function applyTariffs(supports:UrbanSupport[],faceIds:string[],days:number,grid:TariffGrid,budgets:UrbanBudget[]){
 const next=budgets.filter(b=>!b.tariff),messages:string[]=[]
 const taxes=new Set(next.map(b=>b.tax).filter(Boolean))
 for(const {panel,face} of urbanSelection(supports,faceIds)){
 if(next.some(b=>b.faceId===face.id))continue
 const matches=grid.rows.filter(r=>foldUrban(r.owner)===foldUrban(panel.owner)&&foldUrban(r.format)===formatKey(panel.format));const r=matches[0]
 if(!r||matches.length!==1){messages.push(face.code+' : aucune grille unique.');continue}
 const tranche=days>=30?30:days>=14?14:7,amount=tranche===30?r.p30:tranche===14?r.p14:r.p7
 if(amount===null){messages.push(face.code+' : tranche '+tranche+' jours non renseignée.');continue}
 if(r.basis==='support'&&panel.faces.some(f=>next.some(b=>b.faceId===f.id&&!b.tariff))){messages.push(face.code+' : support avec tarif personnalisé, à arbitrer.');continue}
 taxes.add(r.tax)
 next.push({faceId:face.id,amount,unit:'campaign',source:r.source,sourceDate:r.sourceDate,tax:r.tax,tariff:{rowId:r.id,version:grid.version,owner:r.owner,format:r.format,basis:r.basis,supportId:panel.id,tranche,qualification:r.qualification}})
 }
 if(taxes.size>1)throw Error('La sélection mélange HT et TTC. Harmonisez la grille et les tarifs personnalisés avant application.')
 return {budgets:next,messages}
}
