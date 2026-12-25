/**
 * Exports de l'affichage urbain, en Excel et en PDF. Décision de l'utilisateur (25/12/2026) : le lieu est dit par son adresse,
 * jamais par ses coordonnées GPS, parce que ces fichiers partent chez les agences et les régies.
 * La liste destinée à une régie ne contient que ses faces et ses prix : ni avis, ni budget, ni autre régie (même décision).
 */
import { afficheDe, direConstat, direFormat, ECLAIRAGES, ORIENTATIONS, type Panneau } from './affichage'
import { autourDe, AVIS, direRegie, direSens, direStation, direTaille, finDe, direPeriode, periodeDe, doute, type Bilan, type Campagne, type Ligne, type LigneRegie, type SaisieCampagne, type Vue } from './campagnes'
import { casseNomStation } from './libelles-station'
import { distance, nombre } from './stations-carte'

export type NomLieu = (code: string) => string
export type Cellule = string | number | null | { formule: string; valeur: number }
export type Feuille = { nom: string; titres: string[]; largeurs: number[]; lignes: Cellule[][]; formats?: Record<number, string> }
export const dt = (n: number) => `${nombre(n, 3)} DT`
const jour = (iso: string | null) => iso ? iso.split('-').reverse().join('/') : ''
export const adresseDe = (p: Pick<Panneau, 'repere' | 'delegation' | 'gouvernorat'>, nom: NomLieu) => [p.repere, nom(p.delegation), nom(p.gouvernorat)].filter(Boolean).join(', ')
const MONTANT = '#,##0.###'

const DOUTES = ['Relevé', 'Probable, à confirmer', 'Inconnu : la plus courte des deux distances'] as const
export const feuillePanneaux = (vues: Vue[], nom: NomLieu): Feuille => ({
  nom: 'Panneaux', titres: ['Panneau', 'Face', 'Régie', 'Adresse', 'Format', 'Regarde vers', 'Direction du conducteur', 'Éclairage', 'Bas du panneau (m)', 'Passages par jour déclarés par la régie', 'Notre première station, par la route', 'Distance par la route', 'Premier concurrent, par la route', 'Distance du concurrent', 'Vu affiché', 'Vu le', 'Origine', 'Sens du conducteur'],
  largeurs: [15, 12, 18, 58, 12, 14, 26, 16, 12, 16, 26, 11, 30, 11, 28, 11, 22, 26],
  lignes: vues.map((v): Cellule[] => { const { panneau: p, face: f } = v, a = autourDe(v), c = afficheDe(p, f.id)
    return [p.code, f.code, p.regie, adresseDe(p, nom), direFormat(f), f.orientation ? ORIENTATIONS[f.orientation] : null, f.direction, f.eclairage && ECLAIRAGES[f.eclairage], f.basM, f.passages, a.notre && casseNomStation(a.notre.station.name), a.notre && distance(a.notre.km), a.concurrent && direStation(a.concurrent.station), a.concurrent && distance(a.concurrent.km), c ? direConstat(c) : null, c ? jour(c.le) : null, p.origine === 'COMMUN' ? 'Référentiel commun' : 'Repéré par votre enseigne', a.route ? DOUTES[doute(v)] : 'Route non connue'] }),
  formats: { 9: '#,##0' },
})

