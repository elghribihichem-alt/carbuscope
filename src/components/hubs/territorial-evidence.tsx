'use client'
import {useState} from 'react'
import {Button} from '@/components/ui/button'
import {useNomLieu} from '@/components/territoire/lieux'
import {GOVERNORATES,tunisToday} from '@/lib/hubs-workspace'
import {TERRITORIAL_CRITERIA,EVIDENCE_KINDS,EVIDENCE_NATURES,EVIDENCE_LEVELS,EVIDENCE_COVERAGE,EVIDENCE_STATES,EVIDENCE_METHOD,blankEvidence,evidenceSummary,evidenceTerritory,evidenceWarnings,type TerritorialEvidence,type TerritorialCriterion} from '@/lib/hub-territorial-evidence'
import styles from './workspace.module.css'

type Props={entries:TerritorialEvidence[];governorates:string[];referenceOn:string;disabled:boolean;frozenMethod?:string|null;onChange:(entries:TerritorialEvidence[])=>void}
const kindCriterion:Partial<Record<TerritorialEvidence['kind'],TerritorialCriterion>>={REGISTERED_FLEET:'DEMAND',TRAFFIC:'ACCESSIBILITY',SERVICE_OFFER:'OFFER',ACCESS:'ACCESSIBILITY',ACTIVITY:'CONTEXT'}
export function TerritorialEvidenceForm({entries,governorates,referenceOn,disabled,frozenMethod,onChange}:Props){
 const lieu=useNomLieu()
 const [filter,setFilter]=useState<TerritorialCriterion|'ALL'>('ALL'),summary=evidenceSummary(entries)
 function patch(id:string,values:Partial<TerritorialEvidence>){onChange(entries.map(e=>e.id===id?{...e,...values}:e))}
 function changeKind(e:TerritorialEvidence,kind:TerritorialEvidence['kind']){
  if((e.value!==null||e.sampleSize!==null)&&!window.confirm('Changer le type de donnée effacera la valeur chiffrée et l’effectif saisis pour éviter de changer leur sens. Continuer ?'))return
  patch(e.id,{kind,criterion:kindCriterion[kind]??e.criterion,value:null,sampleSize:null,unit:kind==='REGISTERED_FLEET'?'véhicules enregistrés':''})
 }
 return <div className={styles.evidence} aria-label="Données et diagnostic territorial">
 <p className={styles.help}>Conservez les constats au niveau exact de leur source. Les valeurs ne sont ni réparties entre secteurs ni additionnées entre références. Ce dossier ne calcule pas encore de score territorial.</p>
 <div className={styles.evidenceSummary} aria-label="État documentaire du territoire">
  <span><strong>{summary.sourced}</strong> {summary.sourced===1?'constat sourcé':'constats sourcés'}</span><span><strong>{summary.uniqueSources}</strong> {summary.uniqueSources===1?'source datée distincte':'sources datées distinctes'}</span><span><strong>{summary.pending}</strong> {summary.pending===1?'référence à compléter':'références à compléter'}</span><span><strong>{summary.hypotheses}</strong> {summary.hypotheses===1?'hypothèse':'hypothèses'}</span>
 </div>
 <p className={styles.help}>Ces compteurs décrivent les pièces saisies ; ils ne mesurent ni la fiabilité statistique ni la couverture du terrain. Une même source répétée ne devient pas plusieurs preuves indépendantes.</p>
 <div className={styles.evidenceCriteria}>
 {summary.criteria.map(c=><article key={c.criterion} data-active={filter===c.criterion}><button type="button" aria-pressed={filter===c.criterion} onClick={()=>setFilter(filter===c.criterion?'ALL':c.criterion)}><small>{c.entries} référence{c.entries===1?'':'s'}</small><strong>{TERRITORIAL_CRITERIA[c.criterion]}</strong><span>{c.sourced?`${c.sourced} constat${c.sourced===1?'':'s'} sourcé${c.sourced===1?'':'s'}`:'À documenter'}</span></button>{!disabled&&<Button size="sm" variant="ghost" disabled={entries.length>=100} aria-label={'Ajouter une référence · '+TERRITORIAL_CRITERIA[c.criterion]} onClick={()=>{setFilter(c.criterion);onChange([...entries,blankEvidence(c.criterion,governorates)])}}>+ Ajouter une référence</Button>}</article>)}
 </div>
 {filter!=='ALL'&&<div className={styles.evidenceFilter}><span>Lecture : {TERRITORIAL_CRITERIA[filter]}</span><Button size="sm" variant="ghost" onClick={()=>setFilter('ALL')}>Afficher toutes les références</Button></div>}
 {!entries.length&&<p className={styles.evidenceEmpty}>Aucune référence saisie. Commencez par un constat disponible ; les autres rubriques peuvent rester explicitement à documenter.</p>}
 {entries.map((e,index)=>{
  if(filter!=='ALL'&&e.criterion!==filter)return null
  const suffix=' de la référence '+(index+1),warnings=evidenceWarnings(e,referenceOn),outside=e.governorates.filter(g=>!governorates.includes(g)),allowed=GOVERNORATES.filter(g=>governorates.includes(g)||e.governorates.includes(g))
  return <details key={e.id} className={styles.evidenceCard} open>
   <summary><span>{e.title||'Nouvelle référence à nommer'}<small>{TERRITORIAL_CRITERIA[e.criterion]} · {EVIDENCE_NATURES[e.nature]} · {EVIDENCE_STATES[e.status]}</small></span></summary>
   <fieldset disabled={disabled} className={styles.studyFields}>
    <label className={styles.wide}>Nom de la référence<input aria-label={'Nom'+suffix} value={e.title} maxLength={160} placeholder="Parc enregistré, relevé de services, enquête datée…" onChange={event=>patch(e.id,{title:event.target.value})}/></label>
    <label>Type de donnée<select aria-label={'Type de donnée'+suffix} value={e.kind} onChange={event=>changeKind(e,event.target.value as TerritorialEvidence['kind'])}>{Object.entries(EVIDENCE_KINDS).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
    <label>Rubrique de lecture<select aria-label={'Rubrique'+suffix} value={e.criterion} onChange={event=>patch(e.id,{criterion:event.target.value as TerritorialCriterion})}>{Object.entries(TERRITORIAL_CRITERIA).map(([id,label])=><option key={id} value={id} disabled={Boolean(kindCriterion[e.kind]&&kindCriterion[e.kind]!==id)}>{label}</option>)}</select></label>
    <label>Nature<select aria-label={'Nature'+suffix} value={e.nature} onChange={event=>patch(e.id,{nature:event.target.value as TerritorialEvidence['nature']})}>{Object.entries(EVIDENCE_NATURES).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
    <label>État documentaire<select aria-label={'État documentaire'+suffix} value={e.status} onChange={event=>patch(e.id,{status:event.target.value as TerritorialEvidence['status']})}>{Object.entries(EVIDENCE_STATES).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
    <label>Source ou référence du document<input aria-label={'Source'+suffix} value={e.source} maxLength={300} placeholder="Organisme, titre, fichier, référence ou URL…" onChange={event=>patch(e.id,{source:event.target.value})}/></label>
    <label>Date de la source<input aria-label={'Date source'+suffix} type="date" max={tunisToday()} value={e.sourceOn??''} onChange={event=>patch(e.id,{sourceOn:event.target.value||null})}/></label>
    <label>Période observée · début<input aria-label={'Début de période'+suffix} type="date" max={tunisToday()} value={e.periodFrom??''} onChange={event=>patch(e.id,{periodFrom:event.target.value||null})}/></label>
    <label>Période observée · fin<input aria-label={'Fin de période'+suffix} type="date" max={tunisToday()} value={e.periodTo??''} onChange={event=>patch(e.id,{periodTo:event.target.value||null})}/></label>
    <label>Niveau géographique de la source<select aria-label={'Niveau géographique'+suffix} value={e.level} onChange={event=>{const level=event.target.value as TerritorialEvidence['level'];patch(e.id,{level,governorates:level==='COUNTRY'?[]:e.governorates.length?level==='DELEGATION'?e.governorates.slice(0,1):e.governorates:governorates.filter((g):g is TerritorialEvidence['governorates'][number]=>GOVERNORATES.some(v=>v===g)).slice(0,level==='DELEGATION'?1:24),territoryLabel:''})}}>{Object.entries(EVIDENCE_LEVELS).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
    {['DELEGATION','LOCAL_ZONE'].includes(e.level)&&<label>Nom exact de la délégation ou du secteur<input aria-label={'Territoire exact'+suffix} value={e.territoryLabel} maxLength={160} placeholder="Territoire réellement couvert par la source" onChange={event=>patch(e.id,{territoryLabel:event.target.value})}/></label>}
    {e.level!=='COUNTRY'&&<div className={styles.wide}><p>Gouvernorats couverts par cette référence</p>{e.level==='DELEGATION'?<select aria-label={'Gouvernorat'+suffix} value={e.governorates[0]??''} onChange={event=>patch(e.id,{governorates:event.target.value?[event.target.value as TerritorialEvidence['governorates'][number]]:[]})}><option value="">Choisir le gouvernorat de la délégation</option>{allowed.map(g=><option key={g} value={g}>{lieu.gouv(g)}</option>)}</select>:<div className={styles.territoryChoices}>{allowed.map(g=><label key={g}><input type="checkbox" aria-label={lieu.gouv(g)+suffix} checked={e.governorates.includes(g)} onChange={event=>patch(e.id,{governorates:event.target.checked?[...e.governorates,g]:e.governorates.filter(value=>value!==g)})}/>{lieu.gouv(g)}</label>)}</div>}</div>}
    <label>Valeur chiffrée · facultative<input aria-label={'Valeur'+suffix} type="number" min={0} max={1e12} step={e.kind==='REGISTERED_FLEET'?1:'any'} value={e.value??''} placeholder="Inconnue ou non applicable" onChange={event=>patch(e.id,{value:event.target.value===''?null:Number(event.target.value)})}/></label>
    <label>Unité<input aria-label={'Unité'+suffix} value={e.unit} maxLength={80} readOnly={e.kind==='REGISTERED_FLEET'} placeholder="Véhicules/jour, établissements, minutes observées…" onChange={event=>patch(e.id,{unit:event.target.value})}/></label>
    <label>Couverture du recensement<select aria-label={'Couverture'+suffix} value={e.coverage} onChange={event=>patch(e.id,{coverage:event.target.value as TerritorialEvidence['coverage']})}>{Object.entries(EVIDENCE_COVERAGE).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
    {e.kind==='SURVEY'&&<label>Nombre de répondants<input aria-label={'Répondants'+suffix} type="number" min={1} max={1e9} step={1} value={e.sampleSize??''} placeholder="Non renseigné" onChange={event=>patch(e.id,{sampleSize:event.target.value===''?null:Number(event.target.value)})}/></label>}
    <label className={styles.wide}>Méthode et population couverte<textarea aria-label={'Méthode'+suffix} rows={2} maxLength={700} value={e.methodology} placeholder="Lieux, créneaux, clientèles interrogées, protocole et méthode de mesure…" onChange={event=>patch(e.id,{methodology:event.target.value})}/></label>
    <label className={styles.wide}>Constat et intérêt pour l’étude<textarea aria-label={'Constat'+suffix} rows={2} maxLength={1200} value={e.finding} placeholder="Ce que cette source permet réellement d’établir…" onChange={event=>patch(e.id,{finding:event.target.value})}/></label>
    <label className={styles.wide}>Limites, contradictions et informations manquantes<textarea aria-label={'Limites'+suffix} rows={2} maxLength={1000} value={e.limitations} onChange={event=>patch(e.id,{limitations:event.target.value})}/></label>
   </fieldset>
   <p className={styles.evidenceFact}><strong>{evidenceTerritory(e,lieu.gouv)||'Territoire à préciser'}</strong>{' · '}{e.value===null?'Valeur non renseignée':`${e.value.toLocaleString('fr-FR')} ${e.unit}`}</p>
   {['DELEGATION','LOCAL_ZONE'].includes(e.level)&&<p className={styles.help}>Le nom du secteur doit correspondre à la source ; sa limite n’est pas encore vérifiée sur la carte.</p>}
   {outside.length>0&&<p role="alert" className={styles.studyWarning}>Source hors du cadrage actuel : {outside.join(' · ')}. Corrigez explicitement le cadrage ou la référence avant l’enregistrement.</p>}
   {warnings.length>0&&<ul className={styles.evidenceWarnings}>{warnings.map(w=><li key={w}>{w}</li>)}</ul>}
   {!disabled&&<Button size="sm" variant="ghost" onClick={()=>{if(window.confirm('Retirer cette référence du dossier ? Les versions déjà enregistrées restent dans l’historique.'))onChange(entries.filter(value=>value.id!==e.id))}}>Retirer cette référence</Button>}
  </details>
 })}
 <p className={styles.help}>{frozenMethod===null?'Cette version finalisée précède le carnet des références territoriales.':`Méthode documentaire ${frozenMethod??EVIDENCE_METHOD}`} · notes, calculs de demande et barème territorial restent un bloc distinct.</p>
 </div>
}
