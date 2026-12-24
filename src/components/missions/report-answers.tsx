'use client'
import type {VisitReport} from '@/lib/missions-v2/report-contract'
export function ReportAnswers({report}:{report:VisitReport}){
 return <dl className="bb-report-answers">{report.template.questions.map(q=>{
  const answer=report.answers.find(a=>a.questionId===q.id),result=answer?.result
  const text=!result?'Non renseigné':result.kind==='RATING'?`${result.value} / 10`:result.kind==='CHOICE'?q.choiceLabels?.[result.value]??result.value:result.kind==='NUMBER'?`${result.value.toLocaleString('fr-FR')}${q.unit?' '+q.unit:''}`:result.kind==='DATETIME'?result.value.replace('T',' · '):result.kind==='TEXT'?result.value:result.kind==='NOT_OBSERVED'?'Non observé':'Non applicable'
  return <div key={q.id}><dt>{q.label}</dt><dd><strong>{text}</strong>{answer?.comment&&<p>{answer.comment}</p>}</dd></div>
 })}</dl>
}
