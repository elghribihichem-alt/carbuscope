import type {CalculationOutput,Quantity,ScenarioInput} from './contract'
import {METHOD_CATALOG,type ActiveTool} from './method-catalog'
import {numericParameter,type CalculationMethod} from './engine.server'
import {CalculationContractError} from './rules'
type Values=Readonly<Record<string,Quantity>>
export const calendarDays=(input:ScenarioInput)=>input.context.period?1+Math.round((Date.parse(input.context.period.end)-Date.parse(input.context.period.start))/86400000):0
const value=(v:Values,key:string,unit:Quantity['unit'])=>numericParameter(v,key,unit)
const known=(n:number,unit:Quantity['unit']):Quantity=>({state:'KNOWN',value:n,unit})
const metric=(key:string,label:string,definition:string,quantity:Quantity):CalculationOutput['metrics'][number]=>({key,label,definition,quantity})
function validate(tool:ActiveTool,input:ScenarioInput,values:Values){
 const method=METHOD_CATALOG[tool],allowed=new Set([...method.parameters.map(p=>p.key),'roadCode'])
 if(input.context.timeBasis!==method.timeBasis)throw new CalculationContractError('TIME_BASIS','Base de temps incompatible avec cet outil.')
 if(calendarDays(input)<1||calendarDays(input)>3660)throw new CalculationContractError('PERIOD','La période doit être comprise entre un jour et dix ans.')
 if(tool!=='TRAFFIC'&&!input.context.governorates.length&&input.context.target?.kind!=='STATION')throw new CalculationContractError('CONTEXT','Identifiez le territoire ou la station étudiée.')
 for(const key of Object.keys(values))if(!allowed.has(key))throw new CalculationContractError('PARAMETER','Paramètre non prévu par la méthode : '+key)
 for(const p of method.parameters){const q=values[p.key];if(!q||q.state!=='KNOWN'){if(p.required)throw new CalculationContractError('MISSING_VALUE','Renseignez : '+p.label);continue}
  if(p.choices){if(q.unit!=='text'||typeof q.value!=='string'||!p.choices.some(c=>c.value===q.value))throw new CalculationContractError('CHOICE','Choix invalide : '+p.label)}else numericParameter(values,p.key,p.unit,{min:p.min,max:p.max,strictlyPositive:p.positive,integer:p.integer})
 }
 if(values.roadCode&&(values.roadCode.state!=='KNOWN'||values.roadCode.unit!=='text'||typeof values.roadCode.value!=='string'))throw new CalculationContractError('REFERENCE','Référence d’axe invalide.')
 if(tool!=='TRAFFIC'&&value(values,'operatingDays','days')>calendarDays(input))throw new CalculationContractError('DAYS','Les jours d’activité dépassent la durée de la période.')
}
function compute(tool:ActiveTool,_input:ScenarioInput,v:Values):CalculationOutput{
 const warnings:CalculationOutput['warnings']=[{code:'CONDITIONAL',parameter:null,message:'Résultats conditionnels aux références et hypothèses déclarées, sans certification de demande, de part de marché ou d’investissement.'}]
 if(tool==='TRAFFIC'){
  const passages=value(v,'passagesDay','passages_per_day'),adjusted=passages*value(v,'periodFactor','ratio'),stops=adjusted*value(v,'stopRate','ratio'),purchases=stops*value(v,'purchaseRate','ratio'),fill=v.fillLitres
  return {metrics:[metric('exposedDay','Passages après ajustement','Passages moyens × facteur déclaré de la période.',known(adjusted,'passages_per_day')),metric('stopsDay','Arrêts simulés par jour','Passages après ajustement × part donnant lieu à un arrêt.',known(stops,'stops_per_day')),metric('purchasesDay','Achats de carburant simulés par jour','Arrêts simulés × part des arrêts avec achat de carburant.',known(purchases,'purchases_per_day')),metric('litresDay','Volume de carburant simulé par jour','Achats simulés × litres moyens par achat.',fill?.state==='KNOWN'?known(purchases*value(v,'fillLitres','litres'),'litres_per_day'):fill?.state==='NOT_APPLICABLE'?{...fill,unit:'litres_per_day'}:{state:'UNKNOWN',value:null,unit:'litres_per_day',reason:'Litres moyens par achat non renseignés.'})],warnings:[...warnings,{code:'PASSAGES_NOT_UNIQUE',parameter:'passagesDay',message:'Les passages ne représentent pas des véhicules ou clients uniques. Accessibilité et conversion doivent être justifiées dans les taux déclarés.'}]}
 }
 const days=value(v,'operatingDays','days'),contribution=value(v,'unitContribution','TND_per_litre'),other=value(v,'otherContribution','TND'),costs=value(v,'fixedCosts','TND')
 warnings.push({code:'ECONOMIC_BOUNDARY',parameter:null,message:'Contributions après coûts variables, moins charges fixes : surplus d’exploitation de la période, avant impôts et financement. Le prix de vente du carburant n’intervient pas comme marge.'})
 if(v.projectKind.state==='KNOWN'&&v.projectKind.value==='INCREMENTAL')warnings.push({code:'INCREMENTAL_ONLY',parameter:'projectKind',message:'Seuls les volumes, contributions, charges et investissements supplémentaires doivent figurer dans cette étude.'})
 if(tool==='TARGET'){
  const needed=Math.max(0,costs+value(v,'targetSurplus','TND')-other)
  if(needed>0&&(contribution<=0||days<=0))throw new CalculationContractError('UNREACHABLE','Objectif non atteignable avec une contribution par litre nulle ou aucun jour d’activité.')
  const litres=needed>0?needed/contribution:0
  return {metrics:[metric('requiredLitresDay','Volume quotidien nécessaire','Contribution carburant nécessaire / contribution par litre / jours d’activité.',known(needed>0?litres/days:0,'litres_per_day')),metric('requiredLitresPeriod','Volume nécessaire sur la période','Contribution carburant nécessaire / contribution par litre.',known(litres,'litres')),metric('neededContribution','Contribution carburant nécessaire','Maximum entre zéro et charges fixes + surplus visé − autres contributions.',known(needed,'TND'))],warnings:[...warnings,{code:'NO_DEMAND_PROOF',parameter:null,message:'Ce volume est un besoin calculé ; son existence commerciale reste à étayer par les données et études terrain.'}]}
 }
 const litres=value(v,'volumeDay','litres_per_day')*days,fuel=litres*contribution,gross=fuel+other,surplus=gross-costs,investment=v.investment
 const investmentRatio:Quantity=investment?.state==='NOT_APPLICABLE'?{...investment,unit:'ratio'}:investment?.state!=='KNOWN'?{state:'UNKNOWN',value:null,unit:'ratio',reason:'Investissement non renseigné.'}:value(v,'investment','TND')===0?{state:'NOT_APPLICABLE',value:null,unit:'ratio',reason:'Investissement nul : aucun ratio d’investissement calculable.'}:known(surplus/value(v,'investment','TND'),'ratio')
 return {metrics:[metric('litresPeriod','Volume sur la période','Volume par jour d’activité × jours d’activité déclarés.',known(litres,'litres')),metric('fuelContribution','Contribution carburant','Volume de la période × contribution conservée par litre.',known(fuel,'TND')),metric('totalContribution','Contributions avant charges fixes','Contribution carburant + autres contributions nettes de leurs coûts variables.',known(gross,'TND')),metric('operatingSurplus','Surplus après charges fixes','Contributions avant charges fixes − charges fixes de la même période.',known(surplus,'TND')),metric('investmentRatio','Rapport surplus / investissement','Rapport simple pour la période étudiée ; ce ratio n’est ni un TRI ni une rentabilité actualisée.',investmentRatio)],warnings:[...warnings,{code:'NOT_IRR',parameter:'investment',message:'Le rapport surplus / investissement n’est pas un TRI. Aucun flux financier futur, impôt ou financement n’est supposé implicitement.'}]}
}
export function calculationMethod(input:ScenarioInput):CalculationMethod{const tool=input.tool as ActiveTool,m=METHOD_CATALOG[tool];if(!m||input.method?.id!==m.id||input.method.version!==m.version)throw new CalculationContractError('METHOD_MISMATCH','Outil ou version de méthode non disponible.');return {id:m.id,version:m.version,tool,primaryMetrics:tool==='TRAFFIC'?['stopsDay','purchasesDay']:tool==='TARGET'?['requiredLitresDay']:['operatingSurplus'],validate:(i,v)=>validate(tool,i,v),compute:(i,v)=>compute(tool,i,v)}}
