'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { Columns3, Crosshair, Download, FilePlus2, FileSpreadsheet, FileText, Loader2, MapPin, Upload, X } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { telechargerFichesPoints, MAX_FICHES_LOT_PDF } from '@/lib/fiche-point-pdf'
import type { SiteInput } from '@/lib/hubs-workspace'
import { DossierDepuisPoint } from './dossier-depuis-point'
import { Button } from '@/components/ui/button'
import type { FichePoint, ObjectifPoint } from '@/lib/fiche-point-types'
import { Fiche, MILIEU_COURT, n, VERDICT } from './fiche-point'
import { exporterLot, lireLot, telechargerModeleLot, type Candidat } from '@/lib/lot-points'
import styles from './point.module.css'

const PointMap = dynamic(() => import('./point-map'), { ssr: false, loading: () => <p className="p-4 text-sm text-muted-foreground">Chargement de la carte…</p> })
type Memoire = { point: { lat: number; lng: number } | null; saisie: string; fiche: FichePoint | null; candidats: Candidat[]; rejets: string[]; fichierNom: string; choisi: number | null; compares: number[]; comparer: boolean }
/** Le travail en cours survit au changement d'onglet (pas au rechargement de la page), une mémoire par lecture. */
const memoires: Partial<Record<ObjectifPoint, Memoire>> = {}

