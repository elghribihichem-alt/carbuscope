'use client'

import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { CalendarClock, Mail } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card,CardContent } from '@/components/ui/card'
import { REPORT_TEMPLATES, type ReportDefinition, type ReportPlan } from '@/lib/report-center'
import { nextReportRun, reportPlanInput, REPORT_TZ, type MailMode, type Program, type ProgramInput, type ProgramRun } from '@/lib/report-programming'

const endpoint='/api/reports/programming'
const days=['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche']
const when=(value:string)=>new Date(value).toLocaleString('fr-FR',{timeZone:REPORT_TZ,dateStyle:'medium',timeStyle:'short'})
const states={PENDING:'En attente',SENDING:'Transmission en cours',CAPTURED:'Capturé en recette',ACCEPTED:'Accepté par le service e-mail',FAILED:'Échec',SKIPPED:'Destinataire écarté'}
type Data={plans:Program[];members:{id:string;name:string;email:string}[];mode:MailMode|null;runs:ProgramRun[];canCreate:boolean;canUpdate:boolean}

async function api<T>(method:string,body?:unknown,signal?:AbortSignal):Promise<T>{
  const result=await fetch(endpoint,{method,signal,cache:'no-store',...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})})
  const data=await result.json()
  if(!result.ok)throw Error(data.error??'Programmation indisponible.')
  return data as T
}

