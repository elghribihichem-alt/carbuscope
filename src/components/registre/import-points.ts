import { lireLot } from '@/lib/lot-points'
import { MAX_AJOUT, ORDRE_SERVICES, REGISTRES, SERVICES, typesDe, type LigneCollee, type Registre, type Service, type TypePoint } from '@/lib/registre-terrain'

const cle = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '')
const typeDe = (registre: Registre, t: string): TypePoint | undefined => cle(t) ? typesDe(registre).find(([k, dit]) => cle(k) === cle(t) || cle(dit).startsWith(cle(t)))?.[0] : undefined
/** « Pneus, vidange » : les mots reconnus sont cochés, les autres sont ignorés. */
const servicesDits = (t: string): Service[] => { const mots = t.split(/[,;/+]/).map(cle).filter(m => m.length > 2); return ORDRE_SERVICES.filter(s => mots.some(m => cle(SERVICES[s]).startsWith(m) || cle(s).startsWith(m))) }
export type LigneImportee = LigneCollee & { type?: TypePoint; services?: Service[]; reseau?: string; acces?: string; le?: string; source?: string }

export async function lireClasseur(registre: Registre, fichier: File): Promise<{ lignes: LigneImportee[]; rejets: string[] }> {
  const { candidats, rejets } = await lireLot(fichier)
  return { rejets, lignes: candidats.map(c => ({ point: [c.lng, c.lat], repere: c.nom.slice(0, 120), type: typeDe(registre, c.type), ...(REGISTRES[registre].services ? { services: servicesDits(c.services), reseau: c.reseau.slice(0, 80) } : {}), acces: c.remarque.slice(0, 200), source: c.source.slice(0, 120), le: /^\d{4}-\d{2}-\d{2}$/.test(c.date) ? c.date : undefined })) }
}

export async function telechargerModele(registre: Registre) {
  const { titre, des, un, fichier, exemple, services } = REGISTRES[registre]
  const XLSX = await import('xlsx'), wb = XLSX.utils.book_new(), colonnes = ['Nom', 'Type', 'GPS', 'Source', 'Date du relevé', 'Remarque', ...(services ? ['Réseau', 'Services'] : [])]
  const points = XLSX.utils.aoa_to_sheet([colonnes]); points['!cols'] = [{ wch: 34 }, { wch: 26 }, { wch: 26 }, { wch: 20 }, { wch: 15 }, { wch: 40 }, { wch: 22 }, { wch: 40 }]
  XLSX.utils.book_append_sheet(wb, points, 'Points')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    [`BLACK BARIL · ${titre}`], [''], [`Une ligne par ${un}, ${MAX_AJOUT} ${des} au plus par fichier.`], ['Nom : un repère pour retrouver le lieu. Jamais le nom, le téléphone ou la plaque d’une personne.'],
    [`Type : ${typesDe(registre).map(([, dit]) => dit).join(', ')}.`], ['GPS : « latitude, longitude », en degrés décimaux.'], ['Date du relevé : au format 2026-12-24.'], ['Remarque : comment y accéder.'], ...(services ? [['Réseau : la marque affichée, si le garage en a une.'], [`Services : ${Object.values(SERVICES).join(', ')}.`]] : []),
    [''], ['Exemple'], colonnes, [...exemple]]), 'Notice')
  XLSX.writeFile(wb, `modele-${fichier}.xlsx`)
}
