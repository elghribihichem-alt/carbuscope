/**
 * Import d'une liste d'intervenants dans le vivier (repris de STRATEXA, lecture par SheetJS).
 * Excel (.xlsx) ou CSV ; colonnes reconnues par leur titre (accents et casse ignorés). Sans état : l'aperçu et
 * l'enregistrement relisent le même fichier, le serveur revalide tout à chaque fois. Les personnes importées entrent
 * « À l'essai » ; leur accord est recueilli à leur première connexion.
 */
import * as XLSX from 'xlsx'
import { cle, cleTelephone, normaliserTelephone } from './vivier'
import type { reconnaisseurLieux } from '@/lib/territoire/referentiel'

/** Reconnaissance des lieux (référentiel territorial, noms de l'enseigne compris), chargée une fois par import. */
export type Reconnaisseur = Awaited<ReturnType<typeof reconnaisseurLieux>>

export const IMPORT_MAX_OCTETS = 2 * 1024 * 1024
export const IMPORT_MAX_LIGNES = 2000
export class ImportErreur extends Error {}

export type StatutLigne = 'OK' | 'ERREUR' | 'DOUBLON_FICHIER' | 'DEJA_VIVIER'
// Codes du référentiel (enregistrement) et noms de l'enseigne (aperçu).
export type LigneImport = { n: number; nom: string; telephone: string; governorateCode: string | null; delegationCode: string | null; zonesCodes: string[]; gouvernorat: string | null; delegation: string | null; notes: string | null; statut: StatutLigne; erreurs: string[]; avertissements: string[] }

type Champ = 'nom' | 'telephone' | 'gouvernorat' | 'delegation' | 'zones' | 'notes'
const OBLIGATOIRES: Champ[] = ['nom', 'telephone', 'gouvernorat']
const TITRE: Record<Champ, string> = { nom: 'Nom', telephone: 'Téléphone', gouvernorat: 'Gouvernorat', delegation: 'Délégation', zones: 'Zones', notes: 'Notes' }
const SYNONYMES: Record<Champ, string[]> = {
  nom: ['nom', 'nomcomplet', 'nometprenom', 'prenometnom', 'prenomnom', 'nomprenom', 'controleur', 'enqueteur', 'intervenant', 'name'],
  telephone: ['telephone', 'tel', 'gsm', 'mobile', 'portable', 'numero', 'numerodetelephone', 'phone'],
  gouvernorat: ['gouvernorat', 'gouv', 'governorat', 'gouvernoratderesidence', 'residence'],
  delegation: ['delegation', 'deleg', 'mutamadiya'],
  zones: ['zones', 'zonesdedeplacement', 'deplacement', 'accepteaussi', 'zonesacceptees'],
  notes: ['notes', 'note', 'remarque', 'remarques', 'commentaire', 'commentaires'],
}

export function lireFichier(buf: Buffer, nomFichier: string): string[][] {
  if (buf.length === 0) throw new ImportErreur('Le fichier est vide.')
  if (buf.length > IMPORT_MAX_OCTETS) throw new ImportErreur('Fichier trop lourd : 2 Mo au maximum.')
  const ext = nomFichier.toLowerCase().split('.').pop()
  const zip = buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04
  if (ext === 'xls') throw new ImportErreur('Format .xls ancien : enregistrez le fichier en .xlsx ou en CSV.')
  if (ext === 'xlsx' && !zip) throw new ImportErreur('Ce fichier n’est pas un classeur Excel .xlsx valide.')
  if ((ext === 'csv' || ext === 'txt') && (zip || buf.subarray(0, 8192).includes(0))) throw new ImportErreur('Ce fichier n’est pas un CSV texte.')
  if (!['xlsx', 'csv', 'txt'].includes(ext ?? '')) throw new ImportErreur('Formats acceptés : Excel (.xlsx) ou CSV.')
  let wb: XLSX.WorkBook
  try {
    if (ext === 'xlsx') wb = XLSX.read(buf, { type: 'buffer', cellDates: true })
    else {
      let t: string
      try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf) } catch { t = new TextDecoder('windows-1252').decode(buf) }
      wb = XLSX.read(t.replace(/^﻿/, ''), { type: 'string', raw: true })
    }
  } catch { throw new ImportErreur('Fichier illisible. Enregistrez-le de nouveau en .xlsx ou en CSV.') }
  const ws = wb.Sheets[wb.SheetNames.find(n => /intervenant|controleur|contrôleur|vivier|donn/i.test(n)) ?? wb.SheetNames[0]]
  if (!ws) throw new ImportErreur('Le classeur ne contient aucune feuille.')
  const lignes = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '', raw: false, blankrows: false })
  if (lignes.length > IMPORT_MAX_LIGNES + 1) throw new ImportErreur(`Trop de lignes : ${IMPORT_MAX_LIGNES} au maximum par import.`)
  return lignes.map(r => (r as unknown[]).slice(0, 30).map(c => String(c ?? '').trim()))
}

