/** Date et position écrites dans une photo par le téléphone. Beaucoup d'applications (WhatsApp surtout) les effacent : on rend alors null. */
import type { Point } from './stations-carte'

export function lireExif(tampon: ArrayBuffer): { le: string | null; position: Point | null } {
  const rien = { le: null, position: null }, v = new DataView(tampon)
  try {
    if (v.getUint16(0) !== 0xffd8) return rien
    let o = 2
    while (o + 4 < v.byteLength) {
      const marque = v.getUint16(o), taille = v.getUint16(o + 2)
      if (marque === 0xffe1 && v.getUint32(o + 4) === 0x45786966) return lireTiff(v, o + 10)
      if ((marque & 0xff00) !== 0xff00 || marque === 0xffda) return rien
      o += 2 + taille
    }
  } catch { /* métadonnées coupées ou inhabituelles */ }
  return rien
}
function lireTiff(v: DataView, base: number): { le: string | null; position: Point | null } {
  const petit = v.getUint16(base) === 0x4949, u16 = (o: number) => v.getUint16(o, petit), u32 = (o: number) => v.getUint32(o, petit)
  const champs = (o: number) => { const m = new Map<number, number>(); if (!o) return m; for (let i = 0, n = u16(base + o); i < n; i++) { const e = base + o + 2 + i * 12; m.set(u16(e), e) } return m }
  const texte = (e: number | undefined) => { if (e === undefined) return ''; const n = u32(e + 4), d = n > 4 ? base + u32(e + 8) : e + 8; return Array.from({ length: n }, (_, i) => String.fromCharCode(v.getUint8(d + i))).join('').replace(/\0/g, '') }
  const degres = (e: number | undefined) => { if (e === undefined) return NaN; const d = base + u32(e + 8), r = (i: number) => u32(d + i * 8) / u32(d + i * 8 + 4); return r(0) + r(1) / 60 + r(2) / 3600 }
  const racine = champs(u32(base + 4)), pointeur = (t: number) => { const e = racine.get(t); return e === undefined ? 0 : u32(e + 8) }, exif = champs(pointeur(0x8769)), gps = champs(pointeur(0x8825))
  const j = (texte(exif.get(0x9003)) || texte(racine.get(0x0132))).match(/^(\d{4}):(\d{2}):(\d{2})/), lat = degres(gps.get(2)) * (texte(gps.get(1)) === 'S' ? -1 : 1), lng = degres(gps.get(4)) * (texte(gps.get(3)) === 'W' ? -1 : 1)
  return { le: j && j[1] !== '0000' ? `${j[1]}-${j[2]}-${j[3]}` : null, position: lat >= 30 && lat <= 38 && lng >= 7 && lng <= 12.5 ? [Math.round(lng * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6] : null }
}