const lieuLigne = (l: Ligne, nom: NomLieu) => l.vue ? adresseDe(l.vue.panneau, nom) : 'Panneau supprimé ou hors de votre périmètre'
export const lectureLigne = (l: Ligne) => !l.vue ? '' : l.vue.avis === 'A_CONFIRMER' ? l.vue.probable ? `Sens probable, à confirmer. ${direSens(l.vue.probable)}` : 'Orientation de la face à relever.' : l.vue.sens[0] ? direSens(l.vue.sens[0]) : 'La route de ce panneau n’est pas dans le fichier routier.'
const AVIS_COLONNES = [5, 6]
/** `regie` : la feuille part chez elle, sans les colonnes d'avis. */
export function feuilleFaces(b: Bilan, nom: NomLieu, regie = false): Feuille {
  const garder = Array.from({ length: 12 }, (_, i) => i).filter(i => !regie || !AVIS_COLONNES.includes(i)), lettre = (i: number) => 'ABCDEFGHIJKL'[garder.indexOf(i)], trier = <T,>(l: T[]) => garder.map(i => l[i])
  const formats: Record<number, string> = { 7: '#,##0', 8: MONTANT, 10: '0.##%', 11: MONTANT }
  return { nom: 'Faces', titres: trier(['Face', 'Panneau', 'Régie', 'Adresse', 'Format', 'Avis', 'Ce que rencontre le conducteur', 'Passages par jour déclarés par la régie', 'Prix pour 7 jours (DT HT)', 'Semaines de 7 jours', 'Remise', 'Coût (DT HT)']),
    largeurs: trier([12, 15, 18, 58, 12, 24, 70, 16, 14, 11, 9, 14]), formats: Object.fromEntries(Object.entries(formats).map(([i, z]) => [garder.indexOf(Number(i)), z])),
    lignes: [...b.lignes.map((l, i): Cellule[] => [l.retenue.code, l.vue?.panneau.code ?? null, direRegie(l.retenue.regie), lieuLigne(l, nom), l.vue?.format ?? null, l.vue ? AVIS[l.vue.avis].libelle : null, lectureLigne(l), l.vue?.face.passages ?? null, l.retenue.prix, l.semaines, l.pct / 100, { formule: `${lettre(8)}${i + 2}*${lettre(9)}${i + 2}*(1-${lettre(10)}${i + 2})`, valeur: l.cout }]),
      ...(b.lignes.length ? [['Total', null, null, null, null, null, null, null, null, null, null, { formule: `SUM(${lettre(11)}2:${lettre(11)}${b.lignes.length + 1})`, valeur: b.total }] as Cellule[]] : [])].map(trier) }
}
export const feuilleRegies = (regies: LigneRegie[], nom: NomLieu): Feuille => ({
  nom: 'Régies', titres: ['Régie', 'Format', 'Faces', 'Orientation connue', 'Conduisent à une de nos stations', 'Gouvernorats', 'Prix pour 7 jours (DT HT)'], largeurs: [20, 14, 9, 12, 18, 40, 14], formats: { 6: MONTANT },
  lignes: regies.flatMap(r => r.formats.map((f): Cellule[] => [direRegie(r.regie), direTaille(f.format), f.faces, f.orientees, f.utiles, r.gouvernorats.map(nom).join(', '), f.prix])),
})
const feuilleContexte = (c: Campagne | SaisieCampagne, b: Bilan, enseigne: string): Feuille => ({ nom: 'Contexte', titres: ['BLACK BARIL · Campagne d’affichage', c.nom], largeurs: [32, 90], lignes: [
  ['Enseigne', enseigne], ['Début', jour(c.debut) || 'À fixer'], ['Fin', jour(finDe(c.debut, c.semaines)) || 'À fixer'], ['Durée', `${c.semaines} semaine${c.semaines > 1 ? 's' : ''} de 7 jours`], ['Total', b.total], ['Budget', c.budget],
  ...b.argent.map((p): Cellule[] => [p.nom, `${dt(p.cout)} pour ${p.faces} face${p.faces > 1 ? 's' : ''}`]),
  ['Prix', 'Saisis par l’enseigne ou son agence, hors taxes, pose et impression comprises. Ce ne sont pas des tarifs publiés par les régies.'], ['Avis', 'Calculés sur les routes d’OpenStreetMap, sans les rues de quartier, à confirmer sur place. Sans l’orientation de la face, aucun avis n’est donné.'], ['Passages', 'Déclarés par la régie, pas mesurés. Ceux d’un même axe ne s’additionnent pas.']] })

