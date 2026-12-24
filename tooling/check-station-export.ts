import assert from 'node:assert/strict'
import * as XLSX from 'xlsx'
import {buildStationsCsv,stationExportRows,exportCell} from '../src/components/stations/station-utils'
import type {StationDTO} from '../src/lib/types'
const station:StationDTO={id:'test',code:'TN-TEST',name:'=SUM(1,2); "source"\nLigne suivante',brandId:'brand',brandSlug:'agil',brandName:'Agil',brandColor:'#000',gouvernorat:'Tunis',delegation:'Tunis',address:'Adresse; avec séparateur',lat:36.8,lng:10.18,status:'ACTIVE',traffic:1234,open24:true,open7j:false,rating:0,reviewsCount:0,photoUrl:null,lastVerified:'2026-10-20T00:00:00Z',verifiedBy:'Équipe',services:['lavage'],classification:null}
const csv=buildStationsCsv([station]),parsed=XLSX.read(csv,{type:'string',FS:';',raw:true}),rows=XLSX.utils.sheet_to_json<Record<string,unknown>>(parsed.Sheets[parsed.SheetNames[0]])
assert.equal(rows.length,1);assert.equal(rows[0].Nom,"'"+station.name);assert.equal(rows[0].Adresse,station.address);assert.equal(rows[0].Enseigne,'Agil');assert.equal(rows[0]['Catégorie'],'Non évaluée')
assert.equal(exportCell('\t@fonction'),"'\t@fonction");assert.equal(exportCell(-12),'-12');assert.equal(stationExportRows([station])[1][8],1234)
const classified={...station,classification:{category:'B' as const,score:72.5,assessedAt:'2026-10-20',assessedBy:'Équipe',configVersion:1}}
assert.ok(buildStationsCsv([classified]).includes(';B;72.5;2026-10-20'))
console.log('Exports stations : CSV relu avec guillemets, séparateurs et retours de ligne ; formules neutralisées, nombres et classement conservés.')
