import type { z } from 'zod'
import { AffichageError } from '@/lib/tenant/affichage'
import { estJpeg } from '@/lib/stockage'
import { PHOTO_MAX_OCTETS } from '@/lib/suivi-affichage'
import { TerrainError, thandle } from '@/lib/terrain/session'

/** Un formulaire : `donnees` en JSON et, s'il y en a une, `photo`. Le corps est coupé dès qu'il dépasse la taille permise. */
export async function lireEnvoi<T>(req: Request, schema: z.ZodType<T>): Promise<{ data: T; photo: Uint8Array | null }> {
  const max = PHOTO_MAX_OCTETS + 20_000, morceaux: Uint8Array[] = []
  let taille = 0
  const lecteur = req.body?.getReader()
  while (lecteur) { const { done, value } = await lecteur.read(); if (done) break; taille += value.length; if (taille > max) { await lecteur.cancel(); throw new TerrainError(413, 'Photo trop lourde.') } morceaux.push(value) }
  const form = await new Response(new Blob(morceaux as BlobPart[]), { headers: { 'Content-Type': req.headers.get('content-type') ?? '' } }).formData().catch(() => null), brut = form?.get('donnees'), fichier = form?.get('photo')
  if (typeof brut !== 'string') throw new TerrainError(400, 'Envoi illisible.')
  let valeur: unknown
  try { valeur = JSON.parse(brut) } catch { throw new TerrainError(400, 'Envoi illisible.') }
  const data = lire(schema, valeur), photo = fichier instanceof Blob ? new Uint8Array(await fichier.arrayBuffer()) : null
  if (photo && !estJpeg(photo)) throw new TerrainError(415, 'Cette photo n’est pas un JPEG lisible.')
  return { data, photo }
}
export function lire<T>(schema: z.ZodType<T>, valeur: unknown): T { const lu = schema.safeParse(valeur); if (!lu.success) throw new TerrainError(400, lu.error.issues[0]?.message ?? 'Saisie invalide.'); return lu.data }
/** Un refus du métier (face hors demande, trop de photos…) est dit tel quel à la régie. */
export const rhandle = (fn: () => Promise<Response>) => thandle(async () => { try { return await fn() } catch (e) { if (e instanceof AffichageError) throw new TerrainError(422, e.message); throw e } })
