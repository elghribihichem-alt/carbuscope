/**
 * Photos déposées par les régies : des fichiers privés sur le serveur, jamais dans `public/`, ni dans le build, ni sur GitHub.
 * Le nom vient toujours du serveur (enseigne et identifiant du dépôt), jamais de ce qui est envoyé.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

const racine = () => path.resolve(/* turbopackIgnore: true */ process.env.BLACK_BARIL_FICHIERS || 'stockage', 'affichage')
const SUR = /^[A-Za-z0-9_-]{1,80}$/
function chemin(tenantId: string, id: string) {
  if (!SUR.test(tenantId) || !SUR.test(id)) throw new Error('Nom de fichier refusé.')
  return path.join(racine(), tenantId, `${id}.jpg`)
}
/** Un JPEG complet : son en-tête et sa fin. Un autre format, ou un fichier coupé, est refusé. */
export const estJpeg = (b: Uint8Array) => b.length > 200 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff && b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9
export async function garderPhoto(tenantId: string, id: string, contenu: Uint8Array) { const f = chemin(tenantId, id); await mkdir(path.dirname(f), { recursive: true }); await writeFile(f, contenu, { flag: 'wx' }) }
export const lirePhoto = (tenantId: string, id: string): Promise<Buffer | null> => readFile(chemin(tenantId, id)).catch(() => null)
export const effacerPhoto = (tenantId: string, id: string) => rm(chemin(tenantId, id), { force: true })
export const reponsePhoto = (b: Buffer | null) => b ? new Response(new Uint8Array(b), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" } }) : Response.json({ error: 'Photo introuvable.' }, { status: 404 })
