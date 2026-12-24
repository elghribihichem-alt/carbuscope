'use client'

import { Fragment, useEffect, useMemo, useState } from 'react'
import { ArrowDownUp, ChevronDown, ChevronRight, Info, PanelLeftClose, PanelLeftOpen, RefreshCw, RotateCcw, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ScoringInputs, ScoringWeights } from '@/lib/radar/scoring'
import { auditScoring, SCORING_CRITERIA, type CriterionKey, type ScoringAudit } from '@/lib/radar/scoring-audit'
import { texteRecherche } from '@/lib/radar-territories'
import { cleGouvernorat } from '@/lib/territoire/gouvernorats'
import styles from './scoring.module.css'

type ResponseData = { weights: ScoringWeights; engine: ScoringInputs; generatedAt: string; methodology: { status: 'REVIEW'; version: string; updatedAt: string } }
const format = (value: number, digits = 1) => value.toLocaleString('fr-FR', { maximumFractionDigits: digits })
const dateLabel = (value: string | null | undefined) => value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10).split('-').reverse().join('/') : 'Non renseignée'
const STATUS = { MISSING: 'Manquant / incomplet', ESTIMATED: 'Estimation / proxy', UNDOCUMENTED: 'Origine à documenter', REFERENCE: 'Référentiel fourni' }
const isLocal = (value: number | null) => value === null ? '—' : format(value, 0)

function ScoreExplanation({ row, inputs }: { row: ScoringAudit; inputs: ScoringInputs }) {
  const stationEvidence = inputs.provenance?.stations[row.key]
  return <div className={styles.explanation}>
    <header><div><p>FICHE DE CALCUL · {row.nom}</p><h3>{row.score === null ? 'Données à compléter avant comparaison' : 'Simulation indicative · méthode en revue'}</h3></div><strong>{row.score === null ? '—' : format(row.score)}<small> /100</small></strong></header>
    <p className={styles.explanationNote}>{row.weightsValid ? 'Contribution = valeur normalisée × poids saisi / somme des poids. Les critères à poids nul sont exclus. Les valeurs manquantes ne sont ni remplacées, ni compensées par les autres critères.' : 'Les poids doivent être renseignés entre 0 et 100, avec au moins un poids positif.'}</p>
    <div className={styles.explanationScroll}><table aria-label={`Détail du calcul de ${row.nom}`}><thead><tr><th>Critère et donnée brute</th><th>Valeur /100</th><th>Poids effectif</th><th>Contribution</th><th>Qualification</th></tr></thead><tbody>{row.criteria.map(criterion => <tr key={criterion.key}>
      <td><strong>{criterion.label}</strong><small>{criterion.raw}</small></td><td>{criterion.value === null ? '—' : format(criterion.value)}</td><td>{row.weightsValid ? format(criterion.effectiveWeight) + ' %' : '—'}</td><td>{criterion.contribution === null ? '—' : format(criterion.contribution, 2)}</td><td><span className={styles[criterion.status.toLowerCase()]}>{criterion.weight === 0 ? 'Exclu du scénario' : STATUS[criterion.status]}</span></td>
    </tr>)}</tbody></table></div>
    <div className={styles.evidenceGrid}>{row.criteria.map(criterion => <section key={criterion.key}><h4>{criterion.label}</h4><p>{criterion.reason}</p><dl><dt>Origine interne</dt><dd>{criterion.origin}</dd><dt>Source documentaire</dt><dd>{criterion.source ?? 'Non enregistrée'}</dd><dt>Dernière édition</dt><dd>{dateLabel(criterion.updatedAt)}</dd></dl></section>)}</div>
    {!!stationEvidence?.deliveries.length && <p className={styles.explanationNote}>Livraisons des fiches stations : {stationEvidence.deliveries.map(dateLabel).join(' · ')}. Une livraison ne constitue pas une date de vérification terrain.</p>}
    <p className={styles.explanationNote}>Disponibilité pondérée : {format(row.coverage)} %. Cet indicateur décrit la présence des entrées nécessaires au calcul ; il ne mesure ni leur exactitude ni la confiance statistique. Valeurs affichées arrondies ; calcul effectué avant arrondi.</p>
  </div>
}

