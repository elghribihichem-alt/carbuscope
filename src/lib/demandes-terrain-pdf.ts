/** Dossier d'une station ou d'un hub, à poser sur la table de la direction : le terrain, ses mesures, les avis, la visite, le compte, la décision. */
import { AUTORISATIONS, calculerCompte, chiffresDe, comparerReperes, deuxCas, ETATS, ETATS_AUTORISATION, ETATS_POINT, ETATS_REPERE, etatDe, OBJETS, ORIGINES, SENS_AVIS, SENS_DECISION, TITRES, type Demande } from './demandes-terrain'
import { dessinerFiche, dessinerMethode } from './fiche-point-pdf'
import type { FichePoint } from './fiche-point-types'
import { direServices } from './registre-terrain'
import { bulletList, checkPage, createReportPdf, finish, paragraph, pdfStamp, sectionTitle, table, type ReportPdf } from './report-pdf'
import { nombre } from './stations-carte'
import { initiales } from './troncons-axe-pdf'
import { chargerFormes } from './trous-reseau-pdf'

export type DossierPdf = { demande: Demande; fiche: FichePoint; enseigne: string; auteur: string; delegation: string; gouvernorat: string }
const jour = (iso: string) => new Date(iso).toLocaleDateString('fr-FR')
const dt = (v: number | null) => v === null ? 'non rempli' : `${nombre(v, 3)} DT`

