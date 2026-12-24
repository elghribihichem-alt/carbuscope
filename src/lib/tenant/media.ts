import type {SessionUser} from '@/lib/types'
import { catalogValues, mergeCatalogValues } from './catalog'
import { FACE_FIELDS } from '@/lib/media/shared'

// Permissions/visibility fields are intentionally excluded: tenant edits never grant access.
export const MEDIA_PRIVATE_FIELDS=FACE_FIELDS.filter(field=>field.edit==='GESTIONNAIRE').map(field=>field.key)
export async function applyMediaValues<T extends {id:string}>(user:SessionUser,rows:T[]):Promise<T[]> {
  const entries=await catalogValues(user,'MEDIA_FACE')
  const byId=new Map(entries.map(entry=>[entry.entityId,entry.values]))
  return rows.map(row=>mergeCatalogValues(row,byId.get(row.id),MEDIA_PRIVATE_FIELDS))
}