function Methodology() {
  return <div className={styles.methodology}>
    <h3>Ce que signifie la note</h3><p>La note simule une lecture territoriale avec les poids choisis. Elle ne constitue ni une prévision de ventes ni une recommandation automatique d’implantation. Les pondérations enregistrées sont conservées pour discussion.</p>
    {SCORING_CRITERIA.map(item => <section key={item.key}><h4>{item.label}</h4><p>{item.method}</p><small>À documenter : {item.required}</small></section>)}
    <section><h4>Comparabilité et données manquantes</h4><p>Une donnée requise absente bloque la note globale de ce territoire. Aucun poids n’est redistribué pour masquer ce manque. Un critère à poids nul est exclu du scénario.</p><p>La normalisation utilise tout le référentiel chargé ; les filtres d’affichage ne recalculent pas ses bornes. Une série constante vaut 50/100 et n’apporte aucun classement discriminant.</p></section>
    <section><h4>Limites de cette étape</h4><p>Les dates d’édition ne sont pas des dates d’observation. Les indices de démonstration peuvent subsister dans les référentiels : ils restent des hypothèses tant que leur origine n’est pas documentée.</p><p>Les données locales de délégation sont consultables sans répartition artificielle du reliquat du gouvernorat et sans score local déduit de sa population.</p></section>
  </div>
}

