'use client'
import { lireExif } from '@/lib/exif'
import type { Point } from '@/lib/stations-carte'
import { PHOTO_MAX_OCTETS } from '@/lib/suivi-affichage'

/** La photo réduite prête à partir ; la date et le lieu sont lus avant, car la réduction les efface du fichier. */
export type PhotoPrete = { image: Blob; apercu: string; le: string | null; position: Point | null }
const COTE = 1600, VISE = 320_000
export async function preparerPhoto(fichier: File): Promise<PhotoPrete> {
  const { le, position } = lireExif(await fichier.slice(0, 256_000).arrayBuffer())
  const source = await createImageBitmap(fichier).catch(() => { throw new Error('Photo illisible ici : envoyez-la en JPEG ou en PNG.') }), k = Math.min(1, COTE / Math.max(source.width, source.height))
  const toile = document.createElement('canvas'); toile.width = Math.round(source.width * k); toile.height = Math.round(source.height * k)
  const g = toile.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, toile.width, toile.height); g.drawImage(source, 0, 0, toile.width, toile.height); source.close()
  let image: Blob | null = null
  for (const q of [0.82, 0.7, 0.58, 0.45]) { image = await new Promise<Blob | null>(r => toile.toBlob(r, 'image/jpeg', q)); if (image && image.size <= VISE) break }
  if (!image || image.size > PHOTO_MAX_OCTETS) throw new Error('Cette photo n’a pas pu être réduite.')
  return { image, apercu: URL.createObjectURL(image), le, position }
}
/** Un envoi avec photo : le navigateur écrit lui-même l'en-tête du formulaire. */
export async function envoyerFormulaire(url: string, donnees: object, photo: Blob | null): Promise<string | null> {
  const f = new FormData(); f.set('donnees', JSON.stringify(donnees)); if (photo) f.set('photo', photo, 'photo.jpg')
  try { const r = await fetch(url, { method: 'POST', body: f, credentials: 'same-origin' }), j = await r.json().catch(() => ({})); return r.ok ? null : j.error ?? 'Envoi refusé.' } catch { return 'Pas de réseau : vérifiez votre connexion et réessayez.' }
}
