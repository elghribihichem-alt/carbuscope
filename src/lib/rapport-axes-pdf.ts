/**
 * Rapports « Concurrence par axe routier » — quatre questions, un rapport :
 *   1. Sur quoi ?     les axes choisis (filtres de l'onglet ou sélection) ;
 *   2. Pour qui ?     une enseigne, ou une lecture neutre (bureau d'études) ;
 *   3. Face à qui ?   le premier concurrent de chaque axe (rang) · tout le groupe (pression totale, lue en part)
 *                     · une enseigne · une sélection de 2 ou 3 enseignes (une à une, puis leur total) ;
 *   4. Quel détail ?  synthèse · détaillé (une fiche cartographiée par axe).
 * Les chiffres sont des nombres de stations, jamais des ventes. Les limites des données sont écrites dans le
 * rapport lui-même (positions approximatives, carrefours en attente, tracé OSM).
 */
import type { StationDTO } from './types'
import { analyserAxes, FAMILLES_AXE, lireRang, type LigneAxe } from './concurrence-axes'
import { SITUATIONS_AXE as SITUATIONS } from './concurrence-axes'
import { bulletList, checkPage, createReportPdf, finish, kpiGrid, paragraph, pdfStamp, sectionTitle, table, type ReportPdf } from './report-pdf'
import { dessinerCarteAxe, type Ligne } from './carte-axe-pdf'
import { chargerFormes, rgb } from './trous-reseau-pdf'
import { positionPrecise } from './proximite-stations'
import { nomDelegStation, nomGouvStation } from './territoire/station'
import { casseNomStation } from './libelles-station'

export type LectureRapportAxes = 'enseigne' | 'neutre'
export type NiveauRapportAxes = 'synthese' | 'detaille'
/** Face à qui ? premier concurrent de chaque axe (rang) · groupe (pression totale, en part) · une enseigne · une sélection. */
export type AdversaireRapportAxes = { mode: 'premier' | 'groupe' | 'enseigne' | 'selection'; enseignes: string[] }
export type OptionsRapportAxes = {
  stations: StationDTO[]            // stations filtrées de l'onglet
  codes: string[]                   // axes retenus
  ancre: string; nomEnseigne: (slug: string) => string; enseignes: string[]
  lecture: LectureRapportAxes; niveau: NiveauRapportAxes
  adversaire: AdversaireRapportAxes
  perimetre: string                 // libellé lisible du périmètre (filtres)
  auteur?: string
  horsAxe: { approximatives: number; sansAxe: number }
}
export const MAX_FICHES_DETAILLEES = 25

const n = (v: number) => v.toLocaleString('fr-FR')
const ecartTxt = (v: number) => (v > 0 ? `+${n(v)}` : v < 0 ? `-${n(-v)}` : '0')   // « - » : le signe moins typographique n'existe pas dans les polices PDF standard
const nouvellePage = (pdf: ReportPdf) => checkPage(pdf, 10_000)
const pct = (a: number, b: number) => b ? `${(Math.round(a * 1000 / b) / 10).toLocaleString('fr-FR')} %` : '-'

function couleurs(stations: StationDTO[]) { const m = new Map<string, string>(); for (const s of stations) if (s.brandSlug && !m.has(s.brandSlug)) m.set(s.brandSlug, s.brandColor); return m }