export function RadarScoring({ alertCount }: { alertCount: number | null }) {
  const [data, setData] = useState<ResponseData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)
  const [sidebar, setSidebar] = useState(true)
  const [query, setQuery] = useState('')
  const [district, setDistrict] = useState('')
  const [governorate, setGovernorate] = useState('')
  const [quality, setQuality] = useState('')
  const [view, setView] = useState<'governorates' | 'delegations'>('governorates')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [localWeights, setLocalWeights] = useState<Record<CriterionKey, string> | null>(null)
  const [sort, setSort] = useState<{ key: 'name' | 'score' | 'coverage' | 'stations'; descending: boolean }>({ key: 'name', descending: false })
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/radar/scoring', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error(response.status === 403 ? 'Accès refusé par la Matrice.' : 'Les données du scoring sont indisponibles.')
      return response.json() as Promise<ResponseData>
    }).then(result => { if (!controller.signal.aborted) { setData(result); setError(null) } }).catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Chargement impossible.') })
    return () => controller.abort()
  }, [revision])
  const weights = useMemo(() => data ? Object.fromEntries(SCORING_CRITERIA.map(item => [item.key, localWeights ? localWeights[item.key].trim() === '' ? NaN : Number(localWeights[item.key]) : data.weights[item.key]])) as ScoringWeights : null, [data, localWeights])
  const assessment = useMemo(() => data && weights ? auditScoring(data.engine, weights) : [], [data, weights])
  const districts = data?.engine.provenance?.districts ?? []
  const districtFor = (key: string) => districts.find(district => district.governorates.some(value => cleGouvernorat(value) === key))?.name ?? null
  const rows = assessment.filter(row => (!query || texteRecherche(row.nom).includes(texteRecherche(query))) && (!district || districtFor(row.key) === district) && (!governorate || row.key === governorate) && (!quality || (quality === 'complete' ? row.score !== null : row.score === null)))
  rows.sort((a, b) => {
    if (sort.key === 'score') { if (a.score === null) return b.score === null ? a.nom.localeCompare(b.nom, 'fr') : 1; if (b.score === null) return -1 }
    const difference = sort.key === 'name' ? a.nom.localeCompare(b.nom, 'fr') : (a[sort.key] ?? 0) - (b[sort.key] ?? 0)
    return (sort.descending ? -difference : difference) || a.nom.localeCompare(b.nom, 'fr')
  })
  const locals = data?.engine.delegations.filter(row => (!query || texteRecherche(`${row.delegation} ${row.gouvernoratNom ?? row.gouvernorat}`).includes(texteRecherche(query))) && (!district || districtFor(cleGouvernorat(row.governorateCode ?? row.gouvernorat)) === district) && (!governorate || cleGouvernorat(row.governorateCode ?? row.gouvernorat) === governorate)) ?? []
  const complete = rows.filter(row => row.score !== null).length
  const simulated = !!data && !!localWeights && SCORING_CRITERIA.some(item => Number(localWeights[item.key]) !== data.weights[item.key] || localWeights[item.key].trim() === '')
  const weightsValid = assessment[0]?.weightsValid ?? false
  const resetFilters = () => { setQuery(''); setDistrict(''); setGovernorate(''); setQuality('') }
  const setWeight = (key: CriterionKey, value: string) => setLocalWeights(previous => ({ ...(previous ?? Object.fromEntries(SCORING_CRITERIA.map(item => [item.key, String(data!.weights[item.key])])) as Record<CriterionKey, string>), [key]: value }))
  const setSortKey = (key: typeof sort.key) => setSort(previous => ({ key, descending: previous.key === key ? !previous.descending : key !== 'name' }))

  if (!data) return <div className={styles.loading} role={error ? 'alert' : 'status'}><p>{error ?? 'Chargement du scoring et de ses sources…'}</p>{error && <Button variant="outline" onClick={() => { setError(null); setRevision(value => value + 1) }}>Réessayer</Button>}</div>
  return <div className={styles.root}>
    <header className={styles.heading}><div><span>MÉTHODE EN REVUE</span><h2>Comprendre avant de comparer</h2><p>Les notes restent des simulations indicatives. Chaque critère expose sa donnée, son poids et ses limites.</p></div><Button size="sm" variant="outline" aria-label="Actualiser les données du scoring" onClick={() => setRevision(value => value + 1)}><RefreshCw className="size-3.5" />Actualiser</Button></header>
    {error && <p className={styles.notice} role="alert">{error} Les dernières données chargées restent affichées.</p>}
    <div className={styles.summary} aria-label="Bilan de qualification du scoring"><article><span>Territoires affichés</span><strong>{rows.length}</strong></article><article><span>Simulations calculables</span><strong>{complete}</strong></article><article><span>À compléter</span><strong>{rows.length - complete}</strong></article><article><span>Pondérations</span><strong className={styles.modeLabel}>{simulated ? 'Scénario local' : 'Configuration enregistrée'}</strong><small>{weightsValid ? 'Normalisées à 100 %' : 'Saisie à vérifier'}</small></article></div>
    <div className={styles.viewbar}><Button variant="ghost" size="icon" aria-label={sidebar ? 'Masquer les filtres du scoring' : 'Afficher les filtres du scoring'} aria-expanded={sidebar} onClick={() => setSidebar(value => !value)}>{sidebar ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}</Button><div role="group" aria-label="Lecture du scoring"><button type="button" aria-pressed={view === 'governorates'} onClick={() => setView('governorates')}>Gouvernorats</button><button type="button" aria-pressed={view === 'delegations'} onClick={() => setView('delegations')}>Délégations · données</button></div><span>Chargé le {dateLabel(data.generatedAt)}</span><Button variant="ghost" size="sm" onClick={resetFilters}>Réinitialiser les filtres</Button></div>
    <div className={styles.workspace}>
      {sidebar && <aside className={styles.sidebar} aria-label="Filtres et méthode du scoring">
        <label><span><Search className="size-3.5" />Rechercher</span><input aria-label="Rechercher dans le scoring" value={query} onChange={event => setQuery(event.target.value)} placeholder="Territoire…" /></label>
        <details open><summary>Périmètre géographique</summary><label>District<select aria-label="District du scoring" value={district} onChange={event => { setDistrict(event.target.value); setGovernorate('') }}><option value="">Tous les districts</option>{districts.map(district => <option key={district.name}>{district.name}</option>)}</select></label><label>Gouvernorat<select aria-label="Gouvernorat du scoring" value={governorate} onChange={event => setGovernorate(event.target.value)}><option value="">Tous les gouvernorats</option>{assessment.filter(row => !district || districtFor(row.key) === district).map(row => <option key={row.key} value={row.key}>{row.nom}</option>)}</select></label></details>
        {view === 'governorates' && <details open><summary>Qualification du calcul</summary><label>Données requises<select aria-label="Qualification du scoring" value={quality} onChange={event => setQuality(event.target.value)}><option value="">Toutes les simulations</option><option value="complete">Calculables · même formule</option><option value="incomplete">À compléter</option></select></label><p>Calculable ne signifie pas validé. Les sources et hypothèses restent à examiner.</p></details>}
        <details><summary>Scénario de pondération</summary><p>Modifications temporaires. Aucun changement de la configuration enregistrée.</p>{SCORING_CRITERIA.map(item => <label className={styles.weightInput} key={item.key}><span>{item.label}</span><input type="number" min="0" max="100" step="1" aria-label={`Poids ${item.label}`} value={localWeights?.[item.key] ?? String(data.weights[item.key])} onChange={event => setWeight(item.key, event.target.value)} /></label>)}{!weightsValid && <p role="alert">Renseignez cinq poids entre 0 et 100, avec au moins un poids positif.</p>}<Button variant="outline" size="sm" onClick={() => setLocalWeights(null)}><RotateCcw className="size-3.5" />Rétablir les poids</Button></details>
        <details><summary>Comprendre la méthode</summary><Methodology /></details>
        <p className={styles.sideNote}><Info className="size-3.5" />L’emplacement précis, les flux réels et le foncier du site nécessitent une étude terrain.</p>
        <p>Alertes existantes : {alertCount ?? '—'}. Leur détection historique ne constitue pas une validation de ces simulations.</p>
      </aside>}
      <div className={styles.results}>
        {data.engine.provenance?.restricted && <p className={styles.notice}>Votre Matrice limite les stations visibles. Le critère de couverture du marché est donc incomplet ; aucune absence de concurrence n’en est déduite.</p>}
        {view === 'governorates' ? <div className={styles.tableScroll}><table aria-label="Scoring indicatif des gouvernorats"><thead><tr>{([['name', 'Gouvernorat'], ['score', 'Simulation /100'], ['coverage', 'Entrées disponibles'], ['stations', 'Stations comptées']] as const).map(([key, label]) => <th scope="col" key={key} aria-sort={sort.key === key ? sort.descending ? 'descending' : 'ascending' : 'none'}><button type="button" onClick={() => setSortKey(key)}>{label}<ArrowDownUp className="size-3" /></button></th>)}<th>Qualification</th></tr></thead><tbody>{rows.map(row => <Fragment key={row.key}><tr><td><button type="button" className={styles.expand} aria-expanded={expanded === row.key} onClick={() => setExpanded(value => value === row.key ? null : row.key)}>{expanded === row.key ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}<span><strong>{row.nom}</strong><small>{districtFor(row.key) ?? 'District non renseigné'}</small></span></button></td><td><strong className={row.score === null ? styles.missing : styles.score}>{row.score === null ? '—' : format(row.score)}</strong><small>{row.score === null ? 'Calcul incomplet' : 'Indicatif'}</small></td><td>{format(row.coverage)} %<small>Disponibilité · pas une confiance</small></td><td>{row.stations}</td><td><span className={row.score === null ? styles.missing : styles.estimated}>{!row.weightsValid ? 'Poids à vérifier' : row.missing ? `${row.missing} critère${row.missing > 1 ? 's' : ''} à compléter` : 'Hypothèses à examiner'}</span></td></tr>{expanded === row.key && <tr className={styles.nested}><td colSpan={5}><ScoreExplanation row={row} inputs={data.engine} /></td></tr>}</Fragment>)}{!rows.length && <tr><td colSpan={5} className={styles.empty}>Aucun territoire ne correspond aux filtres.</td></tr>}</tbody></table></div>
          : <><p className={styles.localNote}>{locals.length} délégations documentées dans la sélection. Données enregistrées, sans création de valeurs au prorata et sans classement local déduit. Le filtre de qualification des simulations ne s’applique pas à cette vue.</p><div className={styles.tableScroll}><table aria-label="Données locales des délégations"><thead><tr><th>Délégation</th><th>Gouvernorat</th><th>Population enregistrée</th><th>Parc enregistré</th><th>Complétude du parc</th></tr></thead><tbody>{locals.map(row => <tr key={row.delegationCode ?? `${row.gouvernorat}:${row.delegation}`}><td>{row.delegation}</td><td>{row.gouvernoratNom ?? row.gouvernorat}</td><td>{isLocal(row.population)}</td><td>{isLocal(row.parc)}</td><td>{row.parc === null ? 'Non renseigné' : row.parcComplete ? '5 catégories renseignées' : 'Somme partielle · à compléter'}</td></tr>)}{!locals.length && <tr><td colSpan={5} className={styles.empty}>Aucune donnée locale ne correspond aux filtres.</td></tr>}</tbody></table></div></>}
      </div>
    </div>
  </div>
}
