import {z} from 'zod'
export const CITIZEN_PROFILE_LIFETIME = 180 * 86_400_000
export const CITIZEN_BRANDS=['agil','shell','ola','staroil','totalenergies'] as const
export const SIGNAL_TYPES={CLOSED:'Station trouvée fermée',SERVICE_UNAVAILABLE:'Service indisponible',PUMP_BROKEN:'Pompe en panne',QUEUE:'Attente importante',CLEANLINESS:'Problème de propreté',REFERENCE:'Information de la fiche à corriger'} as const
export type CitizenStation={id:string;code:string;name:string;brandSlug:string;brandName:string;gouvernorat:string;delegation:string;address:string;lat:number|null;lng:number|null;status:string;open24:boolean|null;open7j:boolean|null;services:string[];servicesComplete:boolean;source:string|null;sourceDate:string|null;lastVerified:string|null;rating:number|null;reviewsCount:number}
export type CitizenProfile={id:string;displayName:string;createdAt:string;contributionSuspended:boolean}
export type CitizenActivity={id:string;kind:'REVIEW'|'SIGNAL';stationId:string;stationLabel:string;brandSlug:string;createdAt:string;status:string;rating:number|null;comment:string;type:string|null;reply:string|null}
export const profileInput=z.object({action:z.literal('profile'),displayName:z.string().trim().min(2).max(30),consent:z.literal(true)}).strict()
const criterion=z.number().int().min(1).max(5)
export const reviewInput=z.object({action:z.literal('review'),stationId:z.string().min(1).max(120),requestId:z.string().uuid(),rating:criterion,comment:z.string().trim().max(300),criteria:z.object({proprete:criterion.optional(),accueil:criterion.optional(),rapidite:criterion.optional(),services:criterion.optional()}).strict()}).strict()
export const signalInput=z.object({action:z.literal('signal'),stationId:z.string().min(1).max(120),requestId:z.string().uuid(),type:z.enum(Object.keys(SIGNAL_TYPES) as [keyof typeof SIGNAL_TYPES,...(keyof typeof SIGNAL_TYPES)[]]),comment:z.string().trim().min(5).max(300)}).strict()
export const citizenInput=z.discriminatedUnion('action',[profileInput,reviewInput,signalInput])
export const normCitizen=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr').trim()
export function locatedCitizen(s:CitizenStation):s is CitizenStation&{lat:number;lng:number}{return s.lat!==null&&s.lng!==null&&Number.isFinite(s.lat)&&Number.isFinite(s.lng)&&s.lat>=30&&s.lat<=38&&s.lng>=7&&s.lng<=13}
export function citizenKm(s:CitizenStation,position:{lat:number;lng:number}|null){if(!position||!locatedCitizen(s))return null;const rad=Math.PI/180,a=Math.sin((s.lat-position.lat)*rad/2)**2+Math.cos(position.lat*rad)*Math.cos(s.lat*rad)*Math.sin((s.lng-position.lng)*rad/2)**2;return 6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(Math.max(0,1-a)))}
export const citizenDay=(at=new Date())=>at.toLocaleDateString('en-CA',{timeZone:'Africa/Tunis'})
export function citizenStatus(s:CitizenStation){return ({UNKNOWN:'État non renseigné',ACTIVE:'Référencée active',CLOSED:'Référencée fermée',RENOVATION:'En rénovation',PROJECT:'En projet'} as Record<string,string>)[s.status]??'État non renseigné'}
