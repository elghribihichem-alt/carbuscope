/**
 * Contenu des rapports « Mon réseau » et « Concurrence » (24/12/2026). Calcul pur : mêmes fonctions que Mes stations et
 * Concurrence, pour qu'un rapport ne dise jamais autre chose que l'écran. Un tableau long s'arrête à LIMITE lignes et le dit dans son titre.
 * Trafic, taux de services et noms de fichiers sources n'y figurent pas : ils ne permettent aucune décision aujourd'hui.
 */
import { analyzeCompetition, defaultCompetitionFilters, NETWORK_BRANDS, selectCompetitionStations } from './competition'
import { analyserAxes, SITUATIONS_AXE } from './concurrence-axes'
import { genererConstats } from './constats-concurrence'
import { couleurEnseigne } from './enseigne-couleurs'
import { lieuNonFiable } from './proximite-stations'
import type { ReportSection } from './report-center'
import type { ReportBar, ReportSlice } from './report-visuals'
import { lireSituation, SITUATION_CODES, SITUATIONS, situationConfirmee } from './situation'
import { CLASSES, nomsDesClasses, type Classe } from './station-classification'
import { A_COMPLETER, compterManques, MANQUES } from './station-completude'
import { codeGouvStation, nomDelegStation, nomGouvStation } from './territoire/station'
import { analyserSerrees, direEnseignes, direLieu, SEUIL_DEPART_M } from './stations-serrees'
import { analyserTrous, SITUATIONS as SITUATIONS_TROUS, type SituationDelegation } from './trous-reseau'
import { STATUS_LABELS, type StationDTO } from './types'

export type ContenuRapport = { sections: ReportSection[]; territoires: ReportBar[]; repartition: { title: string; rows: ReportSlice[] }; notes: string[] }
const LIMITE = 20
/** De la classe la plus forte à la plus faible : une seule teinte qui s'éclaircit. */
const COULEUR_CLASSE: Record<Classe, string> = { A: '#084f59', B: '#0f7d8c', C: '#6bb6c2', D: '#abd8de' }
const pct = (n: number, total: number) => total ? Math.round(n * 1000 / total) / 10 : 0
const km = (v: number) => Math.round(v * 10) / 10
function borner<T>(titre: string, lignes: T[], limite = LIMITE): { titre: string; lignes: T[] } {
  return lignes.length > limite ? { titre: `${titre} · ${limite} sur ${lignes.length}`, lignes: lignes.slice(0, limite) } : { titre, lignes }
}
function compter<K>(stations: StationDTO[], cle: (s: StationDTO) => K): Map<K, number> {
  const m = new Map<K, number>()
  for (const s of stations) m.set(cle(s), (m.get(cle(s)) ?? 0) + 1)
  return m
}
function presence(stations: StationDTO[], marque: string): ReportBar[] {
  const m = new Map<string, ReportBar>()
  for (const s of stations) {
    const label = nomGouvStation(s).trim() || 'Non renseigné', cle = codeGouvStation(s) ?? label, l = m.get(cle) ?? { label, own: 0, rivals: 0 }
    if (s.brandSlug === marque) l.own++; else l.rivals++
    m.set(cle, l)
  }
  return [...m.values()].sort((a, b) => pct(a.own, a.own + a.rivals) - pct(b.own, b.own + b.rivals) || a.label.localeCompare(b.label, 'fr'))
}
const tableauPresence = (lignes: ReportBar[], nom: string): ReportSection => ({ title: 'Présence par gouvernorat, de la plus faible à la plus forte', columns: ['Gouvernorat', nom, 'Autres enseignes', `Part ${nom} (%)`], rows: lignes.map(l => [l.label, l.own, l.rivals, pct(l.own, l.own + l.rivals)]) })
const noteStaroil = (n: number) => n ? [`${n} station(s) Staroil à relever sont hors calcul pour les délégations et les axes ; elles restent dans les nombres de stations.`] : []

