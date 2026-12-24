import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { test } from 'node:test'

const source = fs.readFileSync('src/lib/station-permissions.ts', 'utf8')
const compiled = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS}}).outputText
const policyScope={exports:{}}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/tenant/matrix-policy.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,policyScope)
const scope = {exports: {},require(name){assert.equal(name,'./tenant/matrix-policy');return policyScope.exports}}
vm.runInNewContext(compiled, scope)
const {canManageStation, canReadStationHistory} = scope.exports

test('La Matrice remplace le rôle historique et distingue création et modification',()=>{
 const matrix={enabled:true,isOwner:false,disabledModules:[],permissions:{stations:['read','create']}}
 const actor={role:'VIEWER',brandSlug:'agil',tenantId:'tenant-agil',matrix}
 assert.equal(canManageStation(actor,'shell','create'),true)
 assert.equal(canManageStation(actor,'shell','update'),false)
 assert.equal(canManageStation({...actor,matrix:{...matrix,enabled:false}},'agil','create'),false)
})

test('Les rôles réseau personnalisent uniquement leur copie privée', () => {
  for (const role of ['ADMIN', 'NETWORK', 'DG', 'VIEWER', 'COMMERCIAL', 'EXPANSION']) {
    const actor = {role, brandSlug: 'agil',tenantId:'tenant-agil'}
    assert.equal(canManageStation(actor, 'shell'), ['ADMIN', 'NETWORK', 'DG'].includes(role))
    assert.equal(canManageStation(actor, null), ['ADMIN', 'NETWORK', 'DG'].includes(role))
    assert.equal(canManageStation(actor, 'agil'), ['ADMIN', 'NETWORK', 'DG'].includes(role))
  }
})
test('Comptes absents, sans tenant ou de rôle inconnu : pas de gestion', () => {
  for (const actor of [null, undefined, {role:'ADMIN',brandSlug:null}, {role:'UNKNOWN',brandSlug:'agil'}]) {
    assert.equal(canManageStation(actor, 'agil'), false)
  }
})
test('La plateforme conserve son périmètre national explicite', () => {
  const actor = {role:'SUPER_ADMIN',brandSlug:null}
  assert.equal(canManageStation(actor, 'agil'), true)
  assert.equal(canManageStation(actor, null), true)
})
test('Historique interne limité au tenant ou à la plateforme', () => {
  assert.equal(canReadStationHistory(null, 'agil'), false)
  assert.equal(canReadStationHistory({role:'VIEWER',brandSlug:'agil',tenantId:'tenant-agil'}, 'agil'), true)
  assert.equal(canReadStationHistory({role:'ADMIN',brandSlug:'agil',tenantId:'tenant-agil'}, 'shell'), true)
  assert.equal(canReadStationHistory({role:'SUPER_ADMIN',brandSlug:null}, 'shell'), true)
})