export function analyser(brut: string[][], lieux: Reconnaisseur, existants: { telephone: string; nom: string }[]): { lignes: LigneImport[]; colonnesIgnorees: string[] } {
  const titres = brut[0] ?? []
  const pos = new Map<Champ, number>(), ignorees: string[] = []
  titres.forEach((t, i) => {
    const k = cle(t); if (!k) return
    const champ = (Object.keys(SYNONYMES) as Champ[]).find(c => SYNONYMES[c].includes(k))
    if (champ && !pos.has(champ)) pos.set(champ, i); else ignorees.push(t)
  })
  const manquantes = OBLIGATOIRES.filter(c => !pos.has(c))
  if (manquantes.length) throw new ImportErreur(`Colonne${manquantes.length > 1 ? 's' : ''} introuvable${manquantes.length > 1 ? 's' : ''} : ${manquantes.map(c => TITRE[c]).join(', ')}. La première ligne doit contenir les titres (téléchargez le modèle).`)

  const dejaParCle = new Map<string, string>()
  for (const e of existants) { const k = cleTelephone(e.telephone); if (k) dejaParCle.set(k, e.nom) }
  const vus = new Map<string, number>()
  const val = (row: string[], c: Champ) => { const i = pos.get(c); return i === undefined ? '' : (row[i] ?? '').trim() }

  const lignes: LigneImport[] = []
  for (let r = 1; r < brut.length; r++) {
    const row = brut[r]
    if (!row || row.every(c => !c?.trim())) continue
    const erreurs: string[] = [], avert: string[] = []
    const nom = val(row, 'nom').replace(/\s+/g, ' ')
    if (nom.length < 2) erreurs.push('Nom manquant ou trop court'); else if (nom.length > 80) erreurs.push('Nom trop long (80 caractères au maximum)')
    const telBrut = val(row, 'telephone'), tel = normaliserTelephone(telBrut)
    if (!telBrut) erreurs.push('Téléphone manquant'); else if (!tel) erreurs.push(`Téléphone « ${telBrut.slice(0, 30)} » : 8 chiffres tunisiens attendus`)
    // Lieux : variantes connues et noms de l'enseigne (« La Soukra » = « Soukra », « Kef » = « Le Kef ») ; ambigu = refusé.
    const govBrut = val(row, 'gouvernorat'), g = govBrut ? lieux.reconnaitre(govBrut, { niveau: 'GOUVERNORAT' }) : null
    const governorateCode = g?.code ?? null
    if (!govBrut) erreurs.push('Gouvernorat manquant'); else if (!governorateCode) erreurs.push(`Gouvernorat inconnu : « ${govBrut.slice(0, 40)} »`)
    let delegationCode: string | null = null
    const delBrut = val(row, 'delegation')
    if (delBrut && governorateCode) {
      const d = lieux.reconnaitre(delBrut, { niveau: 'DELEGATION', parentCode: governorateCode })
      delegationCode = d.code
      if (d.code === null) avert.push(d.raison === 'AMBIGU' ? `Délégation « ${delBrut.slice(0, 40)} » ambiguë (${d.candidats.map(lieux.nom).join(', ')}) : ignorée` : `Délégation « ${delBrut.slice(0, 40)} » introuvable dans ${lieux.nom(governorateCode)} : ignorée`)
    }
    const zonesCodes: string[] = governorateCode ? [governorateCode] : []
    for (const z of val(row, 'zones').split(/[;,/|]+/).map(s => s.trim()).filter(Boolean)) {
      const zc = lieux.reconnaitre(z, { niveau: 'GOUVERNORAT' }).code
      if (!zc) avert.push(`Zone « ${z.slice(0, 40)} » inconnue : ignorée`); else if (!zonesCodes.includes(zc)) zonesCodes.push(zc)
    }
    zonesCodes.length = Math.min(zonesCodes.length, 24)
    let notes: string | null = val(row, 'notes') || null
    if (notes && notes.length > 500) { notes = notes.slice(0, 500); avert.push('Notes coupées à 500 caractères') }
    let statut: StatutLigne = erreurs.length ? 'ERREUR' : 'OK'
    if (tel) {
      const k = cleTelephone(tel)!, deja = dejaParCle.get(k), premier = vus.get(k)
      if (deja) { statut = 'DEJA_VIVIER'; erreurs.push(`Déjà dans votre vivier : ${deja}`) }
      else if (premier !== undefined) { statut = 'DOUBLON_FICHIER'; erreurs.push(`Même téléphone qu’à la ligne ${premier}`) }
      else if (statut === 'OK') vus.set(k, r + 1)
    }
    lignes.push({ n: r + 1, nom, telephone: tel ?? telBrut, governorateCode, delegationCode, zonesCodes, gouvernorat: lieux.nom(governorateCode), delegation: lieux.nom(delegationCode), notes, statut, erreurs, avertissements: avert })
  }
  if (!lignes.length) throw new ImportErreur('Aucune ligne à importer sous les titres.')
  return { lignes, colonnesIgnorees: ignorees }
}