/** Graphique en miroir dessiné : enseigne (gauche) face aux concurrents empilés par enseigne (droite), une ligne par gouvernorat. */
function miroir(pdf: ReportPdf, l: LigneAxe, ancre: string, rivaux: string[], col: Map<string, string>, nom: (s: string) => string, libelleDroite = 'Concurrents', restreint = false) {
  const { doc } = pdf, x = pdf.margin, w = pdf.contentWidth, ligneH = 6.2, labelW = 30
  const t = l.troncons; if (!t.length) return
  checkPage(pdf, 14 + t.length * ligneH)
  const y0 = pdf.cursor.y, centre = x + labelW + (w - labelW) * 0.38, demi = Math.min(centre - x - labelW - 8, x + w - centre - 12)
  // Sélection : le total à droite est celui des seules enseignes comparées (sinon une barre vide porterait un chiffre).
  const droite = (r: (typeof t)[number]) => restreint ? rivaux.reduce((a, s) => a + (r.parEnseigne[s] ?? 0), 0) : r.concurrents
  const max = Math.max(1, ...t.map(r => Math.max(r.reference, droite(r))))
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(84, 93, 104)
  doc.text(nom(ancre), centre - 2, y0 + 3, { align: 'right' }); doc.text(libelleDroite, centre + 2, y0 + 3)
  t.forEach((r, i) => {
    const y = y0 + 6 + i * ligneH
    if (i % 2 === 0) { doc.setFillColor(250, 248, 244); doc.rect(x, y - 1, w, ligneH, 'F') }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(52, 60, 70); doc.text(r.gouvernorat, x + 1, y + 3)
    const lr = (r.reference / max) * demi
    if (lr) { doc.setFillColor(...rgb(col.get(ancre) ?? '#0f7d8c')); doc.rect(centre - lr, y + 0.5, lr, 3.4, 'F'); doc.setFontSize(7); doc.text(n(r.reference), centre - lr - 1.5, y + 3, { align: 'right' }) }
    let cx = centre
    for (const rv of rivaux) { const v = r.parEnseigne[rv] ?? 0; if (!v) continue; const lw = (v / max) * demi; doc.setFillColor(...rgb(col.get(rv) ?? '#8d96a1')); doc.rect(cx, y + 0.5, lw, 3.4, 'F'); cx += lw }
    if (droite(r)) { doc.setFontSize(7); doc.setTextColor(52, 60, 70); doc.text(n(droite(r)), cx + 1.5, y + 3) }
  })
  doc.setDrawColor(20, 24, 31); doc.setLineWidth(0.4); doc.line(centre, y0 + 5, centre, y0 + 6 + t.length * ligneH - 1)
  // légende
  let lx = x + labelW, ly = y0 + 8 + t.length * ligneH
  doc.setFontSize(7)
  for (const s of [ancre, ...rivaux].filter(s => s === ancre || t.some(r => r.parEnseigne[s]))) { doc.setFillColor(...rgb(col.get(s) ?? '#8d96a1')); doc.rect(lx, ly - 2.3, 2.6, 2.6, 'F'); doc.setTextColor(84, 93, 104); doc.text(nom(s), lx + 3.6, ly); lx += doc.getTextWidth(nom(s)) + 9 }
  pdf.cursor.y = ly + 5
}

