import assert from 'node:assert/strict'
import {assessmentSchema,classify,classificationConfigSchema,DEFAULT_CLASSIFICATION} from '../src/lib/station-classification'
const assessment=(n:number)=>({scores:{terrain:n,experience:n,services:n,potential:n},evidence:'Constat documenté de recette.',observedAt:'2026-01-01'})
for(const [score,category] of [[100,'A'],[80,'A'],[79.9,'B'],[65,'B'],[64.9,'C'],[50,'C'],[49.9,'D'],[0,'D']] as const)assert.deepEqual(classify(assessment(score),DEFAULT_CLASSIFICATION),{score,category})
assert.equal(classify({...assessment(0),scores:{terrain:100,experience:0,services:0,potential:0}},DEFAULT_CLASSIFICATION).score,35)
assert.equal(classificationConfigSchema.safeParse({...DEFAULT_CLASSIFICATION,weights:{terrain:100,experience:1,services:0,potential:0}}).success,false)
assert.equal(classificationConfigSchema.safeParse({...DEFAULT_CLASSIFICATION,thresholds:{A:60,B:65,C:50}}).success,false)
assert.equal(assessmentSchema.safeParse({...assessment(50),scores:{terrain:50}}).success,false)
assert.equal(assessmentSchema.safeParse({...assessment(50),observedAt:'2026-02-30'}).success,false)
assert.equal(assessmentSchema.safeParse({...assessment(50),observedAt:'2099-01-01'}).success,false)
assert.equal(assessmentSchema.safeParse({...assessment(50),evidence:''}).success,false)
console.log('Classement : seuils A/B/C/D, pondérations, note zéro, évaluations incomplètes, date et justification vérifiés.')
