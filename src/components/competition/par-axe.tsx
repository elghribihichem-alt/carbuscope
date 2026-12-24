'use client'
import { Fragment, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { ChevronLeft, ChevronRight, Map, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { Printer } from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { FileText } from 'lucide-react'
import { RapportAxesDialog } from './rapport-axes-dialog'
import { lieuNonFiable, positionApprochee, positionPrecise } from '@/lib/proximite-stations'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { BrandLogo } from '@/components/shell/brand-logo'
import { analyserAxes, FAMILLES_AXE, type FamilleAxe } from '@/lib/concurrence-axes'
import { SITUATIONS_AXE as SITUATIONS, type SituationAxe } from '@/lib/concurrence-axes'
import { casseNomStation } from '@/lib/libelles-station'
import { nomDelegStation, nomGouvStation } from '@/lib/territoire/station'
import { STATUS_LABELS, type StationDTO } from '@/lib/types'
import { stationFieldKnown } from '@/lib/station-source'
import styles from './competition.module.css'

const AxeCarte = dynamic(() => import('./axe-carte'), { ssr: false, loading: () => <p role="status">Chargement de la carte…</p> })
/** Intensité d'une case concurrente : relative au maximum de la ligne (0 = vide, 3 = le plus fort). */
const niveau = (v: number, max: number) => !v ? 0 : max <= 1 ? 1 : Math.min(3, Math.ceil((v / max) * 3))
const n = (v: number | null, d = 0) => v === null ? '—' : v.toLocaleString('fr-FR', { maximumFractionDigits: d })
const RELATION = { ON_AXIS: 'Sur l’axe', ACCESS: 'Accès depuis l’axe', NEARBY: 'À proximité' } as const
const PAGE = 20

export function ConcurrenceParAxe({ stations: filtrees, ancre, enseignes, nomEnseigne, onDossier, onCarte, peutExporter = false }: {
  stations: StationDTO[]; ancre: string; enseignes: string[]; nomEnseigne: (slug: string) => string
  onDossier: (id: string) => void; onCarte: (code: string) => void; peutExporter?: boolean
}) {
  const [rapport, setRapport] = useState(false)
  const [famille, setFamille] = useState<FamilleAxe | 'all'>('all')
  const [situation, setSituation] = useState<SituationAxe | 'all'>('all')
  const [recherche, setRecherche] = useState(''), [page, setPage] = useState(0), [ouvert, setOuvert] = useState<string | null>(null), [filtreEnseigne, setFiltreEnseigne] = useState<string | null>(null), [carte, setCarte] = useState<string | null>(null), [impression, setImpression] = useState(false)
  const session = useAppStore(st => st.session)
  // Lieu non fiable : l'axe livré ne l'est pas non plus. Ces stations restent sur la carte générale.
  const stations = useMemo(() => filtrees.filter(s => !lieuNonFiable(s)), [filtrees]), horsCalcul = filtrees.length - stations.length
  const lignes = useMemo(() => analyserAxes(stations, ancre), [stations, ancre])
  const ouvrirFiltre = (code: string, slug: string) => { setOuvert(code); setFiltreEnseigne(slug) }
  const colonnes = useMemo(() => [ancre, ...enseignes.filter(e => e !== ancre)], [ancre, enseignes])
  const avecStations = lignes.filter(l => l.total > 0)
  const totaux = useMemo(() => { const t: Record<SituationAxe, number> = { ABSENTE: 0, DOMINEE: 0, EQUILIBREE: 0, EN_TETE: 0, SEULE: 0 }; for (const l of avecStations) if (famille === 'all' || l.famille === famille) t[l.situation]++; return t }, [avecStations, famille])
  const q = recherche.trim().toUpperCase().replace(/\s/g, '')
  const visibles = avecStations.filter(l => (famille === 'all' || l.famille === famille) && (situation === 'all' || l.situation === situation) && (!q || l.code.includes(q)))
  const pages = Math.max(1, Math.ceil(visibles.length / PAGE)), p = Math.min(page, pages - 1), tranche = visibles.slice(p * PAGE, (p + 1) * PAGE)
  const sansAxe = stations.filter(s => !(s.roadLinks ?? []).some(l => l.relation !== 'NEARBY')).length

  return <div className={styles.body}>
    <div className={styles.axeEntete}><h2>Concurrence par axe routier · {nomEnseigne(ancre)}</h2>
      <div className={styles.axeOutils}>
        <select value={famille} onChange={e => { setFamille(e.target.value as FamilleAxe | 'all'); setPage(0) }} aria-label="Classe d’axe">
          <option value="all">Toutes les classes d’axe</option>{(Object.keys(FAMILLES_AXE) as FamilleAxe[]).map(f => <option key={f} value={f}>{FAMILLES_AXE[f]}</option>)}</select>
        <span className={styles.axeRecherche}><Search aria-hidden /><input value={recherche} onChange={e => { setRecherche(e.target.value); setPage(0) }} placeholder="Rechercher : RN1, RR82…" aria-label="Rechercher un axe" /></span>
        {peutExporter && <Button variant="outline" size="sm" onClick={() => setRapport(true)} disabled={!avecStations.length}><FileText aria-hidden />Rapport PDF</Button>}
      </div>
    </div>
    <p className={styles.help}>Stations posées sur chaque axe (« sur l’axe » et « accès depuis l’axe »), par enseigne. Les stations seulement à proximité (≤ 300 m) sont comptées à part. Les filtres ci-dessus s’appliquent.{horsCalcul > 0 ? ` ${n(horsCalcul)} station(s) Staroil à relever sont hors calcul.` : ''}</p>
    <div className={`${styles.situations} ${styles.situationsAxe}`} role="group" aria-label="Filtrer par situation">
      <button type="button" data-situation="TOUTES" aria-pressed={situation === 'all'} onClick={() => { setSituation('all'); setPage(0) }}><strong>{n(Object.values(totaux).reduce((a, b) => a + b, 0))}</strong><span>Tous les axes</span><small>Revenir à la liste complète</small></button>
      {(Object.keys(SITUATIONS) as SituationAxe[]).map(key => <button key={key} type="button" data-situation={key} aria-pressed={situation === key} onClick={() => { setSituation(situation === key ? 'all' : key); setPage(0) }}><strong>{n(totaux[key])}</strong><span>{SITUATIONS[key].libelle}</span><small>{SITUATIONS[key].aide}</small></button>)}
    </div>
    <div className={styles.scroll}><table className={`${styles.table} ${styles.axeTable}`}><caption className="sr-only">Stations par enseigne sur chaque axe routier</caption>
      <thead><tr><th aria-label="Développer" /><th>Axe</th><th>Situation</th><th title={`Rang de ${nomEnseigne(ancre)} parmi les enseignes présentes sur l’axe`}>Rang</th><th>Sur l’axe</th>{colonnes.map(slug => <th key={slug} className={styles.colEnseigne}><span title={nomEnseigne(slug)}><BrandLogo slug={slug} name={nomEnseigne(slug)} decorative />{slug === ancre ? <strong>{nomEnseigne(slug)}</strong> : nomEnseigne(slug)}</span></th>)}<th title={`Stations ${nomEnseigne(ancre)} moins stations du premier concurrent sur l’axe`}>Écart au 1er</th><th>Part {nomEnseigne(ancre)}</th><th>À proximité</th><th aria-label="Carte" /></tr></thead>
      <tbody>{tranche.map(l => <Fragment key={l.code}><tr data-expanded={ouvert === l.code}>
        <td><button className={styles.chevron} aria-label={`${ouvert === l.code ? 'Replier' : 'Développer'} ${l.code}`} aria-expanded={ouvert === l.code} aria-controls={`axe-${l.code}`} onClick={() => { setOuvert(ouvert === l.code ? null : l.code); setFiltreEnseigne(null) }}><ChevronRight className={ouvert === l.code ? styles.rotated : ''} aria-hidden /></button></td>
        <td><strong>{l.code}</strong><small>{FAMILLES_AXE[l.famille]}</small></td>
        <td><span className={styles.situation} data-situation={l.situation}>{SITUATIONS[l.situation].libelle}</span></td>
        <td className={styles.nombre}>{l.rang ? <>{l.rang === 1 ? '1re' : `${l.rang}e`}<small>sur {l.enseignes}</small></> : <small>—</small>}</td>
        <td className={styles.nombre}>{n(l.total)}</td>
        {(() => { const maxRivaux = Math.max(0, ...colonnes.filter(c => c !== ancre).map(c => l.parEnseigne[c] ?? 0)); return colonnes.map(slug => slug === ancre
          ? <td key={slug} className={styles.nombre} data-reference="true" data-situation={l.situation}>{l.parEnseigne[slug] ? <button type="button" className={styles.chiffre} onClick={() => ouvrirFiltre(l.code, slug)} title={`Voir les ${l.parEnseigne[slug]} stations ${nomEnseigne(slug)} de ${l.code}`}>{n(l.parEnseigne[slug])}</button> : '0'}</td>
          : <td key={slug} className={styles.nombre} data-niveau={niveau(l.parEnseigne[slug] ?? 0, maxRivaux)}>{l.parEnseigne[slug] ? <button type="button" className={styles.chiffre} onClick={() => ouvrirFiltre(l.code, slug)} title={`Voir les ${l.parEnseigne[slug]} stations ${nomEnseigne(slug)} de ${l.code}`}>{n(l.parEnseigne[slug])}</button> : <small>—</small>}</td>) })()}
        <td className={styles.nombre} data-ecart={l.ecart < 0 ? 'negatif' : l.ecart > 0 ? 'positif' : 'nul'}>{l.ecart > 0 ? `+${n(l.ecart)}` : l.ecart < 0 ? `−${n(-l.ecart)}` : '0'}</td>
        <td className={styles.nombre} data-situation={l.situation}>{l.part === null ? '—' : `${n(l.part, 1)} %`}</td>
        <td className={styles.nombre}>{l.proximite ? n(l.proximite) : <small>—</small>}</td>
        <td><Button variant="ghost" size="sm" onClick={() => setCarte(l.code)} aria-label={`Carte de l’axe ${l.code}`}><Map aria-hidden />Carte</Button></td>
      </tr>{ouvert === l.code && <tr className={styles.nested}><td colSpan={9 + colonnes.length}><div id={`axe-${l.code}`} className={styles.axeDetail}>
        {l.troncons.length > 1 && (() => {
          const couleur = (slug: string) => stations.find(x => x.brandSlug === slug)?.brandColor ?? '#8d96a1'
          const max = Math.max(1, ...l.troncons.map(t => Math.max(t.reference, t.concurrents)))
          const rivaux = colonnes.filter(c => c !== ancre)
          return <section aria-label={`${l.code} par gouvernorat`} className={styles.axeTroncons}><div className={styles.axeTronconsTete}><p className={styles.eyebrow}>{l.code} GOUVERNORAT PAR GOUVERNORAT · DU NORD AU SUD</p><span aria-hidden>·</span><button type="button" className={styles.lienImprimer} onClick={() => { void import('@/lib/troncons-axe-pdf').then(m => m.imprimerTronconsAxe({ ligne: l, ancre, nomEnseigne, enseignes: colonnes, couleurs: couleur, auteur: session?.name })).catch(() => toast.error('L’impression n’a pas pu être préparée.')) }}><Printer aria-hidden />Imprimer</button></div>
          <div className={styles.axeTronconsGrille}>
          <table className={`${styles.trouStations} ${styles.axeTronconsTable}`}><thead><tr><th>Gouvernorat</th><th>Situation</th><th>Rang</th><th>{nomEnseigne(ancre)}</th><th>1er concurrent</th><th>Écart</th></tr></thead><tbody>
            {l.troncons.map(t => <tr key={t.gouvernorat}><td>{t.gouvernorat}</td><td><span className={styles.situation} data-situation={t.situation}>{SITUATIONS[t.situation].libelle}</span></td><td className={styles.nombre}>{t.rang ? (t.rang === 1 ? '1re' : `${t.rang}e`) : '—'}</td><td className={styles.nombre}>{n(t.reference)}</td><td className={styles.nombre}>{t.premier ? <span className={styles.premier} title={`${nomEnseigne(t.premier.slug)} · ${t.concurrents} concurrentes au total`}><BrandLogo slug={t.premier.slug} name={nomEnseigne(t.premier.slug)} decorative />{n(t.premier.n)}</span> : '—'}</td><td className={styles.nombre} data-ecart={t.ecart < 0 ? 'negatif' : t.ecart > 0 ? 'positif' : 'nul'}>{t.ecart > 0 ? `+${n(t.ecart)}` : t.ecart < 0 ? `−${n(-t.ecart)}` : '0'}</td></tr>)}
          </tbody></table>
          {/* Graphique en miroir, une barre par ligne du tableau (mêmes hauteurs) : enseigne à gauche, concurrents empilés par enseigne à droite */}
          <div className={styles.axeMiroir} role="img" aria-label={`${l.code} : ${nomEnseigne(ancre)} face aux concurrents, par gouvernorat`}>
            <div className={styles.axeMiroirTete}><span><i style={{ background: couleur(ancre) }} />{nomEnseigne(ancre)}</span><span>{rivaux.filter(r => l.troncons.some(t => t.parEnseigne[r])).map(r => <em key={r}><i style={{ background: couleur(r) }} />{nomEnseigne(r)}</em>)}</span></div>
            {l.troncons.map(t => <div key={t.gouvernorat} className={styles.axeMiroirLigne}>
              <div className={styles.axeMiroirGauche}>{t.reference > 0 && <><b>{n(t.reference)}</b><span style={{ width: `${(t.reference / max) * 100}%`, background: couleur(ancre) }} /></>}</div>
              <div className={styles.axeMiroirDroite}>{rivaux.map(r => t.parEnseigne[r] ? <span key={r} title={`${nomEnseigne(r)} : ${t.parEnseigne[r]}`} style={{ width: `${(t.parEnseigne[r] / max) * 100}%`, background: couleur(r) }} /> : null)}{t.concurrents > 0 && <b>{n(t.concurrents)}</b>}</div>
            </div>)}
          </div>
          </div></section> })()}
        <section aria-label={`Stations de l’axe ${l.code}`}>{(() => { const vues = filtreEnseigne ? l.stations.filter(x => x.station.brandSlug === filtreEnseigne) : l.stations; return <>
          <div className={styles.axeListeTete}><p className={styles.eyebrow}>{vues.length} STATION{vues.length > 1 ? 'S' : ''} {filtreEnseigne ? nomEnseigne(filtreEnseigne).toUpperCase() + ' ' : ''}RATTACHÉE{vues.length > 1 ? 'S' : ''} À {l.code}</p>
            {filtreEnseigne && <Button variant="outline" size="sm" onClick={() => setFiltreEnseigne(null)}>Toutes les enseignes ({n(l.stations.length)})</Button>}</div>
          <table className={styles.trouStations}><thead><tr><th>Station</th><th>Relation</th><th>Territoire</th><th>État</th><th aria-label="Actions" /></tr></thead><tbody>
            {vues.map(({ station: st, relation }) => { const aEtablir = st.status === 'UNKNOWN' || !stationFieldKnown(st, 'status'); return <tr key={st.id} data-reference={st.brandSlug === ancre}>
              <td><span className={styles.trouNom}><BrandLogo slug={st.brandSlug} name={st.brandName} decorative /><span>{casseNomStation(st.name)}<small>{st.brandName} · {st.code}</small></span></span></td>
              <td>{relation === 'NEARBY' ? <small>{RELATION[relation]}</small> : RELATION[relation]}</td>
              <td>{nomGouvStation(st)}<small>{nomDelegStation(st) || '—'}</small></td>
              <td><span className={styles.etat} data-etat={aEtablir ? 'UNKNOWN' : st.status}>{aEtablir ? 'À établir' : STATUS_LABELS[st.status] ?? st.status}</span></td>
              <td><Button variant="ghost" size="sm" onClick={() => onDossier(st.id)}>Dossier</Button><Button variant="ghost" size="sm" onClick={() => onCarte(st.code)} aria-label={`Voir ${st.name} sur la carte`}><Map aria-hidden /></Button></td>
            </tr> })}
          </tbody></table></> })()}
        </section>

      </div></td></tr>}</Fragment>)}</tbody></table>
      {!tranche.length && <p className={styles.help}>Aucun axe ne correspond à ces filtres.</p>}</div>
    <div className={styles.pagination}><span>{n(visibles.length)} axe{visibles.length > 1 ? 's' : ''} · page {p + 1} / {pages}</span><Button variant="outline" size="sm" disabled={p === 0} onClick={() => setPage(p - 1)} aria-label="Page précédente"><ChevronLeft /></Button><Button variant="outline" size="sm" disabled={p + 1 >= pages} onClick={() => setPage(p + 1)} aria-label="Page suivante"><ChevronRight /></Button></div>
    {peutExporter && <RapportAxesDialog ouvert={rapport} onOuvert={setRapport} visibles={visibles} stations={stations} ancre={ancre} enseignes={colonnes} nomEnseigne={nomEnseigne} auteur={session?.name}
      perimetre={[famille === 'all' ? 'toutes classes d’axe' : FAMILLES_AXE[famille].toLowerCase(), situation === 'all' ? null : `situation « ${SITUATIONS[situation].libelle.toLowerCase()} »`, q ? `recherche « ${recherche.trim()} »` : null, `${stations.length} stations filtrées`].filter(Boolean).join(' · ')}
      horsAxe={{ approximatives: filtrees.filter(positionApprochee).length, sansAxe }} />}
    <Sheet open={carte !== null} onOpenChange={o => { if (!o) setCarte(null) }}>
      <SheetContent side="right" className="bb-axe-tiroir">
        {carte && (() => { const l = lignes.find(x => x.code === carte); const pts = (l?.stations ?? []).map(x => x.station).filter(positionPrecise); return <>
          <SheetHeader><SheetTitle>{carte} · {l ? FAMILLES_AXE[l.famille] : ''}</SheetTitle>
            <SheetDescription>{l ? `${n(l.total)} station${l.total > 1 ? 's' : ''} sur l’axe, dont ${n(l.reference)} ${nomEnseigne(ancre)} · ${n(l.proximite)} à proximité. Tracé : OpenStreetMap.` : ''}</SheetDescription></SheetHeader>
          <div className={styles.axeTiroirActions}><Button variant="outline" size="sm" disabled={impression} onClick={() => {
            setImpression(true)
            toast.promise(import('@/lib/carte-axe-pdf').then(m => m.telechargerCarteAxe({ code: carte, classe: l ? FAMILLES_AXE[l.famille] : '', stations: pts, ancreSlug: ancre, ancreNom: nomEnseigne(ancre), auteur: session?.name })).finally(() => setImpression(false)),
              { loading: 'Préparation de la carte A4…', success: 'Carte A4 téléchargée.', error: 'La carte n’a pas pu être préparée.' })
          }}><Printer aria-hidden />{impression ? 'Préparation…' : 'Imprimer la carte (A4 portrait)'}</Button></div>
          <AxeCarte code={carte} stations={pts} ancre={ancre} />
          <p className={styles.help}>Repère cerclé de noir = {nomEnseigne(ancre)} ; couleur = enseigne. Les stations à position approximative ne sont pas dessinées. La carte se cadre sur les stations ; zoomez en arrière pour voir tout l’axe.</p>
        </> })()}
      </SheetContent>
    </Sheet>
    <p className={styles.help}>Rattachements calculés sur les axes OpenStreetMap (« sur l’axe » : ≤ 60 m ; « à proximité » : ≤ 300 m), en attendant le référentiel routier nettoyé. {n(sansAxe)} station{sansAxe > 1 ? 's' : ''} filtrée{sansAxe > 1 ? 's' : ''} sans axe : avenues urbaines non numérotées, positions approximatives ou carrefours en attente du contrôle terrain. Une station à position approximative n’est rattachée que par l’axe que cite son adresse, jamais par sa position. Les comptes sont des nombres de stations, jamais des ventes. Le sens de circulation et la séparation agglomération / liaison viendront avec le référentiel nettoyé et la couche des cités.</p>
  </div>
}