export function ReportProgramming({definition,onDefinition,filters,legacy,eligible}:{definition:ReportDefinition;onDefinition:(value:ReportDefinition)=>void;filters:ReactNode;legacy:ReportPlan[];eligible:boolean}){
  const [data,setData]=useState<Data|null>(null),[name,setName]=useState(''),[members,setMembers]=useState<string[]>([]),[emails,setEmails]=useState('')
  const [timing,setTiming]=useState<ProgramInput['timing']>({frequency:'WEEKLY',day:1,time:'08:00'})
  const [editing,setEditing]=useState<Program|null>(null),[working,setWorking]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[retry,setRetry]=useState(0)
  useEffect(()=>{
    const controller=new AbortController()
    api<Data>('GET',undefined,controller.signal).then(result=>{if(!controller.signal.aborted)setData(result)}).catch(error=>{if(!controller.signal.aborted)setError(error.message)})
    return()=>controller.abort()
  },[retry])

  async function perform(method:string,body:unknown,notice:string){
    if(working)return
    setWorking(true);setError('');setMessage('')
    try{await api(method,body);setData(await api<Data>('GET'));setMessage(notice);return true}
    catch(error){setError(error instanceof Error?error.message:'Programmation indisponible.');return false}
    finally{setWorking(false)}
  }
  function reset(){setEditing(null);setName('');setMembers([]);setEmails('');setTiming({frequency:'WEEKLY',day:1,time:'08:00'})}
  function edit(plan:Program){
    setError('');setEditing(plan);setName(plan.name);setTiming(plan.timing);onDefinition(plan.definition)
    setMembers(plan.recipients.filter(r=>r.kind==='member').map(r=>r.value))
    setEmails(plan.recipients.filter(r=>r.kind==='external').map(r=>r.value).join('\n'))
  }
  async function save(event:FormEvent){
    event.preventDefault()
    const parsed=reportPlanInput.safeParse({name,definition,timing,recipients:[...members.map(value=>({kind:'member',value})),...emails.split(/[\s,;]+/).filter(Boolean).map(value=>({kind:'external',value}))]})
    if(!parsed.success){setError(parsed.error.issues[0]?.message??'Vérifiez la liste de destinataires.');return}
    const saved=await perform(editing?'PATCH':'POST',editing?{action:'save',id:editing.id,version:editing.version,input:parsed.data}:{action:'create',input:parsed.data},'Programmation enregistrée en pause.')
    if(saved)reset()
  }

  return <div className="space-y-4">
    <div className="rc-notice"><CalendarClock/><div><b>Diffusion programmée</b><p>{data?.mode==='live'?'Envoi par e-mail configuré. Activez les programmations à lancer.':data?.mode==='capture'?'Mode recette. Les courriels sont capturés dans le journal.':'Envoi réel en attente de configuration. Le bouton Tester produit un PDF et un courriel de recette dans ce module.'}</p></div></div>
    {error&&<p role="alert" className="rc-error">{error} {!data&&<Button size="sm" variant="outline" onClick={()=>{setError('');setRetry(value=>value+1)}}>Réessayer</Button>}</p>}
    {message&&<p role="status" className="rc-message">{message}</p>}
    {!data&&!error&&<p role="status" className="rc-note">Chargement des programmations…</p>}
    {data&&(editing?data.canUpdate:data.canCreate)&&<Card><CardContent className="rc-composer">
      <form className="grid gap-4" onSubmit={event=>void save(event)}>
        <h2>{editing?'Modifier la programmation':'Nouvelle programmation'}</h2>
        <label className="rc-field">Nom de la programmation<input value={name} required minLength={3} maxLength={120} onChange={event=>setName(event.target.value)}/></label>
        {filters}
        <div className="rc-form-grid">
          <label>Fréquence<select aria-label="Fréquence" value={timing.frequency} onChange={event=>setTiming({...timing,frequency:event.target.value as typeof timing.frequency,day:1})}><option value="WEEKLY">Hebdomadaire</option><option value="MONTHLY">Mensuelle</option></select></label>
          <label>Jour<select aria-label="Jour" value={timing.day} onChange={event=>setTiming({...timing,day:Number(event.target.value)})}>{(timing.frequency==='WEEKLY'?days:Array.from({length:31},(_,index)=>String(index+1))).map((day,index)=><option key={day} value={index+1}>{day}</option>)}</select></label>
          <label>Heure de Tunis<input type="time" value={timing.time} required onChange={event=>setTiming({...timing,time:event.target.value})}/></label>
        </div>
        {timing.time&&<p className="rc-note">Première échéance si activée aujourd’hui · {when(nextReportRun(timing,new Date()))}. {definition.template==='WATCH'?'Sept jours précédents pour un rapport hebdomadaire. Mois civil précédent pour un rapport mensuel.':'Photographie du réseau à chaque échéance.'}</p>}
        <fieldset className="grid gap-2 rounded-md border p-3"><legend className="px-1 text-sm font-medium">Destinataires internes</legend>
          <div className="grid max-h-48 gap-2 overflow-y-auto text-xs sm:grid-cols-2">{data.members.map(member=><label key={member.id} className="flex items-center gap-2 break-all">
            <input type="checkbox" checked={members.includes(member.id)} onChange={event=>setMembers(previous=>event.target.checked?[...previous,member.id]:previous.filter(id=>id!==member.id))}/><span>{member.name}<br/><span className="text-muted-foreground">{member.email}</span></span></label>)}</div>
        </fieldset>
        <label className="grid gap-1 text-sm">Adresses externes<textarea aria-label="Adresses externes" className="min-h-20 rounded-md border bg-background p-2 text-sm" value={emails} onChange={event=>setEmails(event.target.value)} placeholder="Une adresse par ligne" /></label>
        <p className="rc-note">Chaque adresse externe reçoit un lien distinct, valable sept jours. Les comptes internes doivent avoir accès à la source et au périmètre du rapport.</p>
        <div className="rc-actions"><Button type="submit" disabled={working||!eligible}>{editing?'Enregistrer les modifications':'Enregistrer la programmation'}</Button>{editing&&<Button type="button" variant="ghost" onClick={reset}>Annuler</Button>}</div>
      </form>
    </CardContent></Card>}
    {data?.plans.map(plan=><Card key={plan.id}><CardContent className="grid gap-2 p-4">
      <div><b>{plan.name}</b><p className="rc-note">{REPORT_TEMPLATES[plan.definition.template]} · {plan.recipients.length} destinataire(s) · {plan.activeMode==='capture'?'Active en recette':plan.activeMode?'Active':'En pause'}</p>
        {plan.nextAt&&<p className="rc-note">Prochaine échéance · {when(plan.nextAt)}</p>}</div>
      <div className="rc-actions">
        {data.canUpdate&&<><Button size="sm" variant="outline" disabled={working} onClick={()=>edit(plan)}>Modifier</Button><Button size="sm" variant="outline" disabled={working||!plan.activeMode&&!data.mode} onClick={()=>void perform('PATCH',{action:'toggle',id:plan.id,version:plan.version,active:!plan.activeMode},plan.activeMode?'Programmation en pause.':'Programmation activée.')}>{plan.activeMode?'Mettre en pause':data.mode==='capture'?'Activer en recette':'Activer'}</Button></>}
        {data.canCreate&&<Button size="sm" variant="outline" disabled={working} onClick={()=>void perform('POST',{action:'test',id:plan.id},'Courriel de recette capturé pour votre adresse.')}><Mail aria-hidden/>Tester sur mon adresse</Button>}
      </div>
      {data.runs.filter(run=>run.planId===plan.id).map(run=><details key={run.id} className="rounded-md border p-2 text-xs">
        <summary className="cursor-pointer">{run.mode==='test'?'Recette manuelle':run.mode==='capture'?'Échéance en recette':'Échéance'} · {when(run.dueAt)}{run.ready?' · En cours ou en reprise':''}</summary>
        {run.error&&<p className="rc-error">{run.error}</p>}
        <ul className="mt-2 space-y-1">{run.deliveries.map(delivery=><li key={delivery.key}>{delivery.email||'Compte indisponible'} · {states[delivery.status]}{delivery.message&&<p className="whitespace-pre-line text-muted-foreground">{delivery.message}</p>}</li>)}</ul>
        {run.deliveries.some(delivery=>delivery.status==='CAPTURED'||delivery.status==='ACCEPTED')&&<a className="mt-2 inline-block font-medium underline" href={`/api/reports/center?download=${run.reportId}&format=pdf`}>Télécharger le PDF généré</a>}
      </details>)}
    </CardContent></Card>)}
    {data&&!data.plans.length&&<p className="rc-note">Aucune programmation avec destinataires enregistrée.</p>}
    {!!legacy.length&&<details className="rc-legacy"><summary>Anciennes configurations · {legacy.length}</summary><ul>{legacy.map(plan=><li key={plan.id}>{plan.name} · configuration historique sans destinataires</li>)}</ul></details>}
  </div>
}
