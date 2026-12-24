import type {MatrixAction,MatrixModule} from './matrix-policy'
export type RoutePolicy={module:MatrixModule|null;action:MatrixAction;public?:boolean;platform?:boolean;anyOf?:MatrixModule[];retired?:boolean}
// Match by path segment, never by a caller-supplied tenant, role or module.
export function matrixRoutePolicy(path:string,method:string):RoutePolicy{
 if(path==='/api/intelligence/comparison-export')return {module:'reviews',action:'export'}
 if(path==='/api/intelligence/field-export')return {module:'watch',action:'export'}
 if(path==='/api/intelligence/export')return {module:'reviews',action:'export'}
 if(['/api/calculations/scenarios','/api/calculations/references','/api/calculations/sensitivity','/api/calculations/compare'].includes(path)&&method==='POST')return {module:'calculations',action:'read'}
 const parts=path.split('/').filter(Boolean),root=parts[1]??''
 if(path==='/api/intelligence/workspace'||path.startsWith('/api/intelligence/cases'))return {module:null,action:'read',anyOf:['reviews','watch']}
 if(/^\/api\/reviews\/[^/]+\/reply$/.test(path)&&method==='POST')return {module:'reviews',action:'read'}
 if(path==='/api/reports/runner'&&method==='POST')return {module:null,action:'manage',public:true}
 if(path==='/api/reports/delivery'&&method==='GET')return {module:null,action:'read',public:true}
 if(path==='/api/watchlist-alerts/run')return {module:null,action:'manage',platform:true}
 const action:MatrixAction=method==='GET'||method==='HEAD'?'read':method==='DELETE'?'delete':method==='POST'?'create':'update'
 // Watch transitions check their exact update/manage/delete capability again
 // inside the transaction; a reviewer need not receive generic edit rights.
 if(path==='/api/alerts/workspace'&&method==='PATCH')return {module:'watch',action:'read'}
 if(path==='/api/hubs/workspace'&&method==='PATCH')return {module:'hubs',action:'read'}
 if(path==='/api/hubs/providers'&&method==='PATCH')return {module:'hubs',action:'read'}
 if(path==='/api/hubs/studies'&&method==='PATCH')return {module:'hubs',action:'read'}
 if(path==='/api/hubs/fiche-point'&&method==='POST')return {module:'hubs',action:'read'}
 if(path==='/api/radar/fiche-point'&&method==='POST')return {module:'radar',action:'read'}
 if(path==='/api/shadow/v2/publications'&&method==='POST')return {module:'shadow',action:'manage'}
 if(root==='shadow'&&parts[2]!=='v2')return {module:'shadow',action,retired:true}
 if(method==='GET'&&['/api/geography/boundaries','/api/geography/locate','/api/geography/population','/api/geography/lieux','/api/demonstration'].includes(path))return {module:null,action,anyOf:['dashboard','stations','competition','shadow','radar','hubs','missions','media','demography','calculations','reviews','watch']}
 if(root==='auth'||path==='/api'||/^\/api\/media\/share\/[^/]+$/.test(path))return {module:null,action,public:true}
 if(/^\/api\/shadow\/v2\/observations\/[^/]+\/actions$/.test(path)&&method==='POST')return {module:'shadow',action:'read'}
 if(/^\/api\/missions\/v2\/agent\/visits\/[^/]+\/presence$/.test(path)&&method==='POST')return {module:'missions',action:'read'}
 if(/^\/api\/missions\/v2\/agent\/visits\/[^/]+\/start$/.test(path)&&method==='POST')return {module:'missions',action:'update'}
 if(/^\/api\/missions\/v2\/agent\/visits\/[^/]+\/report\/submit$/.test(path)&&method==='POST')return {module:'missions',action:'update'}
 if(/^\/api\/missions\/v2\/visits\/[^/]+\/report\/review$/.test(path)&&method==='POST')return {module:'missions',action:'update'}
 if(/^\/api\/missions\/v2\/campaigns\/[^/]+\/platform-followup$/.test(path))return {module:'missions',action:'manage'}
 if(/^\/api\/missions\/v2\/campaigns\/[^/]+\/launch$/.test(path)&&method==='POST')return {module:'missions',action:'manage'}
 if(path==='/api/missions/v2/templates/preview'&&method==='POST')return {module:'missions',action:'read'}
 if(path==='/api/missions/v2/campaigns'&&method==='POST')return {module:'missions',action:'manage'}
 if(/^\/api\/missions\/v2\/campaigns\/[^/]+\/actions$/.test(path)&&method==='POST')return {module:'missions',action:'manage'}
 if(path.startsWith('/api/missions/v2/library/')&&method!=='GET')return {module:'missions',action:method==='DELETE'?'delete':'update'}
 if(root==='super')return {module:null,action,platform:true}
 if(path==='/api/tenant/access')return {module:null,action}
 // Analytics reads and computations need stations.read. Mutations additionally enforce
 // the document's stations/reports permission inside the handler (never caller-selected).
 if(path==='/api/stations/analytics')return {module:'stations',action:'read'}
 if(path==='/api/stations/analytics/pdf')return {module:'stations',action:'export'}
 if(/^\/api\/stations\/[^/]+\/situation$/.test(path)&&method==='POST')return {module:'stations',action:'update'}
 if(path==='/api/tenant/activity')return {module:null,action}
 if(path.startsWith('/api/tenant/history'))return {module:'matrix',action:parts.at(-1)==='export'?'export':'read'}
 if(path==='/api/tenant/classification')return {module:method==='GET'?'stations':'settings',action:method==='GET'?'read':'manage'}
 if(path==='/api/tenant/profile')return {module:'settings',action:method==='GET'||method==='HEAD'?'read':'manage'}
 if(path==='/api/tenant/districts')return {module:method==='GET'?'stations':'settings',action:method==='GET'?'read':'manage'}
 if(path==='/api/tenant/territoire'||path.startsWith('/api/tenant/territoire/'))return {module:'settings',action:method==='GET'||method==='HEAD'?'read':'manage'}
 if(path==='/api/tenant/road-references')return {module:method==='GET'?'stations':'settings',action:method==='GET'?'read':'manage'}
 if(path.startsWith('/api/tenant/matrix'))return {module:'matrix',action:method==='GET'?'read':'manage'}
 if(path.startsWith('/api/tenant/catalog/'))return {module:parts[3]==='STATION'?'stations':'media',action:'update'}
 const roots:Record<string,MatrixModule>={stations:'stations',brands:'stations',services:'stations',governorats:'stations',competition:'competition',traffic:'traffic',prices:'prices',reviews:'reviews',shadow:'shadow',radar:'radar',opportunity:'radar',franchise:'radar',hubs:'hubs',mobility:'hubs',missions:'missions','field-agents':'missions',media:'media',panels:'media',pub:'media',reports:'reports',relances:'reports',calculations:'calculations',demographie:'demography',alerts:'watch',movements:'watch','watchlist-alerts':'reviews',contributions:'integrations',roads:'stations',projects:'stations',portal:'dashboard',stats:'dashboard',notifications:'settings'}
 let permissionModule=roots[root]??null
 if(root==='stats'&&parts[2]==='reputation')permissionModule='reviews'
 if(root==='portal'&&parts[2]==='ai')permissionModule='dashboard'
 if(root==='media'&&['permissions','engine','owners','panels'].includes(parts[2])&&method!=='GET')return {module:'media',action:'manage'}
 if(root==='media'&&parts[2]==='tariffs')return {module:'media',action:method==='GET'?'read':'update'}
 if(root==='media'&&parts[2]==='members')return {module:'media',action:method==='GET'?'read':'manage'}
 const exporting=parts.some(part=>['export','pdf','share'].includes(part))||root==='shadow'&&parts[2]==='reports'
 const computing=method==='POST'&&((root==='media'&&parts[2]==='compare')||(root==='pub'&&parts[2]==='optimize')||(root==='shadow'&&parts.includes('simulation')))
 const publicRead=method==='GET'&&['stations','brands','services','governorats','prices','roads','projects','reviews'].includes(root)
 if(root==='reviews'&&method==='POST'&&parts.length===2)return {module:null,action,public:true}
 if(root==='contributions'&&method==='POST')return {module:null,action,public:true}
 return {module:permissionModule,action:exporting?'export':computing?'read':parts.at(-1)==='compute'?'update':action,public:publicRead&&!exporting}
}