export function composerDossier({ demande: d, fiche, enseigne, auteur, delegation, gouvernorat }: DossierPdf, formes: Parameters<typeof dessinerFiche>[2]): ReportPdf {
  const hub = fiche.objectif === 'hub', { activites, prevu, visite, mots } = OBJETS[fiche.objectif]
  const maintenant = new Date(), horodatage = `${maintenant.toLocaleDateString('fr-FR')} à ${maintenant.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`, ini = initiales(auteur)
  const pdf = createReportPdf({
    title: `${mots.pdf} ${d.numero}`, subtitle: `${d.lieu} · ${ETATS[etatDe(d)]}`, metaLines: [`Enseigne : ${enseigne}`, `Établi par : ${auteur}`, `Le ${horodatage}`],
    filigrane: ['BLACK BARIL', `${ini} · ${horodatage}`], piedDePage: `${ini} · ${horodatage} · Tracés © contributeurs OpenStreetMap (ODbL) · Population estimée (délégations 2024)`,
  })
  sectionTitle(pdf, 'Le dossier')
  table(pdf, { head: [hub ? 'Propriétaire ou contact' : 'Demandeur', 'Téléphone', hub ? 'Ouvert le' : 'Reçue le', 'Origine'], body: [[d.demandeur || 'non renseigné', d.telephone || 'non renseigné', jour(d.recueLe), ORIGINES[d.origine]]] })
  table(pdf, { head: ['Lieu', 'Surface', 'Façade', 'Profondeur', prevu, hub ? 'Situation du lieu' : 'Situation du terrain'], body: [[`${delegation}, ${gouvernorat}`, d.surfaceM2 === null ? 'non renseignée' : `${nombre(d.surfaceM2)} m²`, d.facadeM === null ? 'non renseignée' : `${nombre(d.facadeM, 1)} m`, d.profondeurM === null ? 'non renseignée' : `${nombre(d.profondeurM, 1)} m`, activites[d.activite], TITRES[d.titre]]] })
  if (hub) paragraph(pdf, `Services prévus : ${direServices(d.services) || 'à préciser'}.`, { size: 9 })
  if (d.note) paragraph(pdf, d.note, { size: 9 })
  dessinerFiche(pdf, { titre: 'L’emplacement et ce qu’il y a autour', fiche }, formes)
  if (!hub) {
    sectionTitle(pdf, 'Nous, ou une autre enseigne')
    const cas = { AUJOURDHUI: 'Aujourd’hui', NOUS: `Si ${enseigne} ouvre ici`, AUTRE: 'Si une autre enseigne ouvre ici' }
    table(pdf, { head: ['Stations à 3 km', enseigne, 'En tout', 'Présence'], body: deuxCas(chiffresDe(fiche)).map(c => [cas[c.cas], c.miennes, c.total, c.total ? `${nombre(c.miennes / c.total * 100)} %` : '-']) })
    paragraph(pdf, 'Un nombre de stations, pas des ventes.', { size: 8, muted: true })
    checkPage(pdf, 60)
    sectionTitle(pdf, 'Repères d’urbanisme')
    table(pdf, { head: ['Règle courante', 'Ce terrain', 'Résultat'], body: comparerReperes(d, fiche).map(l => [l.libelle, l.mesure, ETATS_REPERE[l.etat]]), colStyles: { 2: { cellWidth: 28 } } })
    paragraph(pdf, 'Règle commune à plusieurs communes (Sousse, Houmt Souk, Zéramdine…), pas une loi nationale : le règlement d’urbanisme de la commune du terrain décide. Distances à vol d’oiseau.', { size: 8, muted: true })
  }
  sectionTitle(pdf, 'Avis des responsables')
  if (d.avis.length) table(pdf, { head: ['Responsable', 'Avis', 'Pourquoi', 'Date'], body: d.avis.map(a => [a.fonction ? `${a.auteur}, ${a.fonction}` : a.auteur, SENS_AVIS[a.sens], a.texte || '-', jour(a.le)]), colStyles: { 2: { cellWidth: 80 } } })
  else paragraph(pdf, 'Aucun avis enregistré.', { size: 9, muted: true })
  sectionTitle(pdf, 'Visite sur place')
  if (d.visite) {
    const points = d.visite.points as Record<string, { etat: keyof typeof ETATS_POINT | null; note: string }>
    paragraph(pdf, `Le ${jour(d.visite.le)}, par ${d.visite.par}.`, { size: 9 })
    table(pdf, { head: ['Point', 'État', 'Note'], fontSize: 8, body: visite.flatMap(g => g.points).map(p => [p.libelle, points[p.id]?.etat ? ETATS_POINT[points[p.id].etat!] : 'À vérifier', points[p.id]?.note || '-']), colStyles: { 1: { cellWidth: 26 } } })
  } else paragraph(pdf, 'Lieu pas encore visité.', { size: 9, muted: true })
  if (d.compte) {
    const c = d.compte, r = calculerCompte(c)
    sectionTitle(pdf, 'Petit compte')
    table(pdf, { head: ['Chiffres de l’enseigne', 'Valeur'], body: [...('litresJour' in c ? [['Litres vendus par jour', c.litresJour === null ? 'non rempli' : `${nombre(c.litresJour)} L`], ['Marge par litre', dt(c.margeLitre)]] : [['Véhicules par jour', c.vehiculesJour === null ? 'non rempli' : nombre(c.vehiculesJour)], ['Marge par véhicule', dt(c.margeVehicule)], ['Jours ouverts par mois', c.joursMois === null ? 'non rempli' : nombre(c.joursMois)]]), ['Autres revenus nets par mois', dt(c.autresRevenus)], ['Charges par mois', dt(c.charges)], ['Remboursement du crédit par mois', dt(c.credit)], ['Argent investi', dt(c.investissement)],
      ...(r ? [['Résultat par mois', dt(Math.round(r.resultat))], ['Argent retrouvé en', r.moisRetour ? `${nombre(r.moisRetour)} mois` : '-']] : [])] })
    paragraph(pdf, `Hypothèses de l’enseigne, sous sa responsabilité.${r ? ' Autres revenus et crédit non remplis : comptés à zéro.' : ' Résultat calculé quand l’activité, la marge et les charges sont remplies.'}`, { size: 8, muted: true })
  }
  checkPage(pdf, 30)
  sectionTitle(pdf, 'Décision')
  if (d.decisions.length) bulletList(pdf, d.decisions.map(x => `${jour(x.le)} : ${SENS_DECISION[x.sens]}, par ${x.par}. ${x.motif}`), { size: 9 })
  else paragraph(pdf, 'Aucune décision enregistrée.', { size: 9, muted: true })
  if (d.autorisations && Object.keys(d.autorisations).length) {
    checkPage(pdf, 70)
    sectionTitle(pdf, 'Autorisations')
    table(pdf, { head: ['Étape', 'État', 'Date', 'Référence'], body: AUTORISATIONS.map(a => { const x = d.autorisations![a.id]; return [a.libelle, x ? ETATS_AUTORISATION[x.etat] : 'Pas commencée', x?.le ? jour(x.le) : '-', x?.reference || '-'] }) })
  }
  if (d.contrat) paragraph(pdf, `Contrat ${d.contrat.reference}, signé le ${jour(d.contrat.signeLe)}.`, { size: 9 })
  dessinerMethode(pdf, fiche.objectif)
  return pdf
}
export const telechargerDossier = async (o: DossierPdf) => finish(composerDossier(o, await chargerFormes().catch(() => null)), `black-baril-${o.demande.numero.toLowerCase()}-${pdfStamp()}.pdf`)
