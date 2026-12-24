import fs from 'node:fs'
import ts from 'typescript'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const unit = { exports: {} }
const compiled = ts.transpileModule(fs.readFileSync('src/lib/louage-playback.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
new Function('exports', compiled)(unit.exports)
const { buildPlaybackPlan, reversePlaybackPlan, samplePlayback, playbackDistance, turnPlaybackBearing } = unit.exports
assert.equal(turnPlaybackBearing(719,1),721)
assert.equal(turnPlaybackBearing(-719,359),-721)
for (const current of [-1440,-1000,-360,0,360,1000,1440]) for (const target of [0,1,90,179,270,359]) {
  const result=turnPlaybackBearing(current,target)
  assert(Math.abs(result-current)<=180)
  assert.equal(((result%360)+360)%360,target)
}
const feature = coordinates => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })
const collection = features => ({ type: 'FeatureCollection', features })
const a = [10,35], b = [10.001,35], c = [10.002,35], d = [10.003,35]
const shuffled = collection([feature([d,c]), feature([b,a]), feature([b,c])])
const simple = buildPlaybackPlan(shuffled,a,d)
assert.equal(simple.gaps,0)
assert.deepEqual(samplePlayback(simple,0).position,a)
assert.deepEqual(samplePlayback(simple,simple.duration).position,d)
assert.equal(samplePlayback(simple,simple.duration).finished,true)
assert(Math.abs(simple.duration-75)<1e-8)
const disconnected = buildPlaybackPlan(collection([feature([a,b]),feature([c,d])]),a,d)
assert.equal(disconnected.gaps,1)
const gap = disconnected.steps.find(step=>step.gap)
const duringGap = samplePlayback(disconnected,(gap.start+gap.end)/2)
assert.equal(duringGap.position,null,'No car position may be interpolated across missing geometry')
assert.equal(duringGap.gap,true)
assert.equal(duringGap.sourceMetres,gap.beforeMetres,'Missing geometry must not inflate the supplied distance')
assert(Math.abs(disconnected.sourceMetres-playbackDistance(a,b)-playbackDistance(c,d))<1e-6)
const reverse=reversePlaybackPlan(disconnected)
assert.deepEqual(samplePlayback(reverse,0).position,d)
assert.deepEqual(samplePlayback(reverse,reverse.duration).position,a)
assert.equal(reverse.sourceMetres,disconnected.sourceMetres)
assert(Math.abs(reverse.duration-disconnected.duration)<1e-8)
assert.deepEqual(samplePlayback(simple,-10).position,a)
assert.deepEqual(samplePlayback(simple,NaN).position,a)
assert.deepEqual(samplePlayback(simple,999).position,d)
assert.throws(()=>buildPlaybackPlan(collection([feature([a,b]),feature([[10.8,35],[10.9,35]])]),a,[10.9,35]),/trop éloignées/)
assert.throws(()=>buildPlaybackPlan(collection([]),a,d),/court/)
const bytes=fs.readFileSync('public/maps/louages/kairsou.geojson')
const manifest=JSON.parse(fs.readFileSync('src/data/louages/kairouan-sousse.json','utf8'))
assert.equal(createHash('sha256').update(bytes).digest('hex'),manifest.sha256)
const actual=buildPlaybackPlan(JSON.parse(bytes),[10.636622,35.809485],[10.088357,35.679157])
assert(actual.sourceMetres>40000&&actual.sourceMetres<manifest.inspection.geometryKm*1000)
assert(actual.gaps>0)
for (const step of actual.steps.filter(step=>step.gap)) assert.equal(samplePlayback(actual,(step.start+step.end)/2).position,null)
assert.equal(actual.steps.filter(step=>step.gap).length,actual.gaps)
assert(samplePlayback(actual,0).position[0]>samplePlayback(actual,actual.duration).position[0])
console.log(JSON.stringify({checks:'Shuffled and reversed geometries, explicit gaps, no off-road interpolation, endpoints, reverse, invalid inputs and immutable pilot source',sourceMetres:actual.sourceMetres,gaps:actual.gaps,gapMetres:actual.gapMetres,duration:actual.duration,startOffsetMetres:actual.startOffsetMetres,endOffsetMetres:actual.endOffsetMetres,steps:actual.steps.length}))
