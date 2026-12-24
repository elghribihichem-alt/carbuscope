'use client'
import {useEffect,useState} from 'react'
import {useAppStore} from '@/store/app-store'
import {allows} from '@/lib/tenant/matrix-policy'
import {Button} from '@/components/ui/button'
import {Textarea} from '@/components/ui/textarea'
export function RoadReferenceSettings(){
 const session=useAppStore(s=>s.session),canEdit=Boolean(session?.tenantId&&session.role!=='SUPER_ADMIN'&&allows(session.matrix,'settings','manage'))
 const [version,setVersion]=useState<number|null>(null),[draft,setDraft]=useState(''),[notice,setNotice]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 useEffect(()=>{const ctrl=new AbortController();fetch('/api/tenant/road-references',{signal:ctrl.signal}).then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.error);setVersion(data.version);setDraft(data.references.join('\n'))}).catch(e=>{if(e.name!=='AbortError')setError(e.message)});return()=>ctrl.abort()},[])
 async function save(){setBusy(true);setError('');setNotice('');try{const r=await fetch('/api/tenant/road-references',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({version,references:draft.split(/[\s,;]+/).filter(Boolean)})});const data=await r.json();if(!r.ok)throw Error(data.error);setVersion(v=>(v??0)+1);setNotice('Référentiel routier enregistré et historisé pour votre enseigne.')}catch(e){setError(e instanceof Error?e.message:'Enregistrement impossible.')}finally{setBusy(false)}}
 return <section className="bb-module-data-panel rounded-lg border bg-background p-5 space-y-4"><h2 className="font-semibold">Axes routiers de travail</h2><p className="text-sm text-muted-foreground">Sélection ciblée des références utiles au réseau, sans inventaire exhaustif ni équivalence automatique entre codes. Ajouter un axe ne rattache aucune station automatiquement.</p><label className="block text-sm">Une référence par ligne (A1, RN3, GP2…)<Textarea aria-label="Références des axes routiers" className="mt-2 max-w-lg font-mono" rows={9} value={draft} disabled={!canEdit||busy||version===null} onChange={e=>setDraft(e.target.value)}/></label>{error&&<p role="alert" className="text-sm text-red-600">{error}</p>}{notice&&<p role="status" className="text-sm">{notice}</p>}{canEdit?<Button onClick={()=>void save()} disabled={busy||version===null}>Enregistrer le référentiel routier</Button>:<p className="text-sm text-muted-foreground">Consultation. Le droit « Paramètres · Administrer » permet la modification.</p>}</section>
}