export async function telechargerClasseur(fichier: string, feuilles: Feuille[]) {
  const XLSX = await import('xlsx'), livre = XLSX.utils.book_new()
  for (const f of feuilles) {
    const ws = XLSX.utils.aoa_to_sheet([f.titres, ...f.lignes.map(l => l.map(v => v === '' || v === null ? null : typeof v === 'object' ? { t: 'n', v: v.valeur, f: v.formule } : v))])
    f.lignes.forEach((_, r) => { for (const [c, z] of Object.entries(f.formats ?? {})) { const x = ws[XLSX.utils.encode_cell({ r: r + 1, c: Number(c) })]; if (x?.t === 'n') x.z = z } })
    ws['!cols'] = f.largeurs.map(wch => ({ wch }))
    if (f.nom !== 'Contexte' && f.lignes.length) ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: f.lignes.length, c: f.titres.length - 1 } }) }
    XLSX.utils.book_append_sheet(livre, ws, f.nom)
  }
  XLSX.writeFile(livre, fichier)
}
export const classeurCampagne = (c: SaisieCampagne, b: Bilan, regies: LigneRegie[], enseigne: string, nom: NomLieu) => telechargerClasseur(`${fichierDe(c.nom)}.xlsx`, [feuilleFaces(b, nom), feuilleRegies(regies, nom), feuilleContexte(c, b, enseigne)])
export const classeurRegie = (c: SaisieCampagne, b: Bilan, regie: string, nom: NomLieu) => telechargerClasseur(`${fichierDe(`${c.nom} ${direRegie(regie)}`)}.xlsx`, [feuilleFaces(b, nom, true)])
export const fichierDe = (nom: string) => `black-baril-campagne-${nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'affichage'}`

