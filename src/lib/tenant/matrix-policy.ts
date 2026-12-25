// Shared vocabulary only. No database or server secret in this module.
import {codeGouvernorat,NOM_GOUVERNORAT_DEFAUT} from '@/lib/territoire/gouvernorats'
import {dansTerritoire,gouvernoratDeDelegation,intersecter,type Territoire} from '@/lib/territoire/perimetre'
export const MATRIX_MODULES = [
  ['dashboard','Pilotage'],['stations','Réseau de stations'],['competition','Concurrence'],['traffic','Trafic routier'],
  ['prices','Prix et marges'],['shadow','Shadow Market'],
  ['radar','Opportunity Radar · terrains et nouvelles stations'],['hubs','Mobility Hubs · centres de services'],
  ['missions','Missions et agents'],['media','Média et campagnes'],
  ['reports','Rapports'],['demography','Démographie'],
  ['watch','Mouvements du marché'],['integrations','Données et intégrations'],
  ['settings','Paramètres'],['matrix','Matrice des accès'],
] as const
export type MatrixModule = typeof MATRIX_MODULES[number][0]
export const MATRIX_ACTIONS = ['read','create','update','delete','export','manage'] as const
export type MatrixAction = typeof MATRIX_ACTIONS[number]
export const ACTION_LABELS: Record<MatrixAction,string> = {read:'Consulter',create:'Créer',update:'Modifier',delete:'Supprimer',export:'Exporter',manage:'Administrer'}
export type MatrixPermissions = Partial<Record<MatrixModule,MatrixAction[]>>
/** Périmètre des stations. `codes` (TN-52…) fait foi depuis le lot R4a ; `gouvernorats` garde les noms par défaut jusqu'au lot R5. */
// `delegations` : délégations isolées autorisées (périmètre d'un utilisateur) ; `reseauSeul` : un utilisateur restreint à des
// territoires dans un profil « réseau de mon enseigne » garde aussi cette limite.
export type StationScope = {type:'ALL'|'OWN_NETWORK'|'GOVERNORATS'; gouvernorats:string[]; codes?:string[]; delegations?:string[]; reseauSeul?:boolean}
/** Codes des gouvernorats d'un périmètre ; un ancien périmètre sans codes est lu par ses noms. */
export function codesPerimetre(scope:StationScope):string[]{
  return Array.isArray(scope.codes)?scope.codes:[...new Set(scope.gouvernorats.map(codeGouvernorat).filter((c):c is string=>!!c))]
}
/** Territoire d'un périmètre ; null quand il n'est pas limité géographiquement (toute la Tunisie, ou le réseau seul). */
export function territoirePerimetre(scope:StationScope):Territoire|null{
  return scope.type==='GOVERNORATS'?{codes:codesPerimetre(scope),delegations:scope.delegations??[]}:null
}
/** Un lieu est-il dans le périmètre de la personne ? Toujours oui quand son profil n'est pas limité à des territoires. */
export function dansPerimetre(access:MatrixAccess|null|undefined,gouvernorat:string,delegation:string|null):boolean{
  const territoire=access?territoirePerimetre(access.stationScope):null
  return !territoire||dansTerritoire(territoire,gouvernorat,delegation)
}
/** Périmètre effectif d'un utilisateur : son territoire propre, plafonné par celui de son profil. */
export function perimetreEffectif(profil:StationScope,propre:Territoire|null):StationScope{
  if(!propre)return profil
  const t=intersecter(territoirePerimetre(profil),propre)!
  const gouvs=[...new Set([...t.codes,...t.delegations.map(gouvernoratDeDelegation).filter((c):c is string=>!!c)])]
  return {type:'GOVERNORATS',codes:t.codes,delegations:t.delegations,gouvernorats:gouvs.map(c=>NOM_GOUVERNORAT_DEFAUT.get(c)??c),...(profil.type==='OWN_NETWORK'?{reseauSeul:true}:{})}
}
export type MatrixAccess = {tenantId:string; profileId:string; profileName:string; enabled:boolean; isOwner:boolean; permissions:MatrixPermissions; disabledModules:MatrixModule[]; platformDisabledModules?:MatrixModule[]; stationScope:StationScope; revision:string}
export const ALL_STATIONS:StationScope={type:'ALL',gouvernorats:[]}
const moduleIds = MATRIX_MODULES.map(([id])=>id)
export const fullMatrix = ():MatrixPermissions => Object.fromEntries(moduleIds.map(id=>[id,[...MATRIX_ACTIONS]]))
export function allows(access:MatrixAccess|null|undefined,module:MatrixModule,action:MatrixAction='read'):boolean {
  if(!access?.enabled)return false
  if(access.isOwner&&module==='matrix')return true
  if(access.disabledModules.includes(module))return false
  // Owners of existing workspaces can configure the new module. Explicit grants and module suspension still apply.
  const actions=access.permissions[module]??(access.isOwner&&module==='traffic'?MATRIX_ACTIONS:[])
  return actions.includes('read')&&actions.includes(action)
}
export const PROFILE_TEMPLATES = [
  {key:'ADMIN',name:'Administrateur garant',description:'Administration complète du tenant et de sa Matrice.',permissions:fullMatrix(),protected:true},
  {key:'DG',name:'Direction générale',description:'Vision transversale, consultation et export ; Matrice en lecture.',permissions:Object.fromEntries(moduleIds.map(id=>[id,['read','export']])) as MatrixPermissions},
  {key:'NETWORK',name:'Direction réseau',description:'Stations, hubs, missions et mouvements du marché ; concurrence en lecture.',permissions:{...rolePermissions(['stations','traffic','hubs','missions','watch']),competition:['read']} as MatrixPermissions},
  {key:'COMMERCIAL',name:'Direction commerciale',description:'Réseau, concurrence, campagnes et développement.',permissions:rolePermissions(['stations','competition','traffic','media','radar'])},
  {key:'MARKETING',name:'Marketing et communication',description:'Campagnes et affichage.',permissions:rolePermissions(['media'])},
  {key:'EXPANSION',name:'Direction expansion',description:'Nouvelles stations, demandes de terrain et trafic.',permissions:rolePermissions(['radar','traffic','demography'])},
  {key:'WATCH',name:'Responsable veille terrain',description:'Équipes, missions, Shadow Market et mouvements du marché.',permissions:rolePermissions(['missions','shadow','watch'])},
  {key:'AGENT',name:'Agent terrain',description:'Consultation réseau et saisie des missions.',permissions:{dashboard:['read'],stations:['read'],missions:['read','create','update']} as MatrixPermissions},
  {key:'VIEWER',name:'Observateur',description:'Lecture seule. Aucun droit de mutation ni d’export.',permissions:Object.fromEntries(moduleIds.filter(id=>id!=='matrix').map(id=>[id,['read']])) as MatrixPermissions},
]
function rolePermissions(write:MatrixModule[]):MatrixPermissions {
  return {dashboard:['read'],stations:['read'],prices:['read'],reports:['read','export'],...Object.fromEntries(write.map(id=>[id,['read','create','update','delete','export']]))} as MatrixPermissions
}
export function navigationModule(espace:string,tab:string,portalTab:string):MatrixModule {
  if(espace==='shadow')return 'shadow'
  if(espace==='backoffice')return 'integrations'
  const id=espace==='portail'?portalTab:tab
  const map:Record<string,MatrixModule>={dashboard:'dashboard',stations:'stations',map:'stations',competition:'competition',traffic:'traffic',prices:'prices',radar:'radar',hubs:'hubs',terrain:'missions',visites:'missions',media:'media',reports:'reports',demographie:'demography',mouvements:'watch',api:'integrations',settings:'settings',lieux:'settings',matrix:'matrix'}
  // Les gares de louages relèvent du trafic (13 déc. 2026), écran et données.
  return id==='louages'?'traffic':id==='history'?'matrix':map[id]??'dashboard'
}
