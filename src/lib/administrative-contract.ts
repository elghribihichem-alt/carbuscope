import {z} from 'zod'
import type {FeatureCollection,MultiPolygon} from 'geojson'

export const boundaryQuery = z.object({
  level:z.enum(['district','governorate','delegation']),
  governorate:z.string().regex(/^TN-\d{2}$/).optional(),
})
const coordinate = (min:number,max:number) => z.string().trim().min(1).transform(Number).pipe(z.number().finite().min(min).max(max))
export const locationQuery = z.object({lat:coordinate(-90,90),lng:coordinate(-180,180)})
export type AdministrativeMetadata = {version:string;source:string;receivedOn:string;importedAt:string}
export type AdministrativeProperties = {code:string;name:string;nameAr:string;parentCode:string|null;level:'governorate'|'delegation'}
export type AdministrativeBoundaryProperties = Omit<AdministrativeProperties,'level'> & {
  level:'district'|'governorate'|'delegation'
  governorates?:string[]
}
export type AdministrativeBoundaries = {
  dataset:AdministrativeMetadata|null
  displayToleranceDegrees:number
  collection:FeatureCollection<MultiPolygon,AdministrativeBoundaryProperties>
}
export type AdministrativeCandidate = AdministrativeProperties & {inside:boolean;boundaryDistanceMeters:number}
export type AdministrativeLocation = {
  dataset:AdministrativeMetadata|null
  status:'RESOLVED'|'REVIEW'|'OUTSIDE'|'UNAVAILABLE'
  boundaryToleranceMeters:number
  governorates:AdministrativeCandidate[]
  delegations:AdministrativeCandidate[]
}
