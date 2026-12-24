'use client'

import { Fragment, useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { BrandLogo } from '@/components/shell/brand-logo'
import { Button } from '@/components/ui/button'
import { memeCote, placeSurRoute } from '@/lib/cote-route'
import { telechargerCsv } from '@/lib/csv'
import { casseNomStation } from '@/lib/libelles-station'
import { libelleDistance } from '@/lib/proximite-stations'
import type { Point } from '@/lib/stations-carte'
import { analyserSerrees, direLieu, SEUIL_DEPART_M, SEUILS_M, serreesCsv, type GroupeSerre } from '@/lib/stations-serrees'
import type { StationDTO } from '@/lib/types'
import styles from './competition.module.css'

const SerreesMap = dynamic(() => import('./serrees-map'), { ssr: false, loading: () => <p role="status" className={styles.notice}>Chargement de la carte…</p> })
const MiniMap = dynamic(() => import('@/components/stations/station-mini-map'), { ssr: false, loading: () => <p>Chargement du plan…</p> })
const n = (v: number, d = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: d })
const part = (a: number, b: number) => b ? `${n(a * 100 / b)} %` : '—'
const parPage = 20

/** Groupes de stations voisines. `stations` : le territoire filtré ; `toutes` : les mêmes filtres sans limite de territoire. */
export function StationsSerrees({ stations, toutes, territoire, ancre, ancreNom, exporter, ouvrir }: {
  stations: StationDTO[]; toutes: StationDTO[]; territoire: string; ancre: string; ancreNom: string; exporter: boolean; ouvrir: (id: string) => void
}) {
  const [seuil, setSeuil] = useState<number>(SEUIL_DEPART_M), [lecture, setLecture] = useState<'' | 'TROIS' | 'ANCRE'>(''), [ouvert, setOuvert] = useState<string | null>(null), [page, setPage] = useState(0)
  const analyse = useMemo(() => analyserSerrees(toutes, seuil, new Set(stations.map(s => s.id))), [toutes, stations, seuil])
  const groupes = useMemo(() => analyse.groupes.filter(g => lecture === 'TROIS' ? g.enseignes.length >= 3 : lecture === 'ANCRE' ? g.enseignes.some(e => e.slug === ancre) : true), [analyse, lecture, ancre])
  const pages = Math.max(1, Math.ceil(groupes.length / parPage)), p = Math.min(page, pages - 1), mienne = analyse.parEnseigne.find(e => e.slug === ancre)
  const changer = (action: () => void) => { action(); setPage(0); setOuvert(null) }
  const montrer = (cle: string) => { const i = groupes.findIndex(g => g.cle === cle); setPage(Math.floor(i / parPage)); setOuvert(cle) }

  return <>
    <div className={styles.tableTools}><div><h2>Stations serrées</h2><p className={styles.help}>Des stations voisines de proche en proche, toutes enseignes retenues, même quand leur route n’est pas connue. Des distances, pas des infractions : ni les dates d’ouverture ni le règlement de chaque commune ne sont connus.</p></div>
      <label>Voisine à moins de<select value={seuil} onChange={e => changer(() => setSeuil(Number(e.target.value)))}>{SEUILS_M.map(s => <option key={s} value={s}>{s} m{s === 200 ? ' · repère d’urbanisme' : ''}</option>)}</select></label>
      <label>Groupes<select value={lecture} onChange={e => changer(() => setLecture(e.target.value as typeof lecture))}><option value="">Tous ({n(analyse.groupes.length)})</option><option value="TROIS">Trois enseignes ou plus ({n(analyse.troisEnseignes)})</option><option value="ANCRE">Avec {ancreNom} ({n(analyse.groupes.filter(g => g.enseignes.some(e => e.slug === ancre)).length)})</option></select></label>
      {exporter && <Button variant="outline" size="sm" disabled={!groupes.length} onClick={() => telechargerCsv(serreesCsv({ ...analyse, groupes }), `black-baril-stations-serrees-${seuil}m.csv`)}><Download aria-hidden />Exporter les groupes</Button>}</div>
    <div className={styles.metrics}>
      <Chiffre label="Stations serrées" valeur={n(analyse.serrees)} aide={`${part(analyse.serrees, analyse.mesurees)} des ${n(analyse.mesurees)} stations à position sûre`} />
      <Chiffre label="Groupes" valeur={n(analyse.groupes.length)} aide={analyse.groupes[0] ? `Le plus grand : ${analyse.groupes[0].stations.length} stations, ${direLieu(analyse.groupes[0])}` : 'Aucun à cette distance'} />
      <Chiffre label="Trois enseignes ou plus" valeur={n(analyse.troisEnseignes)} aide="Groupes où au moins trois enseignes se suivent" />
      <Chiffre label={`Stations ${ancreNom} serrées`} valeur={mienne ? n(mienne.serrees) : '—'} aide={mienne ? `${part(mienne.serrees, mienne.total)} de ses ${n(mienne.total)} stations à position sûre` : 'Aucune station à position sûre'} />
    </div>
    <div className={styles.parEnseigne} aria-label="Part des stations serrées par enseigne">{analyse.parEnseigne.map(e => <span key={e.slug}><BrandLogo slug={e.slug} name={e.nom} decorative />{e.nom} : {n(e.serrees)} sur {n(e.total)}, {part(e.serrees, e.total)}</span>)}</div>
    <div className={styles.serreesCarte}><SerreesMap groupes={groupes} ouvert={ouvert} cadrage={territoire} onGroupe={montrer} /></div>
    <p className={styles.help}>Un rond par groupe, plus grand quand il y a plus de stations. Rouge : trois enseignes ou plus.</p>
    <div className={styles.scroll}><table className={styles.table}><thead><tr><th aria-label="Développer" /><th>Lieu</th><th>Stations</th><th>Enseignes</th><th>D’un bout à l’autre</th><th>Les deux plus proches</th><th>Route commune</th></tr></thead><tbody>
      {groupes.slice(p * parPage, (p + 1) * parPage).map(g => <Fragment key={g.cle}><tr data-expanded={ouvert === g.cle}>
        <td><button className={styles.chevron} aria-label={`${ouvert === g.cle ? 'Replier' : 'Développer'} ${direLieu(g)}`} aria-expanded={ouvert === g.cle} onClick={() => setOuvert(ouvert === g.cle ? null : g.cle)}><ChevronRight className={ouvert === g.cle ? styles.rotated : ''} aria-hidden /></button></td>
        <td>{g.gouvernorat}<small>{g.delegation || 'Délégation à établir'}</small></td><td className={styles.nombre}>{g.stations.length}</td>
        <td><span className={styles.parEnseigne}>{g.enseignes.map(e => <span key={e.slug} title={`${e.nom} : ${e.nombre}`}><BrandLogo slug={e.slug} name={e.nom} decorative />{e.nombre}</span>)}</span></td>
        <td>{libelleDistance(g.etendueKm)}</td><td>{libelleDistance(g.ecartMinKm)}</td><td>{g.axe ?? <small>Non établie</small>}</td>
      </tr>{ouvert === g.cle && <tr className={styles.nested}><td colSpan={7}><Detail groupe={g} ancre={ancre} ouvrir={ouvrir} /></td></tr>}</Fragment>)}
    </tbody></table>{!groupes.length && <p className={styles.notice}>Aucun groupe à cette distance dans la sélection.</p>}</div>
    <div className={styles.pagination}><span>{n(groupes.length)} groupes · page {p + 1} / {pages}</span><Button variant="outline" size="sm" disabled={p === 0} onClick={() => setPage(p - 1)} aria-label="Page précédente"><ChevronLeft /></Button><Button variant="outline" size="sm" disabled={p + 1 >= pages} onClick={() => setPage(p + 1)} aria-label="Page suivante"><ChevronRight /></Button></div>
    <p className={styles.help}>Distances à vol d’oiseau. Les stations fermées, en projet ou à position à relever ne comptent pas : les vrais nombres sont donc au moins ceux-ci.</p>
  </>
}