/** @param stations toutes les enseignes visibles, déjà limitées au territoire du rapport */
export function contenuReseau(stations: StationDTO[], marque: string, nom: string): ContenuRapport {
  const miennes = stations.filter(s => s.brandSlug === marque), noms = nomsDesClasses(stations), territoires = presence(stations, marque)
  const classes = compter(miennes, s => s.classification?.category ?? null), manques = compterManques(miennes), etats = compter(miennes, s => s.status)
  const classees = miennes.filter(s => s.classification), libelle = (c: Classe) => `${c} · ${noms[c]}`
  const stationsDeClasse = (c: Classe, sens: 1 | -1): ReportSection => {
    const { titre, lignes } = borner(`Stations ${libelle(c)}`, miennes.filter(s => s.classification?.category === c).sort((a, b) => sens * ((b.classification!.score ?? 101) - (a.classification!.score ?? 101)) || a.name.localeCompare(b.name, 'fr')))
    return { title: titre, columns: ['Station', 'Gouvernorat', 'Délégation', 'Situation', 'Note / 100', 'Origine'], rows: lignes.map(s => [s.name, nomGouvStation(s), nomDelegStation(s) || 'À établir', lireSituation(s) ? SITUATIONS[lireSituation(s)!].libelle : 'À établir', s.classification!.score ?? 'Non calculée', s.classification!.imposee ? 'Imposée' : s.classification!.provisoire ? 'Provisoire' : 'Calculée']) }
  }
  return {
    territoires,
    repartition: { title: `Stations ${nom} par classe`, rows: [...CLASSES.map(c => ({ label: libelle(c), count: classes.get(c) ?? 0, couleur: COULEUR_CLASSE[c] })), { label: 'Non classées', count: classes.get(null) ?? 0, couleur: '#c2bcae' }].filter(r => r.count > 0) },
    sections: [
      { title: 'L’essentiel', columns: ['Indicateur', 'Valeur'], rows: [
        [`Stations ${nom}`, miennes.length], ['En service', etats.get('ACTIVE') ?? 0], ['Gouvernorats couverts', `${territoires.filter(t => t.own).length} sur ${territoires.length}`],
        ['Part de présence dans le territoire (%)', pct(miennes.length, stations.length)], [`Stations ${libelle('A')} et ${libelle('B')}`, (classes.get('A') ?? 0) + (classes.get('B') ?? 0)],
        ['Situations confirmées', `${miennes.filter(situationConfirmee).length} sur ${miennes.length}`]] },
      tableauPresence(territoires, nom),
      { title: 'Stations par classe', columns: ['Classe', 'Stations', 'Part (%)', 'Dont provisoires', 'Dont imposées'], rows: [...CLASSES.map(c => { const l = classees.filter(s => s.classification!.category === c); return [libelle(c), l.length, pct(l.length, miennes.length), l.filter(s => s.classification!.provisoire).length, l.filter(s => s.classification!.imposee).length] }), ...(classes.get(null) ? [['Non classées', classes.get(null)!, pct(classes.get(null)!, miennes.length), '—', '—']] : [])] },
      { title: 'Stations par situation', columns: ['Situation', 'Stations', 'Dont confirmées', ...CLASSES.map(libelle)], rows: [...SITUATION_CODES, null].flatMap(code => { const l = miennes.filter(s => lireSituation(s) === code); return l.length ? [[code ? SITUATIONS[code].libelle : 'À établir', l.length, l.filter(situationConfirmee).length, ...CLASSES.map(c => l.filter(s => s.classification?.category === c).length)]] : [] }) },
      stationsDeClasse('A', 1), stationsDeClasse('D', -1),
      { title: 'État des stations', columns: ['État', 'Stations'], rows: [...etats].sort((a, b) => b[1] - a[1]).map(([e, n]) => [STATUS_LABELS[e] ?? e, n]) },
      { title: 'Fiches à compléter', columns: ['Information manquante', 'Fiches', 'Précision'], rows: MANQUES.filter(k => manques[k]).map(k => [A_COMPLETER[k].libelle, manques[k], A_COMPLETER[k].aide]) },
    ],
    notes: ['La classe suit la grille de votre enseigne au jour du rapport. Elle est provisoire quand une mesure manque ou que la situation n’est pas confirmée.', 'Une station peut figurer plusieurs fois dans les fiches à compléter.'],
  }
}