/** Mode « Évaluer un point » : un point (clic, coordonnées) ou un lot importé de la veille terrain, mesurés depuis chaque point. */
export function EvaluerPoint({ objectif, api = objectif === 'hub' ? '/api/hubs/fiche-point' : '/api/radar/fiche-point', onCreerDossier, onCreerDemande }: {
  objectif: ObjectifPoint; api?: string; onCreerDossier?: (values: SiteInput) => Promise<void>
  /** Lecture station : ouvre une demande de terrain à cet endroit. */
  onCreerDemande?: (point: { lat: number; lng: number }, nom?: string) => void
}) {
  const session = useAppStore(s => s.session)
  const [pdfEnCours, setPdfEnCours] = useState(false)
  async function pdf(points: { titre: string; fiche: FichePoint; releve?: string; alertes?: string[] }[], fichier?: string) {
    setPdfEnCours(true)
    try { await telechargerFichesPoints({ objectif, points, auteur: session?.name ?? undefined, enseigne: session?.brandName ?? undefined, fichier }) }
    catch { toast.error('Le PDF n’a pas pu être produit.') } finally { setPdfEnCours(false) }
  }
  const m0 = memoires[objectif]
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(m0?.point ?? null)
  const [saisie, setSaisie] = useState(m0?.saisie ?? ''), [fiche, setFiche] = useState<FichePoint | null>(m0?.fiche ?? null)
  const [enCours, setEnCours] = useState(false), [erreur, setErreur] = useState('')
  const [candidats, setCandidats] = useState<Candidat[]>(m0?.candidats ?? []), [rejets, setRejets] = useState<string[]>(m0?.rejets ?? []), [fichierNom, setFichierNom] = useState(m0?.fichierNom ?? '')
  const [choisi, setChoisi] = useState<number | null>(m0?.choisi ?? null), [compares, setCompares] = useState<number[]>(m0?.compares ?? []), [comparer, setComparer] = useState(m0?.comparer ?? false)
  useEffect(() => { memoires[objectif] = { point, saisie, fiche, candidats, rejets, fichierNom, choisi, compares, comparer } }, [objectif, point, saisie, fiche, candidats, rejets, fichierNom, choisi, compares, comparer])
  const [lotEnCours, setLotEnCours] = useState(false)
  const entree = useRef<HTMLInputElement>(null), tableau = useRef<HTMLDivElement>(null)

  const evaluer = useCallback(async (lat: number, lng: number) => {
    setPoint({ lat, lng }); setSaisie(`${lat}, ${lng}`); setChoisi(null); setEnCours(true); setErreur('')
    try {
      const r = await fetch(`${api}?lat=${lat}&lng=${lng}&objectif=${objectif}`, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error ?? 'Évaluation impossible.')
      setFiche(j as FichePoint)
    } catch (e) { setFiche(null); setErreur(e instanceof Error ? e.message : 'Évaluation impossible.') } finally { setEnCours(false) }
  }, [objectif, api])
  function depuisSaisie() {
    const m = saisie.replace(/\s/g, '').match(/^(-?\d+(?:[.,]\d+)?)[,;/](-?\d+(?:[.,]\d+)?)$/)
    if (!m) { setErreur('Coordonnées attendues : latitude, longitude (ex. 35.6781, 10.0963).'); return }
    void evaluer(Number(m[1].replace(',', '.')), Number(m[2].replace(',', '.')))
  }
  async function importer(f: File | undefined) {
    if (!f) return
    setErreur(''); setFichierNom(f.name); setCompares([]); setComparer(false); setChoisi(null); setLotEnCours(true)
    try {
      const { candidats: lus, rejets: r } = await lireLot(f)
      setRejets(r); setCandidats(lus)
      if (!lus.length) return
      const rep = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ objectifs: [objectif], points: lus.map(c => ({ lat: c.lat, lng: c.lng })) }) })
      const j = await rep.json()
      if (!rep.ok) throw new Error(j.error ?? 'Évaluation du lot impossible.')
      const evalues = lus.map((c, i) => ({ ...c, [objectif]: j.resultats[i]?.[objectif] as FichePoint }))
      setCandidats(evalues); setPoint(null); setFiche(null)
      setTimeout(() => tableau.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50)
    } catch (e) { setErreur(e instanceof Error ? e.message : 'Lecture du fichier impossible.') } finally { setLotEnCours(false); if (entree.current) entree.current.value = '' }
  }
  function choisir(id: number) {
    const c = candidats.find(x => x.id === id); if (!c?.[objectif]) return
    setChoisi(id); setPoint({ lat: c.lat, lng: c.lng }); setSaisie(`${c.lat}, ${c.lng}`); setFiche(c[objectif] ?? null); setErreur('')
  }
  function basculer(id: number) { setCompares(v => v.includes(id) ? v.filter(x => x !== id) : v.length >= 3 ? v : [...v, id]) }
  function viderLot() { setCandidats([]); setRejets([]); setFichierNom(''); setCompares([]); setComparer(false); setChoisi(null) }

  // Un hub se classe par note ; les terrains gardent l'ordre du fichier.
  const note = objectif === 'hub'
  const classes = useMemo(() => note ? [...candidats].sort((a, b) => (b.hub?.evaluation?.score ?? -1) - (a.hub?.evaluation?.score ?? -1)) : candidats, [candidats, note])
  const enComparaison = candidats.filter(c => compares.includes(c.id) && c[objectif])
  const choisiCandidat = candidats.find(c => c.id === choisi)

  return <div className="space-y-4">
    <div className={styles.grille}>
      <aside className={styles.panneau} aria-label="Point à évaluer">
        <p className={styles.titre}><Crosshair aria-hidden />Un point</p>
        <p className={styles.aide}>Cliquez sur la carte, ou saisissez des coordonnées.</p>
        <label className={styles.champ}>Latitude, longitude<input value={saisie} onChange={e => setSaisie(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') depuisSaisie() }} placeholder="35.6781, 10.0963" /></label>
        <Button size="sm" onClick={depuisSaisie} disabled={enCours}><MapPin aria-hidden />Évaluer ce point</Button>
        <hr className={styles.separateur} />
        <p className={styles.titre}><FileSpreadsheet aria-hidden />Un lot de points</p>
        <p className={styles.aide}>Importez les emplacements relevés sur le terrain (Excel ou CSV, 100 points au plus) : chacun reçoit sa fiche{note ? ' et le lot est classé' : ', et vous les comparez'}.</p>
        <input ref={entree} type="file" accept=".xlsx,.xls,.csv" hidden onChange={e => void importer(e.target.files?.[0])} />
        <Button size="sm" variant="outline" onClick={() => entree.current?.click()} disabled={lotEnCours}>{lotEnCours ? <Loader2 className="animate-spin" aria-hidden /> : <Upload aria-hidden />}{lotEnCours ? 'Évaluation du lot…' : 'Importer un lot'}</Button>
        <button type="button" className={styles.lienTexte} onClick={() => void telechargerModeleLot()}>Télécharger le modèle vierge</button>
        <hr className={styles.separateur} />
        <p className={styles.aide}>Cercles de 1, 3 et 5 km. Les stations cerclées de noir sont celles de votre enseigne. Axes : autoroute en violet, route nationale en orange, régionale en gris-bleu (tracés OSM, survolez pour le code).</p>
        <p className={styles.aide}>{note ? 'Lecture « hub de services » : les stations de l’enseigne proches orientent leurs clients vers le hub.' : 'Une station à vous, proche du terrain, partagerait la même clientèle. La fiche donne les mesures, pas de note : c’est vous qui jugez.'}</p>
      </aside>
      <div className={styles.carte}><PointMap point={point} fiche={fiche} onPick={(lat, lng) => void evaluer(lat, lng)} candidats={candidats} choisi={choisi} onChoisir={choisir} /></div>
      <section className={styles.fiche} aria-live="polite" aria-label="Fiche du point">
        {!point && !enCours && !erreur && <p className={styles.vide}>{candidats.length ? 'Choisissez un point du lot, sur la carte ou dans le tableau, pour afficher sa fiche.' : 'Choisissez un point pour obtenir sa fiche : stations autour, route, population'}{candidats.length ? '' : note ? ', et un score fondé uniquement sur des données réelles.' : '.'}</p>}
        {enCours && <p className={styles.vide}><Loader2 className="animate-spin" aria-hidden />Mesures depuis le point…</p>}
        {erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}
        {fiche && !enCours && <Fiche fiche={fiche} titre={choisiCandidat ? `${choisiCandidat.id}. ${choisiCandidat.nom}` : undefined} />}
        {choisiCandidat && (choisiCandidat.source || choisiCandidat.date || choisiCandidat.remarque) && <p className={styles.note}>Relevé : {[choisiCandidat.source, choisiCandidat.date, choisiCandidat.remarque].filter(Boolean).join(' · ')}</p>}
        {fiche && !enCours && <div className={styles.ficheActions}>
          <Button size="sm" variant="outline" disabled={pdfEnCours} onClick={() => void pdf([{ titre: choisiCandidat ? `${choisiCandidat.id}. ${choisiCandidat.nom}` : fiche.territoire.delegation ?? 'Point évalué', fiche, releve: choisiCandidat ? [choisiCandidat.source, choisiCandidat.date].filter(Boolean).join(' · ') || undefined : undefined, alertes: choisiCandidat?.alertes }])}>{pdfEnCours ? <Loader2 className="animate-spin" aria-hidden /> : <FileText aria-hidden />}PDF de la fiche</Button>
          {onCreerDemande && <Button size="sm" onClick={() => onCreerDemande(fiche.point, choisiCandidat?.nom)}><FilePlus2 aria-hidden />Créer une demande de terrain</Button>}
          {onCreerDossier && note && <DossierDepuisPoint key={`${fiche.point.lat},${fiche.point.lng}`} fiche={fiche} nom={choisiCandidat?.nom} releve={choisiCandidat ? { source: choisiCandidat.source, date: choisiCandidat.date } : undefined} onCreer={onCreerDossier} />}
        </div>}
      </section>
    </div>

    {(candidats.length > 0 || rejets.length > 0) && <section ref={tableau} className={styles.lot} aria-labelledby="lot-titre">
      <div className={styles.lotTete}>
        <div><h3 id="lot-titre">Lot importé · {candidats.length} point{candidats.length > 1 ? 's' : ''}</h3><small>{fichierNom} · {note ? 'classé par score hub' : 'dans l’ordre du fichier'} · cliquez une ligne pour sa fiche, cochez 2 ou 3 points pour les comparer</small></div>
        <div className={styles.lotOutils}>
          <Button size="sm" variant="outline" disabled={compares.length < 2} onClick={() => setComparer(true)}><Columns3 aria-hidden />Comparer{compares.length ? ` (${compares.length})` : ''}</Button>
          <Button size="sm" variant="outline" disabled={pdfEnCours || !candidats.some(c => c[objectif])} title={candidats.length > MAX_FICHES_LOT_PDF ? `Classement complet, fiches des ${MAX_FICHES_LOT_PDF} premiers` : undefined} onClick={() => void pdf(classes.filter(c => c[objectif]).map(c => ({ titre: `${c.id}. ${c.nom}`, fiche: c[objectif]!, releve: [c.source, c.date].filter(Boolean).join(' · ') || undefined, alertes: c.alertes })), fichierNom)}><FileText aria-hidden />PDF du lot</Button>
          <Button size="sm" variant="outline" disabled={!candidats.some(c => c[objectif])} onClick={() => void exporterLot(candidats, objectif)}><Download aria-hidden />Exporter les résultats</Button>
          <Button size="sm" variant="ghost" onClick={viderLot}><X aria-hidden />Vider</Button>
        </div>
      </div>
      {rejets.length > 0 && <ul className={styles.avertissements}>{rejets.map((r, i) => <li key={i}>{r}</li>)}</ul>}
      {candidats.length > 0 && <div className={styles.lotDefile}><table className={styles.lotTable}>
        <thead><tr><th aria-label="Comparer" /><th>N°</th><th>Point</th><th>Délégation</th><th>Milieu</th><th>Pop. 3 km</th><th>Axe</th><th>Enseigne · conc. 3 km</th><th>Concurrente la plus proche</th><th>{note ? 'Score' : 'La vôtre la plus proche'}</th><th>Alertes</th></tr></thead>
        <tbody>{classes.map(c => { const f = c[objectif]; return <tr key={c.id} data-actif={c.id === choisi} onClick={() => choisir(c.id)}>
          <td onClick={e => e.stopPropagation()}><input type="checkbox" aria-label={`Comparer ${c.nom}`} checked={compares.includes(c.id)} disabled={!compares.includes(c.id) && compares.length >= 3} onChange={() => basculer(c.id)} /></td>
          <td className={styles.num}>{c.id}</td>
          <td><b>{c.nom}</b>{c.date || c.source ? <small>{[c.source, c.date].filter(Boolean).join(' · ')}</small> : null}</td>
          <td>{f?.territoire.delegation ?? '—'}<small>{f?.territoire.gouvernorat ?? ''}</small></td>
          <td>{f ? MILIEU_COURT[f.territoire.milieu] : '—'}</td>
          <td className={styles.num}>{f ? n(f.population[1].habitants) : '—'}</td>
          <td>{f?.axes[0] ? `${f.axes[0].code} · ${n(f.axes[0].distanceM)} m` : f ? 'voirie urbaine' : '—'}</td>
          <td className={styles.num}>{f ? `${f.stations[1].enseigne} · ${f.stations[1].concurrentes}` : '—'}</td>
          <td>{f?.plusProcheConcurrente ? `${f.plusProcheConcurrente.enseigne} · ${f.plusProcheConcurrente.distanceKm.toLocaleString('fr-FR')} km` : '—'}</td>
          <td>{note ? <span className={styles.pastille} data-verdict={f?.evaluation?.verdict}>{f?.evaluation?.score ?? '—'}</span> : f?.plusProcheEnseigne ? `${f.plusProcheEnseigne.nom} · ${f.plusProcheEnseigne.distanceKm.toLocaleString('fr-FR')} km` : '—'}</td>
          <td className={styles.alertes}>{c.alertes.join(' · ')}</td>
        </tr> })}</tbody>
      </table></div>}
    </section>}

    {comparer && enComparaison.length >= 2 && <section className={styles.lot} aria-labelledby="comparaison-titre">
      <div className={styles.lotTete}><div><h3 id="comparaison-titre">Comparaison · {note ? 'hub de services' : 'terrains'}</h3><small>{note ? 'Mêmes mesures, mêmes poids : seules les données diffèrent.' : 'Les mêmes mesures, côte à côte.'}</small></div>
        <Button size="sm" variant="ghost" onClick={() => setComparer(false)}><X aria-hidden />Fermer</Button></div>
      <div className={styles.lotDefile}><table className={styles.lotTable}>
        <thead><tr><th>Mesure</th>{enComparaison.map(c => <th key={c.id}>{c.id}. {c.nom}</th>)}</tr></thead>
        <tbody>
          {note && <tr><td>Score</td>{enComparaison.map(c => { const e = c.hub?.evaluation; return <td key={c.id}><span className={styles.pastille} data-verdict={e?.verdict}>{e?.score ?? '—'}</span> {e && VERDICT[e.verdict]}</td> })}</tr>}
          <tr><td>Territoire</td>{enComparaison.map(c => <td key={c.id}>{c[objectif]!.territoire.delegation ?? '—'} · {MILIEU_COURT[c[objectif]!.territoire.milieu]}</td>)}</tr>
          {[0, 1, 2].map(k => <tr key={`p${k}`}><td>Population {[1, 3, 5][k]} km (estimée)</td>{enComparaison.map(c => <td key={c.id} className={styles.num}>{n(c[objectif]!.population[k].habitants)}</td>)}</tr>)}
          <tr><td>Axe le plus proche</td>{enComparaison.map(c => <td key={c.id}>{c[objectif]!.axes[0] ? `${c[objectif]!.axes[0].code} · ${n(c[objectif]!.axes[0].distanceM)} m` : 'voirie urbaine'}</td>)}</tr>
          {[0, 1, 2].map(k => <tr key={`s${k}`}><td>Enseigne · concurrentes à {[1, 3, 5][k]} km</td>{enComparaison.map(c => <td key={c.id} className={styles.num}>{c[objectif]!.stations[k].enseigne} · {c[objectif]!.stations[k].concurrentes}</td>)}</tr>)}
          <tr><td>Concurrente la plus proche</td>{enComparaison.map(c => <td key={c.id}>{c[objectif]!.plusProcheConcurrente ? `${c[objectif]!.plusProcheConcurrente!.enseigne} ${c[objectif]!.plusProcheConcurrente!.nom} · ${c[objectif]!.plusProcheConcurrente!.distanceKm.toLocaleString('fr-FR')} km` : '—'}</td>)}</tr>
          <tr><td>La vôtre la plus proche</td>{enComparaison.map(c => <td key={c.id}>{c[objectif]!.plusProcheEnseigne ? `${c[objectif]!.plusProcheEnseigne!.nom} · ${c[objectif]!.plusProcheEnseigne!.distanceKm.toLocaleString('fr-FR')} km` : '—'}</td>)}</tr>
          {(enComparaison[0].hub?.evaluation?.criteres ?? []).filter(cr => cr.poids > 0).map(cr => <tr key={cr.cle}><td>{cr.libelle} <small>poids {cr.poids}</small></td>{enComparaison.map(c => { const v = c.hub?.evaluation?.criteres.find(x => x.cle === cr.cle); return <td key={c.id}>{v?.note == null ? <em>non noté</em> : `${v.note}/100`}</td> })}</tr>)}
          <tr><td>Relevé</td>{enComparaison.map(c => <td key={c.id}>{[c.source, c.date].filter(Boolean).join(' · ') || '—'}</td>)}</tr>
        </tbody>
      </table></div>
    </section>}
  </div>
}
