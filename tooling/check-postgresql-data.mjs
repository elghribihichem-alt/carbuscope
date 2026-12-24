import assert from 'node:assert/strict'
import { timestamp, sqlValue, sourceRow, fingerprint, orderedModels } from './lib/postgresql-data.mjs'

assert.equal(timestamp('2026-10-20 14:22:01'), Date.UTC(2026, 9, 20, 14, 22, 1))
assert.equal(timestamp(1792506121123), 1792506121123)
assert.equal(sqlValue({ type: 'String' }, "L'été à Béja \\ test"), "'L''été à Béja \\ test'")
assert.equal(sqlValue({ type: 'Boolean' }, 0), 'FALSE')
assert.throws(() => sqlValue({ type: 'Boolean' }, 2))
assert.throws(() => sqlValue({ type: 'DateTime' }, 'not-a-date'))
const model = { name: 'Example', fields: [{ name: 'json', kind: 'scalar', type: 'Json' }] }
const sqlNull = sourceRow(model, { json: null })
const jsonNull = sourceRow(model, { json: 'null' })
assert.notEqual(fingerprint([sqlNull]), fingerprint([jsonNull]))
assert.equal(fingerprint([{ value: { b: 2, a: ['é', 1] } }]), fingerprint([{ value: { a: ['é', 1], b: 2 } }]))
assert.notEqual(fingerprint([{ value: [1, 2] }]), fingerprint([{ value: [2, 1] }]))
const parent = { name: 'Parent', fields: [] }, child = { name: 'Child', fields: [{ kind: 'object', type: 'Parent', relationFromFields: ['parentId'] }] }
assert.deepEqual(orderedModels([child, parent]).map(model => model.name), ['Parent', 'Child'])
assert.throws(() => orderedModels([{ name: 'A', fields: [{ kind: 'object', type: 'B', relationFromFields: ['b'] }] }, { name: 'B', fields: [{ kind: 'object', type: 'A', relationFromFields: ['a'] }] }]))
console.log('Conversions vérifiées : UTC/millisecondes, texte Unicode, booléens, NULL SQL distinct de null JSON, empreintes et ordre des relations.')
