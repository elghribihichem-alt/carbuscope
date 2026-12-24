'use client'

import { Fragment, useMemo, useState, useCallback } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { useAppStore } from '@/store/app-store'
import { canPrepareLouageSurvey, type LouageMissionIntent } from '@/lib/missions-v2/louage-handoff'
import { stationDiagnostics, DIAGNOSTIC_LIMITS, LOUAGE_SURVEY_GUIDES, type StationDiagnostic } from '@/lib/louage-diagnostic'
import { networkOps, type NetworkHit, type NetworkSchedule, type NetworkState } from '@/lib/louage-network'
import type { StationDTO } from '@/lib/types'
import pilot from '@/data/louages/kairouan-sousse.json'
import {allows} from '@/lib/tenant/matrix-policy'
import {StationSurveyObservations,type SurveyPage} from './station-survey-observations'
import { nomDelegStation, nomGouvStation } from '@/lib/territoire/station'
import styles from './station-diagnostic.module.css'

type Props = {
  stations: StationDTO[]; schedule: NetworkSchedule; hits: NetworkHit[]; available: boolean
  state: NetworkState; ownBrand: string | null; canExport: boolean; fuelVersion: string | null; loadedAt: string | null
  initialStationId: string | null; onClose: () => void
}
const n = (value: number | null, digits = 0) => value === null ? '—' : value.toLocaleString('fr-TN', { maximumFractionDigits: digits })
const proximityLabels = { NEAR: 'Proche du scénario', OUTSIDE: 'Hors du rayon calculé', UNLOCATED: 'Coordonnées à vérifier', UNAVAILABLE: 'Calcul indisponible' }