const texteDe = (v: Cellule) => v === null ? '' : typeof v === 'object' ? nombre(v.valeur, 3) : typeof v === 'number' ? nombre(v, 3) : v
export async function pdfPanneaux(vues: Vue[], nom: NomLieu, enseigne: string, auteur: string) {
  const { createReportPdf, finish, paragraph, pdfStamp, sectionTitle, table } = await import('./report-pdf'), f = feuillePanneaux(vues, nom), n = new Set(vues.map(v => v.panneau.id)).size
  const pdf = createReportPdf({ title: 'Panneaux d’affichage', orientation: 'landscape', subtitle: `${f.lignes.length} face${f.lignes.length > 1 ? 's' : ''} sur ${n} panneau${n > 1 ? 'x' : ''}`, metaLines: [`Enseigne : ${enseigne}`, `Établi par : ${auteur}`] })
  sectionTitle(pdf, 'Une ligne par face')
  const garder = [1, 2, 3, 4, 5, 9, 10, 11, 12, 13, 14]
  table(pdf, { head: ['Face', 'Régie', 'Adresse', 'Format', 'Regarde vers', 'Passages déclarés / jour', 'Notre station', 'Distance', 'Concurrent', 'Distance', 'Vu affiché'], body: f.lignes.map(l => garder.map(i => texteDe(l[i]))), fontSize: 7, rowPageBreak: 'avoid', colStyles: { 2: { cellWidth: 68 }, 5: { halign: 'right' } } })
  paragraph(pdf, 'Distances par la route, sens uniques compris, à 8 km au plus ; les rues de quartier ne sont pas connues. Tant que l’orientation d’une face n’est pas relevée, c’est la plus courte des deux directions possibles, ou celle que laisse penser la régie : à confirmer. Les passages sont ceux que la régie déclare : ils ne sont pas mesurés, et ceux d’un même axe ne s’additionnent pas.', { size: 8, muted: true })
  return finish(pdf, `black-baril-panneaux-${pdfStamp()}.pdf`)
}
/** Une demande à une seule régie. `b` ne porte que ses faces. */
export async function pdfRegie(c: SaisieCampagne, b: Bilan, regie: string, enseigne: string, logo: string | null, auteur: string, nom: NomLieu) {
  const { chargerImagePdf, createReportPdf, finish, paragraph, pdfStamp, sectionTitle, table } = await import('./report-pdf'), f = feuilleFaces(b, nom, true), n = b.lignes.length
  const pdf = createReportPdf({ title: c.nom, orientation: 'landscape', subtitle: `Faces demandées à ${direRegie(regie)}`, classification: 'Demande de l’enseigne', logoDroite: { image: await chargerImagePdf(logo), libelle: enseigne }, metaLines: [`Enseigne : ${enseigne}`, `Établi par : ${auteur}`, `Durée : ${c.semaines} semaine${c.semaines > 1 ? 's' : ''} de 7 jours${c.debut ? `, du ${jour(c.debut)} au ${jour(finDe(c.debut, c.semaines))}` : ', dates à fixer'}`, `Total : ${dt(b.total)} hors taxes pour ${n} face${n > 1 ? 's' : ''}`] })
  sectionTitle(pdf, 'Les faces')
  table(pdf, { head: ['Face', 'Panneau', 'Adresse', 'Format', 'Semaines', 'Prix, 7 jours HT', 'Remise', 'Coût HT'], body: f.lignes.slice(0, n).map((l, i) => [texteDe(l[0]), texteDe(l[1]), texteDe(l[3]), texteDe(l[4]), direPeriode(periodeDe(c, b.lignes[i].retenue)), dt(b.lignes[i].retenue.prix), `${nombre(b.lignes[i].pct, 2)} %`, dt(b.lignes[i].cout)]), rowPageBreak: 'avoid', colStyles: { 2: { cellWidth: 100 }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' } } })
  paragraph(pdf, 'Prix hors taxes, pose et impression comprises. Pour chaque face, merci de confirmer la disponibilité, le côté vers lequel elle regarde, et de joindre une photo récente.', { size: 9 })
  return finish(pdf, `${fichierDe(`${c.nom} ${direRegie(regie)}`)}-${pdfStamp()}.pdf`)
}
export async function pdfCampagne(c: SaisieCampagne, b: Bilan, enseigne: string, auteur: string, nom: NomLieu) {
  const { createReportPdf, finish, kpiGrid, paragraph, pdfStamp, sectionTitle, table } = await import('./report-pdf'), fin = finDe(c.debut, c.semaines), pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`
  const pdf = createReportPdf({ title: c.nom, orientation: 'landscape', subtitle: 'Campagne d’affichage', metaLines: [`Enseigne : ${enseigne}`, `Établi par : ${auteur}`, 'Document interne : contient votre avis sur les faces et les prix de toutes les régies.'] })
  kpiGrid(pdf, [
    { label: 'Total hors taxes', value: dt(b.total), sub: c.budget === null ? 'Sans budget fixé' : b.total > c.budget ? `Dépasse le budget de ${dt(b.total - c.budget)}` : `Reste ${dt(c.budget - b.total)} sur ${dt(c.budget)}` },
    { label: 'Faces', value: String(b.lignes.length), sub: pluriel(b.regies.length, 'régie') },
    { label: 'Durée', value: `${pluriel(c.semaines, 'semaine')} de 7 jours`, sub: c.debut ? `Du ${jour(c.debut)} au ${jour(fin)}` : 'Dates à fixer' },
    { label: 'Coût moyen par face, 7 jours', value: b.moyenne === null ? '-' : dt(b.moyenne), sub: 'Remises comprises' },
  ])
  const part = (n: number) => b.total ? `${nombre(n * 100 / b.total)} %` : '-'
  sectionTitle(pdf, 'Où va l’argent')
  table(pdf, { head: ['Ce que l’argent achète', 'Faces', 'Coût HT', 'Part'], body: b.argent.map(p => [p.nom, p.faces, dt(p.cout), part(p.cout)]), colStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } } })
  if (b.regies.length > 1) { sectionTitle(pdf, 'Par régie'); table(pdf, { head: ['Régie', 'Faces', 'Coût HT', 'Part'], body: b.regies.map(p => [direRegie(p.nom), p.faces, dt(p.cout), part(p.cout)]), colStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } } }) }
  sectionTitle(pdf, 'Les faces retenues')
  table(pdf, { head: ['Face', 'Régie', 'Adresse', 'Format', 'Avis', 'Ce que rencontre le conducteur', 'Semaines', '7 jours HT', 'Coût HT'], body: b.lignes.map(l => [l.retenue.code, direRegie(l.retenue.regie), lieuLigne(l, nom), l.vue?.format ?? '', l.vue ? AVIS[l.vue.avis].libelle : '', lectureLigne(l), direPeriode(periodeDe(c, l.retenue)), dt(l.retenue.prix), dt(l.cout)]), fontSize: 7.5, rowPageBreak: 'avoid', colStyles: { 2: { cellWidth: 66 }, 5: { cellWidth: 66 }, 7: { halign: 'right' }, 8: { halign: 'right' } } })
  paragraph(pdf, 'Prix saisis par l’enseigne ou son agence, pose et impression comprises. Avis calculés sur les routes d’OpenStreetMap, sans les rues de quartier, à confirmer sur place ; aucun avis sans l’orientation de la face. Aucune audience n’est estimée.', { size: 8, muted: true })
  return finish(pdf, `${fichierDe(c.nom)}-${pdfStamp()}.pdf`)
}
