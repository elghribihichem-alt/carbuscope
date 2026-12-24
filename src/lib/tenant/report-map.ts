import type { Polygon, Position } from 'geojson'
import { administrativeBoundaries, districtBoundaries } from '@/lib/administrative-reference'
import type { AdministrativeBoundaries } from '@/lib/administrative-contract'
import type { ReportDefinition } from '@/lib/report-center'
import { REPORT_MAP_H, REPORT_MAP_W, type ReportMap, type ReportRing } from '@/lib/report-visuals'
import { pointInPolygon } from '@/lib/geo'
import { locatableStation } from '@/lib/radar-territories'
import { stationFieldKnown } from '@/lib/station-source'
import { unqualifiedHubPosition } from '@/lib/hub-simulation'
import type { StationDTO } from '@/lib/types'
import { type District } from './districts'
import { cleGouvernorat } from '@/lib/territoire/gouvernorats'
import { nomsEnseigne } from '@/lib/territoire/referentiel'

type Feature = AdministrativeBoundaries['collection']['features'][number]
const polygonsOf = (feature:Feature):Position[][][] => {
  const geometry=feature.geometry as Feature['geometry']|Polygon
  return geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates
}
const ringsOf = (feature: Feature) => polygonsOf(feature).flat()

function toMap(title: string, features: Feature[], selected: (area: Feature) => boolean, stations: StationDTO[], brand: string, noms?: ReadonlyMap<string, string>): ReportMap | null {
  const focus = features.filter(selected)
  if (!focus.length) return null
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity
  for (const [lng,lat] of focus.flatMap(ringsOf).flat()) {
    west = Math.min(west,lng); east = Math.max(east,lng); south = Math.min(south,lat); north = Math.max(north,lat)
  }
  if (east <= west || north <= south) return null
  const aspect = Math.cos((south + north) * Math.PI / 360)
  const scale = Math.min((REPORT_MAP_W - 10) / ((east - west) * aspect), (REPORT_MAP_H - 10) / (north - south))
  const project = ([lng,lat]: Position): [number,number] => [REPORT_MAP_W / 2 + (lng - (west + east) / 2) * aspect * scale, REPORT_MAP_H / 2 + ((south + north) / 2 - lat) * scale]
    .map(value => Math.round(value * 10) / 10) as [number,number]
  const areas = focus.map(feature => {
    const rings = ringsOf(feature).map(ring => {
      const reduced: ReportRing = []
      for (const item of ring) {
        const point = project(item), last = reduced.at(-1)
        if (!last || Math.hypot(last[0] - point[0], last[1] - point[1]) >= 0.25) reduced.push(point)
      }
      return reduced
    }).filter(ring => ring.length >= 3)
    const labelRing = [...rings].sort((a,b)=>b.length-a.length)[0]
    const labelAt = labelRing?.reduce(([x,y],[px,py])=>[x+px/labelRing.length,y+py/labelRing.length] as [number,number],[0,0] as [number,number])
    const label = labelAt?.map(value=>Math.round(value*10)/10) as [number,number]|undefined
    return { label:noms?.get(feature.properties.code)??feature.properties.name,rings,labelAt:label }
  })
  const points = stations.flatMap(station => {
    if (!locatableStation(station) || !stationFieldKnown(station,'lat') || !stationFieldKnown(station,'lng') || unqualifiedHubPosition(station.source)) return []
    const {lat,lng} = station
    if (lat < south || lat > north || lng < west || lng > east) return []
    const inside=focus.some(feature=>polygonsOf(feature).some(([outer,...holes])=>
      pointInPolygon(lng,lat,outer as [number,number][])&&!holes.some(hole=>pointInPolygon(lng,lat,hole as [number,number][]))))
    if(!inside)return []
    const [x,y] = project([lng,lat])
    return [{ x, y, own: station.brandSlug === brand }]
  })
  return { title, areas, points, omitted: stations.length - points.length }
}

export async function reportMaps(definition: ReportDefinition, districts: District[], allowedGovernors: string[], stations: StationDTO[], brand: string, tenantId: string | null = null) {
  const allowed = new Set(allowedGovernors.map(cleGouvernorat))
  const permitted = (name: string) => allowed.has(cleGouvernorat(name))
  const scoped = districts.map(district => ({ ...district, gouvernorats: district.gouvernorats.filter(permitted) })).filter(district => district.gouvernorats.length)
  const district = scoped.find(area => area.id === definition.district || area.gouvernorats.some(name => cleGouvernorat(name) === cleGouvernorat(definition.governorate)))
  const governors = definition.governorate !== 'all' ? [definition.governorate] : district?.gouvernorats ?? allowedGovernors
  const display = new Set(governors.map(cleGouvernorat))
  const [districtsMap, governorsMap, { noms }] = await Promise.all([districtBoundaries(scoped), administrativeBoundaries('governorate'), nomsEnseigne(tenantId)])
  if (!governorsMap.dataset || districtsMap.dataset?.version !== governorsMap.dataset.version) return { boundary: null, maps: [] }
  const maps = [
    toMap('Découpage en districts', districtsMap.collection.features, feature => !district || feature.properties.code === district.id, stations, brand),
    toMap('Découpage en gouvernorats', governorsMap.collection.features, feature => permitted(feature.properties.code) && display.has(cleGouvernorat(feature.properties.code)), stations, brand, noms),
  ].filter((map): map is ReportMap => map !== null)
  return { boundary: governorsMap.dataset, maps }
}
