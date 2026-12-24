'use client'
import type {MissionQuestion} from '@/lib/missions-v2/templates'
import '@/styles/black-baril-surveys.css'
export function ObservationInput({question:q,value,onChange}:{question:MissionQuestion;value:string;onChange:(value:string)=>void}){
 const entry=q.kind==='NUMBER'||q.kind==='TEXT'||q.kind==='DATETIME',exception=value==='NOT_OBSERVED'&&q.allowNotObserved||value==='NOT_APPLICABLE'&&q.allowNotApplicable
 if(!entry)return <select aria-required={q.required} aria-label={q.label} value={value} onChange={event=>onChange(event.target.value)}><option value="">Choisir une réponse</option>{q.kind==='RATING'?Array.from({length:10},(_,i)=><option key={i} value={i+1}>{i+1} / 10</option>):q.choices?.map(choice=><option key={choice} value={choice}>{q.choiceLabels?.[choice]??choice}</option>)}{q.allowNotObserved&&<option value="NOT_OBSERVED">Non observé</option>}{q.allowNotApplicable&&<option value="NOT_APPLICABLE">Non applicable</option>}</select>
 return <span className="bb-quantitative-input">
  {(q.allowNotObserved||q.allowNotApplicable)&&<select aria-label={'État de saisie — '+q.label} value={exception?value:'VALUE'} onChange={event=>onChange(event.target.value==='VALUE'?'':event.target.value)}><option value="VALUE">Valeur relevée</option>{q.allowNotObserved&&<option value="NOT_OBSERVED">Non observé</option>}{q.allowNotApplicable&&<option value="NOT_APPLICABLE">Non applicable</option>}</select>}
  {!exception&&<input type={q.kind==='NUMBER'?'number':q.kind==='DATETIME'?'datetime-local':'text'} aria-label={q.label} aria-required={q.required} value={value} min={q.kind==='NUMBER'?q.min??0:undefined} max={q.kind==='NUMBER'?q.max:undefined} step={q.kind==='NUMBER'?q.integer?1:'any':undefined} maxLength={q.kind==='TEXT'?300:undefined} onChange={event=>onChange(event.target.value)}/>}
  {q.unit&&<small>{q.unit}</small>}
 </span>
}