const Chiffre = ({ label, valeur, aide }: { label: string; valeur: string; aide: string }) => <article><span>{label}</span><strong>{valeur}</strong><small>{aide}</small></article>

function Detail({ groupe: g, ancre, ouvrir }: { groupe: GroupeSerre; ancre: string; ouvrir: (id: string) => void }) {
  const cotes = useCotes(g), stations = g.stations.map(x => x.station)
  return <div className={styles.trouDetail}>
    <section aria-label={`Stations du groupe ${direLieu(g)}`}><table className={styles.trouStations}><thead><tr><th>Station</th><th>Voisine la plus proche</th>{g.axe && <th>Côté de la {g.axe}</th>}<th aria-label="Dossier" /></tr></thead><tbody>
      {g.stations.map(({ station: s, voisineKm }) => <tr key={s.id} data-reference={s.brandSlug === ancre}><td><span className={styles.trouNom}><BrandLogo slug={s.brandSlug} name={s.brandName} decorative /><span>{casseNomStation(s.name)}<small>{s.brandName} · {s.code}</small></span></span></td>
        <td>{libelleDistance(voisineKm)}</td>{g.axe && <td>{cotes?.get(s.id) ?? '…'}</td>}<td><Button variant="ghost" size="sm" onClick={() => ouvrir(s.id)}>Dossier</Button></td></tr>)}
    </tbody></table>{g.axe && <p className={styles.help}>Le côté se lit par rapport à la première station placée au bord de la route. Il vient des positions : à vérifier sur place.</p>}</section>
    <section className={styles.trouCarte}><MiniMap station={stations[0]} nearby={stations.slice(1)} sansSelection /></section>
  </div>
}

/** Même côté de la route commune, ou en face : le tracé n'est chargé que pour le groupe ouvert. */
function useCotes(g: GroupeSerre): Map<string, string> | null {
  const [cotes, setCotes] = useState<Map<string, string> | null>(null)
  useEffect(() => {
    if (!g.axe) return
    const c = new AbortController()
    fetch(`/api/roads?code=${encodeURIComponent(g.axe)}`, { signal: c.signal }).then(r => r.ok ? r.json() : Promise.reject()).then((j: { roads?: { lignes: Point[][] }[] }) => {
      const lignes = (j.roads ?? []).flatMap(r => r.lignes), places = g.stations.map(({ station: s }) => ({ s, point: [s.lng, s.lat] as Point, place: placeSurRoute([s.lng, s.lat], lignes) }))
      const auBord = places.filter(x => x.place && x.place.metres <= 100), repere = auBord[0]
      setCotes(new Map(places.map(x => {
        if (!x.place || !auBord.includes(x)) return [x.s.id, 'pas au bord']
        if (x === repere) return [x.s.id, 'repère']
        const meme = memeCote(repere.point, repere.place!, x.point, x.place)
        return [x.s.id, meme === null ? 'non établi' : meme ? 'même côté' : 'en face']
      })))
    }).catch(() => { if (!c.signal.aborted) setCotes(new Map(g.stations.map(x => [x.station.id, 'indisponible']))) })
    return () => c.abort()
  }, [g])
  return cotes
}