export function StationDiagnosticDialog(props: Props) {
  const { stations, schedule, hits, available, state, ownBrand, canExport, initialStationId, onClose } = props
  const session = useAppStore(value => value.session)
  const [target, setTarget] = useState(initialStationId), [expanded, setExpanded] = useState(initialStationId)
  const [query, setQuery] = useState(''), [relation, setRelation] = useState(initialStationId ? 'all' : ownBrand ? 'own' : 'all')
  const [presence, setPresence] = useState('all'), [sort, setSort] = useState('passages'), [page, setPage] = useState(1)
  const [selected, setSelected] = useState<string[]>([]), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [surveyForm,setSurveyForm]=useState<'STATION'|'DRIVERS'>('STATION'),[surveyPages,setSurveyPages]=useState<Record<string,SurveyPage>>({})
  const recordSurveyPage=useCallback((stationId:string,page:SurveyPage)=>setSurveyPages(previous=>({...previous,[stationId]:page})),[])
  const diagnostics = useMemo(() => stationDiagnostics(stations,schedule,hits,available), [stations,schedule,hits,available])
  const stationById = useMemo(() => new Map(stations.map(station => [station.id,station])), [stations])
  const results = useMemo(() => {
    const search = query.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
    return diagnostics.filter(row => {
      const station = stationById.get(row.stationId)!
      return (!target || row.stationId===target) && (relation==='all'||(station.brandSlug===ownBrand)===(relation==='own'))
        && (presence==='all'||presence==='near'&&row.proximity==='NEAR'||presence==='missing'&&['UNLOCATED','UNAVAILABLE'].includes(row.proximity))
        && (!search || [station.code,station.name,station.brandName,nomGouvStation(station),nomDelegStation(station)].join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes(search))
    }).sort((a,b) => sort==='name' ? stationById.get(a.stationId)!.name.localeCompare(stationById.get(b.stationId)!.name,'fr') : sort==='distance' ? (a.distanceMetres??Infinity)-(b.distanceMetres??Infinity) || a.stationId.localeCompare(b.stationId) : (b.passages??-1)-(a.passages??-1) || a.stationId.localeCompare(b.stationId))
  }, [diagnostics,stationById,target,relation,ownBrand,presence,query,sort])
  const currentPage = Math.min(page,Math.max(1,Math.ceil(results.length/12))), shown = results.slice((currentPage-1)*12,currentPage*12)
  const canPrepare = canPrepareLouageSurvey(session)
  const resetSelection = () => { setPage(1);setSelected([]);setError('') }
  const toggle = (id: string) => setSelected(values => values.includes(id) ? values.filter(value=>value!==id) : [...values,id])
  function exportReport(ids?: string[]) {
    if (!canExport) return
    const chosen = ids ? diagnostics.filter(row=>ids.includes(row.stationId)) : selected.length ? diagnostics.filter(row=>selected.includes(row.stationId)) : results
    const output = {
      product:'BLACK BARIL',kind:'LOUAGE_STATION_DIAGNOSTIC',version:1,generatedAt:new Date().toISOString(),
      nature:'SCENARIO_ET_RECUEILS_DISTINCTS',scope:{fuelVersion:props.fuelVersion,loadedAt:props.loadedAt,basis:state.basis,radiusKm:state.radius,brandFilter:state.brand,statusFilter:state.fuelStatus},
      assumptions:{...state,running:false},calculable:available,globalIssues:schedule.issues,
      routeSource:{id:pilot.id,file:pilot.file,sha256:pilot.sha256,receivedOn:pilot.receivedOn},
      lines:schedule.lines.map(row=>({id:row.line.id,origin:row.line.origin.name,destination:row.line.destination.name,distanceKind:row.line.distanceKind,distanceKm:row.line.distanceKm,operations:networkOps(row.line,state),durationMinutes:row.duration,geometry:row.line.geometry?{sourceMetres:row.line.geometry.sourceMetres,gaps:row.line.geometry.gaps,gapMetres:row.line.geometry.gapMetres}:null,note:row.line.note,issues:row.issues})),
      stations:chosen.map(row=>({station:stationById.get(row.stationId),diagnostic:row,validatedObservations:!allows(session?.matrix,'missions','export')?{status:'EXPORT_NOT_ALLOWED',records:null}:surveyPages[row.stationId]?{status:'LOADED',...surveyPages[row.stationId]}:{status:'NOT_LOADED',records:null}})),
      surveyGuides:LOUAGE_SURVEY_GUIDES,limits:DIAGNOSTIC_LIMITS,
      surveyReadiness:'Deux modèles quantitatifs disponibles dans Missions. Seuls les recueils VALIDATED accessibles et chargés figurent dans cet export ; créneaux et échantillons non additionnés.',
    }
    const url=URL.createObjectURL(new Blob([JSON.stringify(output,null,2)],{type:'application/json'})),anchor=document.createElement('a')
    anchor.href=url;anchor.download='BLACK-BARIL-diagnostic-stations-louages.json';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  async function prepare(ids: string[]) {
    if (!canPrepare || busy || !ids.length) return
    setError('');setBusy(true)
    try {
      if(document.fullscreenElement)await document.exitFullscreen()
      const actor=useAppStore.getState().session
      if(!session||!canPrepareLouageSurvey(actor)||actor.id!==session.id||actor.tenantId!==session.tenantId||actor.matrix?.revision!==session.matrix?.revision)throw Error('Votre session ou vos droits ont changé. Rouvrez le diagnostic.')
      const retained=[...new Set(ids)].filter(id=>stationById.has(id))
      if(retained.length!==new Set(ids).size||retained.length>2000)throw Error('Sélection invalide pour la préparation de mission.')
      const title=`Enquête louages · ${retained.length===1?stationById.get(retained[0])!.name:retained.length+' stations'}`.slice(0,140)
      const intent:LouageMissionIntent={source:'LOUAGE_DIAGNOSTIC',tenantId:actor.tenantId,userId:actor.id,matrixRevision:actor.matrix!.revision,createdAt:new Date().toISOString(),stationIds:retained,title,surveyForm,instructions:[
        'Objectif : confronter le diagnostic territorial aux pratiques réelles de ravitaillement des louages.',
        `Diagnostic préparé le ${new Date().toISOString()} ; référentiel ${props.fuelVersion??'non chargé'}.`,
        `Scénario ${state.profile} ; proximité ${state.basis==='corridor'?'des portions de trajet fournies':'des gares'} dans un rayon aérien de ${state.radius} km.`,
        'Définir période, créneaux et échantillon. Relever entrées, ravitaillements et volumes documentés, sans confondre passages et véhicules distincts.',
        'Questionner les chauffeurs sur leurs stations habituelles, fréquence et motifs de choix ; éviter les réponses répétées.',
        'Ne pas attribuer les litres simulés à une station, ni déduire une part de marché en comparant visites observées et flux simulés.',
        surveyForm==='STATION'?'Formulaire proposé : comptage en station. Saisir les volumes documentés et leur couverture ; les ravitaillements restent inférieurs ou égaux aux entrées.':'Formulaire proposé : habitudes chauffeurs, bilan agrégé par créneau. Chaque répartition doit totaliser l’échantillon ; un répondant distinct par recueil.',
        'Données internes en station uniquement lorsqu’elles sont accessibles et documentées. Choisir un formulaire, la période et les intervenants avant enregistrement.',
      ].join('\n')}
      useAppStore.getState().setLouageMissionIntent(intent)
      useAppStore.getState().setNav('espace','portail');useAppStore.getState().setNav('portail','terrain')
      onClose()
    } catch(cause) { setError(cause instanceof Error?cause.message:'Préparation impossible.');setBusy(false) }
  }
  function detail(row: StationDiagnostic) {
    const station=stationById.get(row.stationId)!
    return <div className={styles.detail} aria-label={`Diagnostic de ${station.code}`}><h3>{station.name} · {station.brandName}</h3>
      <div className={styles.columns}><section><h4>Éléments documentés du référentiel</h4>{row.documented.length?<ul>{row.documented.map(text=><li key={text}>{text}</li>)}</ul>:<p>Aucun élément documenté disponible.</p>}<p>Ces attributs ne constituent pas une mesure de performance commerciale.</p></section><section><h4>Points à examiner sur le terrain</h4><ul>{row.toCheck.map(text=><li key={text}>{text}</li>)}</ul></section><section><h4>Données à compléter</h4><ul>{row.missing.map(text=><li key={text}>{text}</li>)}</ul></section></div>
      <div className={styles.scores}><span>Score de potentiel<strong>Méthode à définir</strong></span><span>Score de captation<strong>À définir après observations</strong></span></div>
      <StationSurveyObservations key={row.stationId+':'+session?.id+':'+session?.matrix?.revision} stationId={row.stationId} canRead={allows(session?.matrix,'missions','read')} onLoaded={recordSurveyPage}/>
      <details className={styles.lines}><summary>Lignes à proximité · {row.lines.length}</summary>{row.lines.map(line=><article key={line.id}><strong>{line.name}</strong><dl><dt>Distance minimale · aérienne</dt><dd>{n(line.distanceMetres)} m</dd><dt>Véhicules simulés distincts / passages sur 24 h</dt><dd>{n(line.vehicles)} / {n(line.passages)}</dd></dl><p>{line.distanceKind==='PARTIAL'?'Portions fournies uniquement ; raccordements exclus.':'Proximité de gares sur une liaison de démonstration.'}</p></article>)}</details>
      <p className={styles.warning}>{row.proximity==='OUTSIDE'?'Hors du rayon calculé ne signifie pas absence de potentiel. Le réseau analysé reste incomplet. ':''}Les flux sont simulés ; ni accès, ni visites, ni achats ne sont établis. Aucun litre n’est affecté à cette station.</p>
      <div className={styles.actions}><button type="button" disabled={!canPrepare||busy} onClick={()=>void prepare([row.stationId])}>Préparer une enquête pour cette station</button><button type="button" disabled={!canExport} onClick={()=>exportReport([row.stationId])}>Exporter cette fiche · JSON</button></div>
    </div>
  }
  return <Dialog open onOpenChange={open=>{if(!open&&!busy)onClose()}}><DialogContent className={styles.content} onEscapeKeyDown={event=>{if(busy)event.preventDefault()}}>
    <DialogHeader className={styles.heading}><DialogTitle>Diagnostic des stations · Louages</DialogTitle><DialogDescription>Relier le scénario territorial aux questions de terrain. Journée simulée · {state.basis==='corridor'?'portions de trajet disponibles':'gares d’origine / destination'} · rayon {state.radius||'—'} km. Périmètre des filtres de la carte.</DialogDescription></DialogHeader>
    <div className={styles.toolbar}><input aria-label="Rechercher dans le diagnostic" type="search" value={query} placeholder="Station, référence, territoire…" onChange={event=>{setQuery(event.target.value);resetSelection()}}/><select aria-label="Périmètre du diagnostic" value={relation} onChange={event=>{setRelation(event.target.value);resetSelection()}}><option value="all">Toutes les enseignes autorisées</option>{ownBrand&&<><option value="own">Mon enseigne</option><option value="other">Autres enseignes</option></>}</select><select aria-label="Proximité du diagnostic" value={presence} onChange={event=>{setPresence(event.target.value);resetSelection()}}><option value="all">Toutes les situations</option><option value="near">Proches du scénario</option><option value="missing">Calcul / coordonnées à vérifier</option></select><select aria-label="Tri du diagnostic" value={sort} onChange={event=>{setSort(event.target.value);setPage(1)}}><option value="passages">Passages simulés · décroissants</option><option value="distance">Distance · croissante</option><option value="name">Station · alphabétique</option></select>{target&&<button type="button" onClick={()=>{setTarget(null);resetSelection()}}>Voir toutes les stations</button>}</div>
    <div className={styles.toolbar}><span>{selected.length} sélectionnée(s)</span><select aria-label="Type d’enquête louages" value={surveyForm} onChange={event=>setSurveyForm(event.target.value as 'STATION'|'DRIVERS')}><option value="STATION">Comptage en station</option><option value="DRIVERS">Habitudes chauffeurs · bilan agrégé</option></select><button type="button" disabled={!results.length} onClick={()=>setSelected(results.map(row=>row.stationId))}>Sélectionner les résultats ({results.length})</button><button type="button" disabled={!selected.length} onClick={()=>setSelected([])}>Vider</button><button type="button" className={styles.primary} disabled={!canPrepare||!selected.length||busy} onClick={()=>void prepare(selected)}>Préparer dans Missions</button><button type="button" disabled={!canExport||!results.length&&!selected.length} onClick={()=>exportReport()}>Exporter le diagnostic · JSON</button></div>
    <div className={styles.strip}><span><strong>{results.length}</strong> stations dans cette lecture</span><span><strong>{available?n(results.filter(row=>row.proximity==='NEAR').length):'—'}</strong> proches du scénario</span><span>Scores : <strong>non calculés</strong></span><span>Enquête : <strong>à préparer</strong></span></div>
    <p className={styles.warning}>Scénario temporaire : exportez le diagnostic pour conserver ses hypothèses avant de passer dans Missions.</p>
    {!available&&<p className={styles.warning}>Diagnostic de proximité indisponible. Vérifiez les lignes actives, les paramètres et les données chargées ; une mesure par trajet demande une géométrie fournie.</p>}
    {!canPrepare&&<p className={styles.warning}>La préparation demande les droits Missions / Administrer et Modifier dans votre Matrice.</p>}{error&&<p role="alert" className={styles.error}>{error}</p>}
    <div className={styles.scroll}><table className={styles.table}><thead><tr><th aria-label="Sélection"/><th>Station / enseigne</th><th>Proximité géographique</th><th>Véhicules simulés distincts</th><th>Passages simulés / 24 h</th></tr></thead><tbody>{shown.map(row=>{const station=stationById.get(row.stationId)!;return <Fragment key={row.stationId}><tr><td><input className={styles.check} type="checkbox" aria-label={`Sélectionner ${station.code}`} checked={selected.includes(row.stationId)} onChange={()=>toggle(row.stationId)}/></td><td><button type="button" aria-expanded={expanded===row.stationId} onClick={()=>setExpanded(value=>value===row.stationId?null:row.stationId)}><strong className={station.brandSlug===ownBrand?styles.own:''}>{station.name}</strong><small>{station.code} · {station.brandName}{station.brandSlug===ownBrand?' · mon enseigne':''}</small><small>{nomGouvStation(station)} / {nomDelegStation(station)||'Délégation non renseignée'}</small></button></td><td><span className={row.proximity==='NEAR'?styles.near:''}>{proximityLabels[row.proximity]}</span><small>{row.distanceMetres===null?'Distance non établie':n(row.distanceMetres)+' m à vol d’oiseau'}</small></td><td>{n(row.vehicles)}</td><td>{n(row.passages)}</td></tr>{expanded===row.stationId&&<tr className={styles.nested}><td colSpan={5}>{detail(row)}</td></tr>}</Fragment>})}</tbody></table>{!results.length&&<p className={styles.empty}>Aucune station dans cette lecture. Vérifiez les filtres du diagnostic et ceux de la carte.</p>}
      <details className={styles.guides}><summary>Guides d’enquête · station et chauffeurs</summary><div className={styles.guideColumns}>{LOUAGE_SURVEY_GUIDES.map(guide=><section key={guide.id}><h3>{guide.title}</h3><ol>{guide.questions.map(question=><li key={question}>{question}</li>)}</ol></section>)}</div><p>Ces deux modèles sont disponibles dans Missions. Choisissez le type d’enquête avant le transfert. Les recueils apparaissent ici après envoi et validation par un responsable habilité.</p><p>Indicateur possible après recueil : ravitaillements / entrées de louages sur les mêmes créneaux. Un volume moyen doit utiliser uniquement les ravitaillements dont les litres sont documentés.</p></details>
    </div>
    <div className={styles.pagination}><button type="button" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>Précédent</button><span>{currentPage} / {Math.max(1,Math.ceil(results.length/12))}</span><button type="button" disabled={currentPage*12>=results.length} onClick={()=>setPage(currentPage+1)}>Suivant</button><p>Les véhicules peuvent approcher plusieurs stations : les effectifs par station ne s’additionnent pas.</p></div>
  </DialogContent></Dialog>
}
