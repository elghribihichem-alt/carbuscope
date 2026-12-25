/** Rapport Shadow Market : ce qui a été vu sur place, les stations exposées, puis la liste des points. */
import { part, RAYONS_KM, type Impact } from './points-informels'
import { dernierPassage, direEtat, direProduits, direType, etatDe, trierReleves, type EspacePoints, type Etat } from './registre-terrain'
import { createReportPdf, finish, kpiGrid, paragraph, pdfStamp, sectionTitle, table, type ReportPdf } from './report-pdf'
import { distance } from './stations-carte'

export type RapportShadow = { espace: EspacePoints; impact: Impact; rayonKm: number; nom: (code: string) => string }
/** Ce qui est constaté d'abord, puis ce qui reste à vérifier. */
const RANG: Record<Etat, number> = { VU: 0, REPERE: 1, DISPARU: 2 }
const jour = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/')

export function composerRapportShadow({ espace, impact, rayonKm, nom }: RapportShadow): ReportPdf {
  const { enseigne, points } = espace, mienne = impact.enseignes.find(e => e.own), rayon = distance(rayonKm)
  const pdf = createReportPdf({ title: 'Shadow Market', subtitle: `${enseigne} · points de vente informels recensés`, metaLines: [`Établi par : ${espace.auteur}`, `Le ${new Date().toLocaleDateString('fr-FR')}`, `Stations mesurées à moins de ${rayon}`] })
  kpiGrid(pdf, [{ label: 'Points vus sur place', value: String(impact.vus) }, { label: 'Repérés à distance, à vérifier', value: String(impact.aVerifier) }, { label: `Stations ${enseigne} exposées`, value: mienne ? `${mienne.exposees} sur ${mienne.total}` : '-' }, { label: 'Part du réseau', value: mienne ? part(mienne.exposees, mienne.total) : '-' }])
  paragraph(pdf, 'Seuls les points vus sur place entrent dans les calculs. Le recensement n’est pas complet, et aucune vente perdue n’est estimée. Distances à vol d’oiseau.', { size: 8, muted: true })
  const exposees = impact.expositions.filter(e => e.station.own && e.nombres[rayonKm as (typeof RAYONS_KM)[number]])
  sectionTitle(pdf, `Stations ${enseigne} exposées`)
  if (exposees.length) table(pdf, { head: ['Station', 'Gouvernorat', ...RAYONS_KM.map(r => `À ${distance(r)}`), 'Point le plus proche'], body: exposees.map(e => [e.station.name, nom(e.station.gouvernorat), ...RAYONS_KM.map(r => e.nombres[r]), `${e.proche.point.repere}, ${distance(e.proche.km)}`]) })
  else paragraph(pdf, impact.vus ? `Aucune station ${enseigne} à moins de ${rayon} d’un point vu sur place.` : 'Aucun point vu sur place : l’impact ne peut pas encore être mesuré.', { size: 9, muted: true })
  if (impact.vus) {
    sectionTitle(pdf, 'Toutes les enseignes')
    table(pdf, { head: ['Enseigne', 'Stations exposées', 'Stations à position sûre', 'Part'], body: impact.enseignes.map(e => [e.nom, e.exposees, e.total, part(e.exposees, e.total)]) })
  }
  sectionTitle(pdf, 'Points recensés')
  const lignes = [...points].sort((a, b) => RANG[etatDe(a)] - RANG[etatDe(b)] || nom(a.gouvernorat).localeCompare(nom(b.gouvernorat), 'fr'))
  table(pdf, { head: ['Point', 'Type', 'État', 'Lieu', 'Dernier constat', 'Produits relevés'], fontSize: 8, body: lignes.map(p => { const r = dernierPassage(p) ?? trierReleves(p.releves)[0], produits = trierReleves(p.releves).find(x => x.produits.length)
    return [`${p.repere}\n${p.code}`, direType('INFORMEL', p.type), direEtat('INFORMEL', etatDe(p)).libelle, `${nom(p.delegation)}, ${nom(p.gouvernorat)}\n${p.point[1].toFixed(5)}, ${p.point[0].toFixed(5)}`, jour(r.le), produits ? direProduits(produits) : '-'] }) })
  return pdf
}
export async function telechargerRapportShadow(r: RapportShadow) { return finish(composerRapportShadow(r), `black-baril-shadow-market-${pdfStamp()}.pdf`) }