export function resume(lignes: LigneImport[]) {
  const c = { total: lignes.length, ok: 0, erreurs: 0, doublons: 0, deja: 0, avertissements: 0 }
  for (const l of lignes) {
    if (l.statut === 'OK') c.ok++; else if (l.statut === 'ERREUR') c.erreurs++; else if (l.statut === 'DOUBLON_FICHIER') c.doublons++; else c.deja++
    if (l.avertissements.length) c.avertissements++
  }
  return c
}

/** Modèle à télécharger : « Intervenants », « Mode d'emploi », « Lieux » (noms de l'enseigne : gouvernorats et délégations). */
export function modeleXlsx(lieux: { gouvernorat: string; delegations: string[] }[]): Buffer {
  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet([['Nom', 'Téléphone', 'Gouvernorat', 'Délégation', 'Zones', 'Notes']])
  ws['!cols'] = [{ wch: 24 }, { wch: 16 }, { wch: 16 }, { wch: 18 }, { wch: 28 }, { wch: 30 }]
  XLSX.utils.book_append_sheet(wb, ws, 'Intervenants')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Colonne', 'Obligatoire', 'Exemple', 'Précision'],
    ['Nom', 'oui', 'Sami K.', 'Prénom et initiale, ou nom complet'],
    ['Téléphone', 'oui', '98 123 456', '8 chiffres tunisiens ; +216 accepté. Un téléphone déjà dans votre vivier est refusé.'],
    ['Gouvernorat', 'oui', 'Tunis', 'Gouvernorat de résidence : voir la feuille « Lieux ». Les écritures courantes sont reconnues (Kef, Le Kef…)'],
    ['Délégation', 'non', 'La Marsa', 'Ignorée si elle n’appartient pas au gouvernorat : voir la feuille « Lieux »'],
    ['Zones', 'non', 'Ariana, Manouba', 'Autres gouvernorats où la personne accepte d’aller, séparés par des virgules'],
    ['Notes', 'non', '', 'Notes internes, jamais montrées à l’intervenant'],
  ]), 'Mode d’emploi')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Gouvernorat', 'Délégation'], ...lieux.flatMap(l => l.delegations.map(d => [l.gouvernorat, d]))]), 'Lieux')
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer
}
