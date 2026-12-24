import {z} from 'zod'
/**
 * Axes routiers : codes de la numérotation actuelle (A, RN, RR, RL, voies express X/Z du Grand Tunis).
 *
 * Les anciens codes restent acceptés en saisie et dans les données déjà enregistrées, puis sont ramenés au
 * code actuel. Équivalence « même numéro », vérifiée sur les adresses des stations face aux axes OSM
 * (tooling/axes-equivalences.cjs, 13/12/2026) : GP n et P n → RN n ; MC n et C n → RR n.
 * Ainsi GP1 et RN1 ne peuvent plus coexister comme deux axes distincts.
 */
export function canoniserCodeAxe(code: string): string {
  const c = code.normalize('NFKC').replace(/[^\x00-\x7F]/g, '').toUpperCase().replace(/[\s.]/g, '')
  const m = c.match(/^(GP|P|N|MC|RC|C|A|RN|RR|RL|X|Z)0*(\d*)([A-Z]?\d*)$/)
  if (!m) return c
  const famille = ({ GP: 'RN', P: 'RN', N: 'RN', MC: 'RR', RC: 'RR', C: 'RR' } as Record<string, string>)[m[1]] ?? m[1]
  return `${famille}${m[2]}${m[3]}`
}
// Références de départ, pas un inventaire certifié : le référentiel complet vient des axes importés.
export const ROAD_REFERENCES=['A1','A3','A4',...Array.from({length:20},(_,i)=>`RN${i+1}`),'X','X2','X20'] as const
export const ROAD_RELATIONS={ON_AXIS:'Sur l’axe',ACCESS:'Accès depuis l’axe',NEARBY:'À proximité'} as const
const FORMAT_AXE=/^((A|RN|RR|RL|GP|MC|RC|N|P|C)[1-9][0-9]{0,2}(E[0-9]?)?|(X|Z)[0-9]{0,2})$/
export const roadCodeSchema=z.string().trim().transform(canoniserCodeAxe).refine(code=>FORMAT_AXE.test(code),'Référence attendue : A1, RN3, RR28, RL451, X20 (GP2, MC28 acceptés).')
export const roadReferencesSchema=z.array(roadCodeSchema).min(1).max(400).transform(rows=>[...new Set(rows)])
export const roadLinkSchema=z.object({code:roadCodeSchema,relation:z.enum(['ON_AXIS','ACCESS','NEARBY'])}).strict()
export const roadLinksSchema=z.array(roadLinkSchema).max(12).refine(rows=>new Set(rows.map(row=>row.code)).size===rows.length,'Chaque axe doit apparaître une seule fois.')
export type StationRoadLink=z.infer<typeof roadLinkSchema>
const FORCE={ON_AXIS:3,ACCESS:2,NEARBY:1} as const
/** Lecture tolérante : anciens codes ramenés au code actuel ; si GP1 et RN1 coexistaient, on garde la relation la plus forte. */
export function parseRoadLinks(value:unknown):StationRoadLink[]{
  if(!Array.isArray(value))return []
  const parsed=z.array(roadLinkSchema).safeParse(value);if(!parsed.success)return []
  const parCode=new Map<string,StationRoadLink>()
  for(const link of parsed.data){const avant=parCode.get(link.code);if(!avant||FORCE[link.relation]>FORCE[avant.relation])parCode.set(link.code,link)}
  return [...parCode.values()].slice(0,12)
}
