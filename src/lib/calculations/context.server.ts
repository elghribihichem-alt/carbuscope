import type {Prisma} from '@prisma/client'
import type {SessionUser} from '@/lib/types'
import {loadTenantStations} from '@/lib/tenant/stations'
import {loadRoadReferences} from '@/lib/tenant/road-references'
import {canoniserCodeAxe} from '@/lib/station-roads'
import {CODES_GOUVERNORATS,NOM_GOUVERNORAT_DEFAUT,codeGouvernorat} from '@/lib/territoire/gouvernorats'
import {codeGouvStation,nomDelegStation,nomGouvStation} from '@/lib/territoire/station'
import {serializeStation} from '@/lib/serialize'
import {stationFieldKnown} from '@/lib/station-source'
import {allows,codesPerimetre} from '@/lib/tenant/matrix-policy'
import {scenarioInputSchema,daySchema,type ScenarioInput,type ScenarioScope,type CalculationReference} from './contract'
import {CalculationContractError,requireScenarioAccess} from './rules'
export const SCENARIO_ENTITY='CALCULATION_SCENARIO_V1'
/** Identifiants gardés tels quels (« gov:le-kef ») : ils sont dans les scénarios enregistrés. Toute comparaison passe par `code`. */
const govId=(name:string)=>'gov:'+name.toLowerCase().replace(/\s+/g,'-')
const REFERENTIEL=CODES_GOUVERNORATS.map(code=>({code,id:govId(NOM_GOUVERNORAT_DEFAUT.get(code)!),label:NOM_GOUVERNORAT_DEFAUT.get(code)!}))
export const governorates=REFERENTIEL.map(({id,label})=>({id,label}))
const gouvernoratDe=(code:string|null)=>REFERENTIEL.find(g=>g.code===code)??null
export const roadReferenceId=(code:string)=>'road:'+encodeURIComponent(code)
export const stationTrafficReferenceId=(id:string)=>'station:'+id+':traffic'
export const scenarioVolumeReferenceId=(id:string)=>'scenario:'+id+':litresDay'
export async function calculationContext(actor:SessionUser){
 if(!actor.tenantId||actor.role==='SUPER_ADMIN'||!allows(actor.matrix,'calculations'))throw new CalculationContractError('FORBIDDEN','Une session enseigne habilitée aux Calculateurs est requise.')
 const [rows,roads]=await Promise.all([loadTenantStations(actor),loadRoadReferences(actor)])
 const scope=actor.matrix!.stationScope,permis=new Set(scope.type==='ALL'?CODES_GOUVERNORATS:scope.type==='GOVERNORATS'?codesPerimetre(scope):rows.filter(s=>s.brandId===actor.tenantId).map(s=>codeGouvStation(s))),allowedGovs=REFERENTIEL.filter(g=>permis.has(g.code)).map(({id,label})=>({id,label}))
 return {rows,roads,governorates:allowedGovs,stations:rows.map(s=>({id:s.id,code:s.code,name:s.name,brandName:s.brand?.name??'Enseigne',own:s.brandId===actor.tenantId,governorateId:gouvernoratDe(codeGouvStation(s))?.id??null,governorate:nomGouvStation(s),delegation:nomDelegStation(s)}))}
}
export type CalculationContext=Awaited<ReturnType<typeof calculationContext>>
export async function resolveCalculationInput(actor:SessionUser,raw:unknown,context:CalculationContext){
 const parsed=scenarioInputSchema.parse(raw),selected=parsed.context.governorates.map(g=>{const found=context.governorates.find(item=>item.id===g.id);if(!found)throw new CalculationContractError('FORBIDDEN','Territoire non autorisé ou absent du référentiel.');return found})
 if(parsed.context.delegations.length||parsed.context.district)throw new CalculationContractError('CONTEXT','Cette version utilise les gouvernorats ou une station comme périmètre explicite.')
 let exclusivelyOwnNetwork=false,govs=selected,delegationCode:string|null=null
 const target=parsed.context.target
 if(target?.kind==='STATION'){
  const station=context.rows.find(s=>s.id===target.id);if(!station)throw new CalculationContractError('FORBIDDEN','Station absente de votre périmètre courant.')
  // Station lue dans le périmètre : son gouvernorat vaut même si l'utilisateur n'en a qu'une délégation.
  const lieu=gouvernoratDe(codeGouvStation(station)),g=lieu&&{id:lieu.id,label:lieu.label};if(!g)throw new CalculationContractError('CONTEXT','Rattachement administratif de la station à vérifier.')
  if(selected.length&&(!selected.some(s=>s.id===g.id)||selected.length!==1))throw new CalculationContractError('CONTEXT','La station et le territoire sélectionnés doivent correspondre.')
  govs=[g];delegationCode=station.delegationCode;exclusivelyOwnNetwork=station.brandId===actor.tenantId
 }else if(target&&(target.kind!=='TERRITORY'||target.id!=='TN'&&!selected.some(g=>g.id===target.id)))throw new CalculationContractError('CONTEXT','Cible non prévue par cette version des outils.')
 if(target?.id==='TN'&&selected.length)throw new CalculationContractError('CONTEXT','Une cible nationale ne doit pas porter un territoire partiel.')
 const scope:ScenarioScope={coverage:govs.length?'GOVERNORATES':target?.id==='TN'?'NATIONAL':'UNCLASSIFIED',governorates:govs.map(g=>g.label),exclusivelyOwnNetwork,...(delegationCode?{delegationCode}:{})}
 const input=scenarioInputSchema.parse({...parsed,context:{...parsed.context,governorates:govs}})
 return {input,scope}
}
export function currentDocumentScope(actor:SessionUser,doc:{tenantId:string;scope:ScenarioScope;input:ScenarioInput},context:CalculationContext){
 requireScenarioAccess(actor,'READ',doc)
 const id=doc.input.context.target?.kind==='STATION'?doc.input.context.target.id:null
 if(id){const s=context.rows.find(s=>s.id===id);if(!s&&actor.matrix?.stationScope.type==='ALL')return;if(!s)throw new CalculationContractError('FORBIDDEN','La station du scénario n’est plus dans votre périmètre.');const scope:ScenarioScope={coverage:'GOVERNORATES',governorates:[gouvernoratDe(codeGouvStation(s))?.label??s.gouvernorat],exclusivelyOwnNetwork:s.brandId===actor.tenantId,...(s.delegationCode?{delegationCode:s.delegationCode}:{})};requireScenarioAccess(actor,'READ',{tenantId:doc.tenantId,scope})}
}
type Reader=Pick<Prisma.TransactionClient,'tenantCatalogValue'>
export async function contextReferences(actor:SessionUser,input:ScenarioInput,context:CalculationContext,client:Reader,at:string):Promise<CalculationReference[]>{
 const refs:CalculationReference[]=[]
 for(const id of input.referenceIds){
  if(id.startsWith('road:')){const code=canoniserCodeAxe(decodeURIComponent(id.slice(5)));if(!context.roads.references.includes(code))throw new CalculationContractError('REFERENCE','Axe absent de votre référentiel courant.');refs.push({id,key:'roadCode',revision:String(context.roads.version),quantity:{state:'KNOWN',unit:'text',value:code},population:'Identifiant d’axe, sans comptage de trafic associé.',source:{label:'Rattachement au réseau routier de votre enseigne',nature:'DECLARED',observedOn:null,deliveredOn:null,readAt:at}})
  }else if(id.startsWith('station:')&&id.endsWith(':traffic')){
   const stationId=id.slice(8,-8);if(input.tool!=='TRAFFIC'||input.context.target?.kind!=='STATION'||input.context.target.id!==stationId)throw new CalculationContractError('REFERENCE','La référence trafic doit concerner la station cible du calcul de trafic.')
   const s=context.rows.find(s=>s.id===stationId);if(!s)throw new CalculationContractError('FORBIDDEN','Station de référence hors périmètre.');const dto=serializeStation(s),entry=await client.tenantCatalogValue.findUnique({where:{tenantId_entityType_entityId:{tenantId:actor.tenantId!,entityType:'STATION',entityId:stationId}}}),values=entry?.values as {traffic?:unknown}|null,manual=typeof values?.traffic==='number',known=Number.isFinite(dto.traffic)&&dto.traffic>=0&&((Boolean(dto.source)&&stationFieldKnown(dto,'traffic'))||manual)
   const delivered=daySchema.safeParse(dto.source?.deliveryDate)
   refs.push({id,key:'passagesDay',revision:dto.editVersion??null,quantity:known?{state:'KNOWN',unit:'passages_per_day',value:dto.traffic}:{state:'UNKNOWN',unit:'passages_per_day',value:null,reason:'Aucun comptage de passages documenté dans le référentiel effectif.'},population:'Attribut trafic déclaré pour la station '+s.code+' ; sens de comptage et unicité des véhicules à vérifier.',source:{label:manual?'Trafic personnalisé par votre enseigne':dto.source?('Attribut trafic · '+dto.source.provider+' · '+dto.source.file).slice(0,300):null,nature:'DECLARED',observedOn:null,deliveredOn:delivered.success?delivered.data:null,readAt:at}})
  }else if(!id.startsWith('scenario:'))throw new CalculationContractError('REFERENCE','Référence non reconnue par ce calculateur.')
 }
 return refs
}
