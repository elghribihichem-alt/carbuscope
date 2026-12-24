import type { Observation, QuestionRule } from './contracts'
export function answerInputValue(answer:Observation|undefined):string {
 if(!answer)return ''
 return 'value'in answer.result?String(answer.result.value):answer.result.kind
}
export function answerFromInput(question:QuestionRule,value:string,comment=''):Observation|null {
 if(value==='')return null
 const result:Observation['result']=value==='NOT_OBSERVED'&&question.allowNotObserved?{kind:'NOT_OBSERVED'}:value==='NOT_APPLICABLE'&&question.allowNotApplicable?{kind:'NOT_APPLICABLE'}
  :question.kind==='NUMBER'?{kind:'NUMBER',value:Number(value)}:question.kind==='DATETIME'?{kind:'DATETIME',value}:question.kind==='TEXT'?{kind:'TEXT',value}
  :question.kind==='RATING'?{kind:'RATING',value:Number(value)}:{kind:'CHOICE',value}
 return {questionId:question.id,result,comment}
}