/** Même sélection que l'écran Concurrence à son ouverture : stations en service ou à l'état inconnu, cinq enseignes, rayon de départ. */
export function contenuConcurrence(stations: StationDTO[], reseauEntier: StationDTO[], marque: string, nom: string): ContenuRapport {
  const filtres = defaultCompetitionFilters(), retenues = selectCompetitionStations(stations, filtres, marque, []), analyse = analyzeCompetition(retenues, marque, filtres.radius)
  const trous = analyserTrous(retenues, marque, reseauEntier.filter(s => s.brandSlug === marque)), territoires = presence(retenues, marque), enseigne = (slug: string) => NETWORK_BRANDS[slug as keyof typeof NETWORK_BRANDS] ?? slug
  const delegations = (situation: SituationDelegation, titre: string): ReportSection => {
    const { titre: title, lignes } = borner(titre, trous.lignes.filter(l => l.situation === situation))
    return { title, columns: ['Gouvernorat', 'Délégation', nom, 'Concurrents', 'Enseignes présentes', `${nom} la plus proche`], rows: lignes.map(l => [l.gouvernorat, l.delegation, l.reference, l.concurrents, l.parEnseigne.map(e => `${e.nom} ${e.nombre}`).join(', '), l.plusProche ? `${l.plusProche.nom}, à ${km(l.plusProche.distanceKm).toLocaleString('fr-FR')} km` : 'Non calculable']) }
  }
  const axes = borner(`Rang de ${nom} par axe routier`, analyserAxes(retenues.filter(s => !lieuNonFiable(s)), marque).filter(l => l.total > 0))
  const serrees = analyserSerrees(selectCompetitionStations(reseauEntier, filtres, marque, []), SEUIL_DEPART_M, new Set(retenues.map(s => s.id))), groupes = borner(`Stations serrées, voisine à moins de ${SEUIL_DEPART_M} m`, serrees.groupes)
  const proches = borner(`Stations ${nom} les plus entourées`, analyse.proximity.filter(p => p.nearest).sort((a, b) => b.count! - a.count! || a.distanceKm! - b.distanceKm!))
  return {
    territoires,
    repartition: { title: 'Stations par enseigne', rows: analyse.brands.filter(b => b.count > 0).map(b => ({ label: b.name, count: b.count, couleur: couleurEnseigne(b.slug) })) },
    sections: [
      { title: 'Ce qu’il faut retenir', columns: ['Constat', 'Lecture'], rows: genererConstats(analyse, trous, marque, nom, filtres.rivals, filtres.radius, serrees).map(c => [c.titre, c.texte]) },
      { title: 'Présence des enseignes', columns: ['Enseigne', 'Stations', 'Part (%)'], rows: analyse.brands.filter(b => b.count > 0).map(b => [b.name, b.count, Math.round((b.share ?? 0) * 10) / 10]) },
      tableauPresence(territoires, nom),
      ...(trous.ancreARelever ? [{ title: 'Trous du réseau', columns: ['Lecture'], rows: [[`Les positions de ${nom} sont à relever : ses trous du réseau ne peuvent pas encore être lus.`]] }] : [
        { title: 'Trous du réseau', columns: ['Situation', 'Délégations', 'Règle'], rows: (Object.keys(SITUATIONS_TROUS) as SituationDelegation[]).map(k => [SITUATIONS_TROUS[k].libelle, trous.totaux[k], SITUATIONS_TROUS[k].aide]) },
        delegations('ABSENTE', `Délégations sans ${nom}`), delegations('DOMINEE', 'Délégations dominées par la concurrence')]),
      { title: axes.titre, columns: ['Axe', 'Situation', 'Rang', 'Stations sur l’axe', nom, 'Premier concurrent', 'Écart'], rows: axes.lignes.map(l => [l.code, SITUATIONS_AXE[l.situation].libelle, l.rang ? `${l.rang} sur ${l.enseignes}` : '—', l.total, l.reference, l.premier ? `${enseigne(l.premier.slug)} ${l.premier.n}` : '—', l.ecart]) },
      { title: proches.titre, columns: ['Station', 'Gouvernorat', 'Concurrent le plus proche', 'Distance (km)', `Concurrents à moins de ${filtres.radius} km`], rows: proches.lignes.map(p => [p.station.name, nomGouvStation(p.station), `${p.nearest!.brandName} · ${p.nearest!.name}`, Math.round(p.distanceKm! * 100) / 100, p.count!]) },
      { title: groupes.titre, columns: ['Lieu', 'Stations', 'Enseignes', 'D’un bout à l’autre (m)', 'Route commune'], rows: groupes.lignes.map(g => [direLieu(g), g.stations.length, direEnseignes(g), Math.round(g.etendueKm * 100) * 10, g.axe ?? '—']) },
      { title: 'Part des stations serrées par enseigne', columns: ['Enseigne', 'Stations serrées', 'Stations à position sûre', 'Part (%)'], rows: serrees.parEnseigne.map(e => [e.nom, e.serrees, e.total, pct(e.serrees, e.total)]) },
    ],
    notes: ['Les stations fermées ou en projet ne comptent pas ; un état inconnu est compté comme présent.', 'Distances à vol d’oiseau. Une position à relever n’entre dans aucune distance.', 'Stations serrées : des distances, pas des infractions. Ni les dates d’ouverture ni le règlement de chaque commune ne sont connus.', ...noteStaroil(trous.horsCalcul)],
  }
}