export async function telechargerRapportAxes(o: OptionsRapportAxes) {
  const toutes = analyserAxes(o.stations, o.ancre)
  const lignes = o.codes.map(c => toutes.find(l => l.code === c)).filter((l): l is LigneAxe => !!l)
  if (!lignes.length) throw new Error('Aucun axe à mettre dans le rapport.')
  const neutre = o.lecture === 'neutre', col = couleurs(o.stations)
  const enseignesVues = [...new Set(lignes.flatMap(l => Object.keys(l.parEnseigne)))].filter(s => o.enseignes.includes(s) || s === o.ancre)
  const rivaux = enseignesVues.filter(s => s !== o.ancre)
  const NIVEAUX = { synthese: 'Synthèse', detaille: 'Détaillé · une fiche par axe' }
  const mode = neutre ? 'premier' : o.adversaire.mode
  const cibles = mode === 'enseigne' || mode === 'selection' ? o.adversaire.enseignes.filter(e => e !== o.ancre) : []
  const noms = (l: string[]) => l.map(o.nomEnseigne).join(' + ')
  const FACE = { premier: 'face au premier concurrent de chaque axe', groupe: 'face à l’ensemble des concurrents (pression totale)', enseigne: `face à ${noms(cibles)}`, selection: `face à la sélection ${noms(cibles)}` }
  const pdf = createReportPdf({
    title: 'Concurrence par axe routier',
    subtitle: `${lignes.length} axe${lignes.length > 1 ? 's' : ''} · ${NIVEAUX[o.niveau]}${neutre ? '' : ` · ${o.nomEnseigne(o.ancre)} ${FACE[mode]}`}`,
    metaLines: [
      neutre ? 'Lecture neutre : toutes les enseignes à égalité' : `Enseigne de référence : ${o.nomEnseigne(o.ancre)}`,
      `Périmètre : ${o.perimetre}`, ...(o.auteur ? [`Établi par : ${o.auteur}`] : []), `Le ${new Date().toLocaleDateString('fr-FR')}`,
    ],
    piedDePage: 'Tracés © contributeurs OpenStreetMap (ODbL) · Stations : référentiel BLACK BARIL · Nombres de stations, pas de ventes',
  })
  const total = lignes.reduce((t, l) => t + l.total, 0), ref = lignes.reduce((t, l) => t + l.reference, 0)

  // ---------------- Synthèse (toujours) ----------------
  sectionTitle(pdf, 'Synthèse')
  if (neutre) {
    const parEns = enseignesVues.map(s => ({ s, v: lignes.reduce((t, l) => t + (l.parEnseigne[s] ?? 0), 0) })).sort((a, b) => b.v - a.v)
    kpiGrid(pdf, [{ label: 'Axes étudiés', value: n(lignes.length) }, { label: 'Stations sur ces axes', value: n(total) },
      ...parEns.slice(0, 2).map(e => ({ label: `${o.nomEnseigne(e.s)}`, value: n(e.v), sub: total ? `${pct(e.v, total)} des stations` : '' }))])
  } else {
    const parSit = (k: keyof typeof SITUATIONS) => lignes.filter(l => l.situation === k).length
    const conc = lignes.reduce((t, l) => t + l.concurrents, 0)
    if (mode === 'groupe') kpiGrid(pdf, [{ label: 'Axes étudiés', value: n(lignes.length) }, { label: `Stations ${o.nomEnseigne(o.ancre)}`, value: n(ref), sub: `face à ${n(conc)} stations concurrentes` },
      { label: `Part de ${o.nomEnseigne(o.ancre)} sur ces axes`, value: pct(ref, total), sub: `${n(total)} stations au total` }, { label: 'Concurrentes par station de l’enseigne', value: ref ? (Math.round(conc * 10 / ref) / 10).toLocaleString('fr-FR') : '-', sub: 'pression concurrentielle moyenne' }])
    else kpiGrid(pdf, [{ label: 'Axes étudiés', value: n(lignes.length) }, { label: `Stations ${o.nomEnseigne(o.ancre)}`, value: n(ref), sub: total ? `${pct(ref, total)} des ${n(total)} stations` : '' },
      { label: 'Axes où elle est absente', value: n(parSit('ABSENTE')) }, { label: 'Axes où elle est en tête', value: n(parSit('EN_TETE') + parSit('SEULE')), sub: `distancée sur ${n(parSit('DOMINEE'))} axe(s)` }])
    const rangTxt = (r: number | null, e: number) => r ? `${r === 1 ? '1re' : `${r}e`} sur ${e}` : 'absente'
    const retards = [...lignes].filter(l => l.reference > 0 && l.ecart < 0).sort((a, b) => a.ecart - b.ecart).slice(0, 5), absences = [...lignes].filter(l => !l.reference).sort((a, b) => b.total - a.total).slice(0, 3), tete = [...lignes].filter(l => l.situation === 'EN_TETE').sort((a, b) => b.ecart - a.ecart || b.total - a.total).slice(0, 4)
    const constats = [
      ...retards.map(l => `${l.code} : ${o.nomEnseigne(o.ancre)} ${rangTxt(l.rang, l.enseignes)} avec ${n(l.reference)} station${l.reference > 1 ? 's' : ''}, à ${n(-l.ecart)} du premier concurrent (${o.nomEnseigne(l.premier?.slug ?? '')}, ${n(l.premier?.n ?? 0)}).${l.troncons.length > 1 ? ` Plus fort retard : ${[...l.troncons].sort((a, b) => a.ecart - b.ecart)[0].gouvernorat}.` : ''}`),
      ...absences.map(l => `${l.code} : ${o.nomEnseigne(o.ancre)} absente, ${n(l.total)} stations concurrentes (première : ${o.nomEnseigne(l.premier?.slug ?? '')}, ${n(l.premier?.n ?? 0)}).`),
      ...tete.map(l => `${l.code} : ${o.nomEnseigne(o.ancre)} en tête avec ${n(l.reference)} station${l.reference > 1 ? 's' : ''}, ${l.premier ? `devant ${o.nomEnseigne(l.premier.slug)} (${n(l.premier.n)})` : 'seule enseigne'}.`),
    ]
    const partTxt = (l: LigneAxe) => `${n(l.reference)} station${l.reference > 1 ? 's' : ''} sur ${n(l.total)} (${pct(l.reference, l.total)})`
    const constatsGroupe = [...lignes].filter(l => l.total >= 5).sort((a, b) => a.reference / a.total - b.reference / b.total).slice(0, 6)
      .map(l => `${l.code} : ${o.nomEnseigne(o.ancre)} ${partTxt(l)}, face à ${n(l.concurrents)} stations concurrentes.`)
    const sel = (l: LigneAxe) => cibles.reduce((t, c) => t + (l.parEnseigne[c] ?? 0), 0)
    const constatsCibles = [...lignes].filter(l => sel(l) > (l.parEnseigne[o.ancre] ?? 0)).sort((a, b) => ((a.parEnseigne[o.ancre] ?? 0) - sel(a)) - ((b.parEnseigne[o.ancre] ?? 0) - sel(b))).slice(0, 6)
      .map(l => `${l.code} : ${o.nomEnseigne(o.ancre)} ${n(l.parEnseigne[o.ancre] ?? 0)} face à ${noms(cibles)} ${n(sel(l))}${cibles.length > 1 ? ` (${cibles.map(c => `${o.nomEnseigne(c)} ${n(l.parEnseigne[c] ?? 0)}`).join(', ')})` : ''}, écart ${ecartTxt((l.parEnseigne[o.ancre] ?? 0) - sel(l))}.`)
    const devant = cibles.length ? lignes.filter(l => (l.parEnseigne[o.ancre] ?? 0) > sel(l)).length : 0
    const choisis = mode === 'groupe' ? constatsGroupe : cibles.length ? [...constatsCibles, ...(devant ? [`${o.nomEnseigne(o.ancre)} devance ${noms(cibles)} sur ${n(devant)} axe(s) sur ${n(lignes.length)}.`] : [])] : constats
    if (choisis.length) { paragraph(pdf, 'Ce qu’il faut retenir', { bold: true }); bulletList(pdf, choisis) }
  }
  if (!neutre && cibles.length) {
    // Une enseigne ou une sélection : chacune une à une, avec son rang parmi toutes les enseignes de l'axe
    // (la vraie menace d'un axe n'est pas forcément l'enseigne comparée), puis le total de la sélection.
    const rg = (l: LigneAxe, slug: string) => { const v = lireRang(l.parEnseigne, slug); return v.rang ? `${v.rang}/${v.enseignes}` : '-' }
    const head = ['Axe', o.nomEnseigne(o.ancre), 'Rang', ...cibles.flatMap(c => [o.nomEnseigne(c), 'Rang']), ...(cibles.length > 1 ? ['Total sélection'] : []), 'Écart', 'En tête de l’axe']
    table(pdf, { head, fontSize: 7,
      body: lignes.map(l => { const a = l.parEnseigne[o.ancre] ?? 0, t = cibles.reduce((x, c) => x + (l.parEnseigne[c] ?? 0), 0); const lead = Object.entries(l.parEnseigne).sort((x, y) => y[1] - x[1])[0]
        return [l.code, n(a), rg(l, o.ancre), ...cibles.flatMap(c => [n(l.parEnseigne[c] ?? 0), rg(l, c)]), ...(cibles.length > 1 ? [n(t)] : []), ecartTxt(a - t), lead ? `${o.nomEnseigne(lead[0])} (${n(lead[1])})` : '-'] }),
      colStyles: Object.fromEntries(Array.from({ length: head.length - 2 }, (_, k) => [k + 1, { halign: 'center' as const }])) })
  } else if (!neutre && mode === 'groupe') {
    // Pression totale : la somme des concurrents est nommée comme telle et lue en PART de l'axe, pas en écart brut.
    table(pdf, { head: ['Axe', 'Classe', 'Stations', o.nomEnseigne(o.ancre), 'Concurrentes', `Part ${o.nomEnseigne(o.ancre)}`, 'Concurrentes par station de l’enseigne'], fontSize: 7.5,
      body: lignes.map(l => [l.code, FAMILLES_AXE[l.famille], n(l.total), n(l.reference), n(l.concurrents), pct(l.reference, l.total), l.reference ? (Math.round(l.concurrents * 10 / l.reference) / 10).toLocaleString('fr-FR') : '-']),
      colStyles: { 2: { halign: 'center' }, 3: { halign: 'center' }, 4: { halign: 'center' }, 5: { halign: 'center' }, 6: { halign: 'center' } } })
  } else {
    const head = neutre ? ['Axe', 'Classe', 'Stations', ...enseignesVues.map(o.nomEnseigne), 'En tête'] : ['Axe', 'Situation', 'Rang', 'Stations', ...[o.ancre, ...rivaux].map(o.nomEnseigne), 'Écart au 1er']
    table(pdf, { head, fontSize: 7.5,
      body: lignes.map(l => neutre
        ? [l.code, FAMILLES_AXE[l.famille], n(l.total), ...enseignesVues.map(s => l.parEnseigne[s] ? n(l.parEnseigne[s]) : '-'), o.nomEnseigne(Object.entries(l.parEnseigne).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '')]
        : [l.code, SITUATIONS[l.situation].libelle, l.rang ? `${l.rang}/${l.enseignes}` : '-', n(l.total), ...[o.ancre, ...rivaux].map(s => l.parEnseigne[s] ? n(l.parEnseigne[s]) : '-'), ecartTxt(l.ecart)]),
      colStyles: Object.fromEntries(Array.from({ length: head.length - 2 }, (_, i) => [i + 2, { halign: 'center' as const }])) })
  }

  // ---------------- Fiches détaillées ----------------
  if (o.niveau === 'detaille') {
    const formes = await chargerFormes()
    const fiches = lignes.slice(0, MAX_FICHES_DETAILLEES)
    const traces = await Promise.all(fiches.map(l => fetch(`/api/roads?code=${encodeURIComponent(l.code)}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then((j: { roads?: { lignes: Ligne[] }[] } | null) => j?.roads?.flatMap(r => r.lignes) ?? []).catch(() => [] as Ligne[])))
    for (const [i, l] of fiches.entries()) {
      nouvellePage(pdf)
      const rivauxFiche = cibles.length ? cibles : rivaux
      sectionTitle(pdf, `${l.code} · ${FAMILLES_AXE[l.famille]}`)
      paragraph(pdf, neutre
        ? `${n(l.total)} stations sur l’axe, ${n(l.proximite)} à proximité. ${Object.entries(l.parEnseigne).sort((a, b) => b[1] - a[1]).map(([s, v]) => `${o.nomEnseigne(s)} ${n(v)}`).join(' · ')}.`
        : `${n(l.total)} stations sur l’axe. ${o.nomEnseigne(o.ancre)} : ${n(l.reference)} station(s), ${l.rang ? `${l.rang === 1 ? '1re' : `${l.rang}e`} enseigne sur ${l.enseignes}` : 'absente'}${l.premier ? ` ; premier concurrent : ${o.nomEnseigne(l.premier.slug)} (${n(l.premier.n)}), écart ${ecartTxt(l.ecart)}` : ''}. Situation : ${SITUATIONS[l.situation].libelle.toLowerCase()}. ${n(l.concurrents)} concurrentes au total ; ${n(l.proximite)} station(s) à proximité, non comptées.`)
      const pts = l.stations.filter(x => x.relation !== 'NEARBY' && (!cibles.length || x.station.brandSlug === o.ancre || cibles.includes(x.station.brandSlug ?? ''))).map(x => x.station).filter(positionPrecise)
      const h = l.troncons.length > 1 ? 92 : 120
      checkPage(pdf, h + 4)
      await dessinerCarteAxe(pdf, { x: pdf.margin, y: pdf.cursor.y, w: pdf.contentWidth, h }, traces[i], pts, neutre ? '' : o.ancre, formes)
      pdf.cursor.y += h + 5
      if (l.troncons.length > 1) {
        paragraph(pdf, `${l.code} gouvernorat par gouvernorat, du nord au sud`, { bold: true })
        miroir(pdf, l, o.ancre, rivauxFiche, col, o.nomEnseigne, cibles.length ? noms(cibles) : 'Concurrents', cibles.length > 0)
      }
      table(pdf, { head: ['Station', 'Enseigne', 'Gouvernorat', 'Délégation', 'Relation'], fontSize: 7,
        body: l.stations.filter(x => !cibles.length || x.station.brandSlug === o.ancre || cibles.includes(x.station.brandSlug ?? ''))
          .map(({ station: s, relation }) => [casseNomStation(s.name), s.brandName, nomGouvStation(s), nomDelegStation(s) || '-', relation === 'NEARBY' ? 'À proximité' : relation === 'ACCESS' ? 'Accès' : 'Sur l’axe']) })
    }
    if (lignes.length > fiches.length) paragraph(pdf, `${n(lignes.length - fiches.length)} axe(s) supplémentaire(s) figurent dans le tableau de synthèse sans fiche détaillée (limite de ${MAX_FICHES_DETAILLEES} fiches par rapport).`, { muted: true })
  }

  // ---------------- Méthode et limites ----------------
  if (o.niveau === 'synthese') checkPage(pdf, 70); else nouvellePage(pdf)
  sectionTitle(pdf, 'Méthode et limites des données')
  bulletList(pdf, [
    'Une station est « sur l’axe » à 60 m ou moins du tracé (ou à 200 m si son adresse cite l’axe). Les stations à 300 m ou moins sont « à proximité » et ne sont pas comptées dans les effectifs.',
    'Tracés : OpenStreetMap (ODbL), en attendant un référentiel routier officiel nettoyé. Les codes anciens (GP, P, MC, C) sont ramenés aux codes actuels (RN, RR).',
    `${n(o.horsAxe.approximatives)} station(s) du périmètre ont une position approximative (point livré par défaut ou sous un autre nom). Celles de Staroil sont hors calcul jusqu’à leur relevé. Les autres ne sont jamais rattachées par la géométrie ni dessinées sur les cartes ; certaines restent comptées sur un axe que cite leur adresse (« GP1 »…). Tant qu’elles ne sont pas relevées sur le terrain, des enseignes peuvent être sous-comptées ou mal placées sur certains tronçons.`,
    `${n(o.horsAxe.sansAxe)} station(s) du périmètre ne sont sur aucun axe numéroté (avenues urbaines, carrefours en attente de contrôle).`,
    'Le sens de circulation (stations face à face sur une route à deux chaussées) n’est pas encore pris en compte.',
    'Les chiffres sont des nombres de stations : ils ne disent rien des volumes vendus.',
  ])
  return finish(pdf, `black-baril-axes-${o.niveau}-${pdfStamp()}.pdf`)
}
