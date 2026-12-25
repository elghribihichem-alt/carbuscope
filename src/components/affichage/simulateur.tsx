'use client'

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import dynamic from 'next/dynamic'
import { ArrowLeft, Check, FileText, Minus, PanelBottom, PanelRight, Plus, Sheet, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import tables from '@/components/competition/competition.module.css'
import { useConfirmation } from '@/components/missions/confirmation'
import { envoyer } from '@/components/mouvements/envoyer'
import { brandLogoSource } from '@/components/shell/brand-logo'
import page from '@/components/shell/carte-fiche.module.css'
import { Button } from '@/components/ui/button'
import { aujourdhui, ECLAIRAGES, ORIENTATIONS, type EspaceAffichage } from '@/lib/affichage'
import { classeurCampagne, classeurRegie, dt, pdfCampagne, pdfRegie, type NomLieu } from '@/lib/affichage-exports'
import { AVIS, bilan, campagneSchema, cleFace, comparerRegies, direRegie, direSens, direTaille, enFace, finDe, prixDe, remiseDe, semaineDEntree, type Campagne, type FaceRetenue, type Grille, type SaisieCampagne, type Vue } from '@/lib/campagnes'
import { casseNomStation } from '@/lib/libelles-station'
import { nombre, type StationCarte } from '@/lib/stations-carte'
import { BASEMAPS, type BasemapId } from '@/lib/map-basemaps'
import styles from './affichage.module.css'
import { direPartRegie, Parts, teinteAvis } from './ou-va-largent'
import { Parcours } from './parcours'
import { SensDeLaFace, TableFaces, type NoterOrientation } from './table-faces'
import { VueConducteur } from './vue-conducteur'

const PanneauxMap = dynamic(() => import('./panneaux-map'), { ssr: false, loading: () => <p className={page.vide}>Chargement de la carte…</p> })
const jour = (iso: string | null) => iso ? iso.split('-').reverse().join('/') : 'à fixer', nombreDe = (t: string) => t.trim() === '' ? null : Number(t.replace(/\s/g, '').replace(',', '.'))
const cle = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), LARGEUR = [270, 560] as const

export function Simulateur({ campagne, espace, vues, grille, nom, auteur, noter, fermer, enregistree, supprimee }: {
  campagne: Campagne; espace: EspaceAffichage; vues: Vue[]; grille: Grille; nom: NomLieu; auteur: string; noter?: NoterOrientation; fermer: () => void; enregistree: () => Promise<void>; supprimee: () => Promise<void>
}) {
  const initiale = useMemo((): SaisieCampagne => { const { id: _i, version: _v, auteur: _a, modifieeLe: _m, ...reste } = campagne; return reste }, [campagne]), [c, setC] = useState(initiale), [occupe, setOccupe] = useState(false), [erreur, setErreur] = useState(''), [confirmer, fenetre] = useConfirmation()
  useEffect(() => setC(initiale), [initiale])
  const parCle = useMemo(() => new Map(vues.map(v => [v.cle, v])), [vues]), b = useMemo(() => bilan(c, parCle), [c, parCle]), retenues = useMemo(() => new Set(c.faces.map(cleFace)), [c.faces]), { droits } = espace
  const change = JSON.stringify(c) !== JSON.stringify(initiale), mettre = (patch: Partial<SaisieCampagne>) => setC(x => ({ ...x, ...patch }))
  const [choisie, setChoisie] = useState<string | null>(null), [rang, setRang] = useState<number | null>(null), [place, setPlace] = useState<'droite' | 'bas' | 'replie'>('droite'), [largeur, setLargeur] = useState(320), [fond, setFond] = useState<BasemapId>('blackbaril'), haut = useRef<HTMLDivElement>(null)
  const vue = parCle.get(choisie ?? '') ?? b.lignes.find(l => l.vue)?.vue ?? null, 
    // Orientation inconnue : on montre d'abord le sens probable, sinon celui qui mène au plus près de chez nous, sans dire que c'est le bon.
    sens = vue ? vue.sens[rang ?? -1] ?? vue.probable ?? [...vue.sens].sort((x, y) => (x.notre?.km ?? 99) - (y.notre?.km ?? 99))[0] ?? null : null
  const voir = (v: string) => { setChoisie(v); setRang(null) }, voirEnHaut = (v: Vue) => { voir(v.cle); haut.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }
  const basculer = (v: Vue) => mettre({ faces: retenues.has(v.cle) ? c.faces.filter(f => cleFace(f) !== v.cle) : [...c.faces, enFace(v, prixDe(grille, v.regie, v.format) ?? 0, campagne.faces.length ? semaineDEntree(c, aujourdhui()) : 0)], ...(!retenues.has(v.cle) && !c.remises.some(r => r.regie === v.regie) && remiseDe(grille.remises, v.regie) ? { remises: [...c.remises, { regie: v.regie, pct: remiseDe(grille.remises, v.regie) }] } : {}) })
  const vuesRetenues = b.lignes.flatMap(l => l.vue ?? []), perdues = b.lignes.filter(l => !l.vue)
  const rencontrees = useMemo(() => { const m = new Map<string, StationCarte>(); for (const a of sens ? [...sens.avant, ...(sens.notre ? [sens.notre] : [])] : []) m.set(a.station.id, a.station); return [...m.values()] }, [sens])
  const surCarte = useMemo(() => ({ retenus: new Set(c.faces.map(f => f.panneauId)), trajets: sens ? [{ points: sens.trace, sur: Boolean(vue?.face.orientation) }] : [], rencontrees }), [c.faces, vue, sens, rencontrees])

  async function enregistrer() {
    const lu = campagneSchema.safeParse(c)
    if (!lu.success) { setErreur(lu.error.issues[0].message); return }
    setOccupe(true); setErreur('')
    try { await envoyer('/api/affichage/campagnes', 'PATCH', { id: campagne.id, version: campagne.version, data: lu.data }); await enregistree(); toast.success('Campagne enregistrée.') } catch (e) { setErreur(e instanceof Error ? e.message : 'Enregistrement indisponible.') } finally { setOccupe(false) }
  }
  const quitter = async () => { if (!change || await confirmer({ titre: 'Quitter sans enregistrer ?', texte: 'Vos derniers changements seront perdus.', action: 'Quitter', danger: true })) fermer() }
  const supprimer = async () => { if (!await confirmer({ titre: `Supprimer « ${campagne.nom} » ?`, texte: 'La campagne et ses prix sont effacés. Les panneaux et vos constats restent.', action: 'Supprimer', danger: true })) return; setOccupe(true); try { await envoyer(`/api/affichage/campagnes?id=${encodeURIComponent(campagne.id)}&version=${campagne.version}`, 'DELETE'); await supprimee() } catch (e) { setErreur(e instanceof Error ? e.message : 'Suppression impossible.'); setOccupe(false) } }
  const exporter = (quoi: 'pdf' | 'excel') => { toast.promise(Promise.resolve(quoi === 'pdf' ? pdfCampagne(c, b, espace.enseigne, auteur, nom) : classeurCampagne(c, b, comparerRegies(vuesRetenues, { defaut: null, remises: c.remises, lignes: [] }).map(r => ({ ...r, formats: r.formats.map(f => ({ ...f, prix: moyenne(vuesRetenues.filter(v => v.regie === r.regie && v.format === f.format).flatMap(v => c.faces.find(x => cleFace(x) === v.cle)?.prix ?? [])) })) })), espace.enseigne, nom)), { loading: 'Préparation du fichier…', success: 'Fichier téléchargé.', error: 'Le fichier n’a pas pu être produit.' }) }
  const pourRegie = (regie: string, quoi: 'pdf' | 'excel') => { const siennes = { ...c, faces: c.faces.filter(f => f.regie === regie) }, sienne = bilan(siennes, parCle); toast.promise(Promise.resolve(quoi === 'pdf' ? pdfRegie(siennes, sienne, regie, espace.enseigne, brandLogoSource(espace.marque), auteur, nom) : classeurRegie(siennes, sienne, regie, nom)), { loading: 'Préparation du fichier…', success: 'Fichier téléchargé.', error: 'Le fichier n’a pas pu être produit.' }) }
  const largeurVolet = (w: number) => setLargeur(Math.max(LARGEUR[0], Math.min(LARGEUR[1], w))), prise = useRef<{ x: number; w: number } | null>(null)

  return <div className={page.page}>
    <div className={styles.tete} ref={haut} style={{ scrollMarginTop: 80 }}><Button size="sm" variant="ghost" onClick={() => void quitter()}><ArrowLeft aria-hidden />Toutes les campagnes</Button>
      <span className={styles.groupe}>{droits.exporter && <><Button size="sm" variant="outline" disabled={!c.faces.length} onClick={() => exporter('pdf')} title="Document interne, avec votre avis"><FileText aria-hidden />PDF interne</Button><Button size="sm" variant="outline" disabled={!c.faces.length} onClick={() => exporter('excel')} title="Document interne, avec votre avis"><Sheet aria-hidden />Excel interne</Button></>}
        {droits.supprimer && <Button size="sm" variant="outline" disabled={occupe} onClick={() => void supprimer()}><Trash2 aria-hidden />Supprimer</Button>}{droits.modifier && <Button size="sm" disabled={occupe || !change} onClick={() => void enregistrer()}><Check aria-hidden />{change ? 'Enregistrer' : 'Enregistrée'}</Button>}</span></div>
    {erreur && <p role="alert" className={page.erreur}>{erreur}</p>}
    {perdues.length > 0 && <p className={page.alerte}>{perdues.map(l => l.retenue.code).join(', ')} : panneau supprimé ou hors de votre périmètre. Son coût reste compté. {droits.modifier && <button type="button" className="underline" onClick={() => mettre({ faces: c.faces.filter(f => !perdues.some(l => l.retenue === f)) })}>Retirer</button>}</p>}

    <div className={styles.simulateur}>
      <div className={styles.principal}>
        {vue ? <>
          <section className={styles.bloc} aria-label="Fiche de la face"><div className={styles.face}>
            <div><strong>{vue.face.code}</strong><small>{vue.panneau.code}</small></div>
            <div style={{ flex: '1 1 150px' }}>{vue.panneau.repere}<br /><small className={page.aide}>{[nom(vue.panneau.delegation), nom(vue.panneau.gouvernorat)].filter(Boolean).join(', ')}</small></div>
            <div className={styles.lecture} style={teinteAvis(vue.avis)}><strong>{vue.avis === 'A_CONFIRMER' ? 'À confirmer : de quel côté regarde-t-elle ?' : AVIS[vue.avis].libelle}</strong>{vue.avis === 'A_CONFIRMER' && vue.sens.length > 1 ? <p>{vue.probable ? `${vue.face.direction ? `La régie écrit « ${vue.face.direction} »` : 'D’après l’autre face du panneau'} : plutôt vers ${ORIENTATIONS[vue.probable.vers]}. À vérifier sur place.` : 'Deux sens possibles. Choisissez celui à montrer, ou dites lequel est le bon.'}{sens && <><br />{direSens(sens)}</>}</p> : <p>{sens ? direSens(sens) : 'Le trajet du conducteur ne peut pas être calculé.'}</p>}
              {vue.avis === 'A_CONFIRMER' && vue.sens.length > 1 && <span className={styles.groupe} role="group" aria-label="Sens montré">{vue.sens.map((s, i) => <Button key={s.vers} size="sm" variant="outline" aria-pressed={sens === s} onClick={() => setRang(i)}>Vers {ORIENTATIONS[s.vers]}</Button>)}</span>}</div>
            <dl>{[['Régie', direRegie(vue.regie)], ['Format', direTaille(vue.format)], ['Passages / jour', vue.face.passages === null ? 'À relever' : `${nombre(vue.face.passages)} déclarés`], ['Éclairage', vue.face.eclairage ? ECLAIRAGES[vue.face.eclairage] : 'À relever'], ['Prix, 7 jours', (p => p === null ? 'À saisir' : dt(p))(c.faces.find(f => cleFace(f) === vue.cle)?.prix ?? prixDe(grille, vue.regie, vue.format))], ['Vu affiché', vue.panneau.constats.some(x => x.faceId === vue.face.id) ? 'Noté dans le parc' : 'Rien de noté']].map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
            {droits.modifier && <Button style={{ marginLeft: 'auto' }} title={retenues.has(vue.cle) ? 'Retirer de la campagne' : 'Ajouter à la campagne'} variant={retenues.has(vue.cle) ? 'outline' : 'default'} onClick={() => basculer(vue)}>{retenues.has(vue.cle) ? <><Minus aria-hidden />Retirer</> : <><Plus aria-hidden />Ajouter</>}</Button>}
          </div>{vue.avis === 'A_CONFIRMER' && <details style={{ marginTop: 10, fontSize: 13 }}><summary style={{ cursor: 'pointer' }}>Lire les deux sens, ou noter le bon</summary><div style={{ display: 'grid', gap: 9, marginTop: 8 }}><SensDeLaFace vue={vue} noter={noter} /></div></details>}</section>
          <div className={styles.moitie}>
            <VueConducteur vue={vue} sens={sens} message={c.message} enseigne={espace.enseigne} marque={espace.marque} onMessage={message => mettre({ message })} />
            <section className={styles.bloc} aria-label="Carte des faces"><div className={styles.tete}><h2>Où se trouvent les faces</h2><select style={{ width: 'auto' }} aria-label="Fond de carte" value={fond} onChange={e => setFond(e.target.value as BasemapId)}>{Object.entries(BASEMAPS).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</select></div>
              <div className={styles.carte}><PanneauxMap fond={fond} panneaux={espace.panneaux} stations={espace.stations} ouvert={vue.panneau.id} cible cadrage={0} brouillon={null} placement={false} trajet={surCarte} onPlacer={() => {}} onPanneau={id => { const sur = vues.filter(v => v.panneau.id === id), i = sur.findIndex(v => v.cle === vue.cle); if (sur.length) voir(sur[(i + 1) % sur.length].cle) }} /></div>
              <small className={page.aide}>Panneau plein : dans la campagne. Trait rouge : la route du conducteur{vue.face.orientation ? '' : ', en pointillé tant que l’orientation n’est pas connue'}. Recliquez un panneau pour voir son autre face.</small></section>
          </div>
          <Parcours vue={vue} sens={sens} retenues={vuesRetenues} onFace={voir} />
        </> : <p className={page.vide}>Aucune face pour le moment. Ajoutez-en depuis la liste ci-dessous.</p>}
      </div>

      {place === 'replie' ? <button type="button" className={styles.replie} aria-label="Ouvrir ma campagne" onClick={() => setPlace('droite')}>Ma campagne <span>{dt(b.total)}</span></button>
        : <aside className={styles.volet} data-place={place} style={place === 'droite' ? { flex: `1 0 ${largeur}px` } : undefined} aria-label="Ma campagne">
          {place === 'droite' && <button type="button" className={styles.poignee} aria-label="Redimensionner, flèches gauche et droite" onPointerDown={(e: PointerEvent<HTMLButtonElement>) => { prise.current = { x: e.clientX, w: largeur }; e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={e => { if (prise.current) largeurVolet(prise.current.w + prise.current.x - e.clientX) }} onPointerUp={() => { prise.current = null }} onKeyDown={(e: KeyboardEvent) => { const d = { ArrowLeft: 20, ArrowRight: -20 }[e.key]; if (d) { e.preventDefault(); largeurVolet(largeur + d) } }} />}
          <div>
            <div className={styles.tete}><h2>Ma campagne</h2><span className={styles.groupe}><Button size="icon" variant="ghost" aria-label={place === 'droite' ? 'Mettre en bas' : 'Mettre à droite'} title={place === 'droite' ? 'Mettre en bas' : 'Mettre à droite'} onClick={() => setPlace(place === 'droite' ? 'bas' : 'droite')}>{place === 'droite' ? <PanelBottom /> : <PanelRight />}</Button><Button size="icon" variant="ghost" aria-label="Replier" title="Replier" onClick={() => setPlace('replie')}><X /></Button></span></div>
            <div style={{ display: 'grid', gap: 9 }}><label>Nom<input value={c.nom} maxLength={80} onChange={e => mettre({ nom: e.target.value })} /></label>
              <div className={page.paire}><label>Début<input type="date" value={c.debut ?? ''} onChange={e => mettre({ debut: e.target.value || null })} /></label><label>Budget, DT HT<input inputMode="decimal" value={c.budget ?? ''} placeholder="Facultatif" onChange={e => { const n = nombreDe(e.target.value); if (n === null || Number.isFinite(n)) mettre({ budget: n }) }} /></label></div>
              <div role="group" aria-label="Durée"><span className="text-xs font-semibold">Durée, en semaines de 7 jours</span><span className={styles.groupe} style={{ marginTop: 4 }}>{[1, 2, 4].map(n => <Button key={n} type="button" size="sm" variant="outline" aria-pressed={c.semaines === n} onClick={() => mettre({ semaines: n })}>{n}</Button>)}<input type="number" min={1} max={52} style={{ width: 72 }} aria-label="Nombre de semaines" value={c.semaines} onChange={e => mettre({ semaines: Math.max(1, Math.min(52, Math.round(Number(e.target.value)) || 1)) })} /></span></div>
              <small className={page.aide}>Fin : {jour(finDe(c.debut, c.semaines))}</small></div>
            <div><small className={page.aide}>Total hors taxes, pose et impression comprises</small><strong className={styles.total}>{dt(b.total)}</strong><small className={page.aide}>{c.faces.length} face{c.faces.length > 1 ? 's' : ''}, {c.semaines} semaine{c.semaines > 1 ? 's' : ''}{c.budget !== null && (b.total > c.budget ? <strong style={{ color: 'var(--destructive)' }}>. Dépasse le budget de {dt(b.total - c.budget)}</strong> : `. Reste ${dt(c.budget - b.total)}`)}</small></div>
            {b.lignes.length > 0 && <><div><h3 className="mb-1.5 text-[13px] font-semibold">Où va l’argent</h3><Parts parts={b.argent} total={b.total} avis /></div>
              <div><h3 className="mb-1.5 text-[13px] font-semibold">Pour quelle station</h3><Parts parts={b.stations} total={b.total} /></div>
              <div><h3 className="mb-1.5 text-[13px] font-semibold">Par régie, et sa remise</h3><Parts parts={b.regies} total={b.total} dire={direPartRegie} /><div className={styles.champs} style={{ marginTop: 9 }}>{b.regies.map(r => <label key={r.nom}>Remise {direRegie(r.nom)}, %<input type="number" min={0} max={100} value={remiseDe(c.remises, r.nom)} onChange={e => mettre({ remises: [...c.remises.filter(x => x.regie !== r.nom), { regie: r.nom, pct: Math.max(0, Math.min(100, Number(e.target.value) || 0)) }] })} /></label>)}</div></div>
              {droits.exporter && b.regies.some(r => r.nom) && <div><h3 className="mb-1.5 text-[13px] font-semibold">À envoyer à chaque régie</h3><p className={page.aide} style={{ margin: '0 0 7px' }}>Ses faces et ses prix seulement : ni votre avis, ni votre budget, ni les autres régies.</p>{b.regies.filter(r => r.nom).map(r => <div key={r.nom} className={styles.tete} style={{ marginBottom: 6 }}><span className="text-[13px]">{direRegie(r.nom)}</span><span className={styles.groupe}><Button size="sm" variant="outline" aria-label={`PDF pour ${direRegie(r.nom)}`} onClick={() => pourRegie(r.nom, 'pdf')}><FileText aria-hidden />PDF</Button><Button size="sm" variant="outline" aria-label={`Excel pour ${direRegie(r.nom)}`} onClick={() => pourRegie(r.nom, 'excel')}><Sheet aria-hidden />Excel</Button></span></div>)}</div>}</>}
          </div>
        </aside>}
    </div>
    <Faces {...{ c, b, vues, grille, nom, retenues }} choisie={vue?.cle ?? null} modifier={droits.modifier} mettre={mettre} basculer={basculer} voir={voirEnHaut} noter={noter} />
    {fenetre}
  </div>
}
const moyenne = (l: number[]) => l.length ? l.reduce((a, b) => a + b, 0) / l.length : null

/** Sous le simulateur : les faces de la campagne à comparer, puis toutes les faces, toutes régies ensemble, pour en ajouter. */
function Faces({ c, b, vues, grille, nom, retenues, choisie, modifier, mettre, basculer, voir, noter }: { c: SaisieCampagne; b: ReturnType<typeof bilan>; vues: Vue[]; grille: Grille; nom: NomLieu; retenues: Set<string>; choisie: string | null; modifier: boolean; mettre: (p: Partial<SaisieCampagne>) => void; basculer: (v: Vue) => void; voir: (v: Vue) => void; noter?: NoterOrientation }) {
  const [toutes, setToutes] = useState(!c.faces.length), [gouvernorat, setGouvernorat] = useState(''), [regie, setRegie] = useState('*'), [format, setFormat] = useState('*'), [station, setStation] = useState(''), [recherche, setRecherche] = useState('')
  const choix = (lire: (v: Vue) => string) => [...new Set(vues.map(lire))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }))
  const nosStations = useMemo(() => [...new Map(vues.flatMap(v => v.sens.flatMap(s => s.notre ? [[s.notre.station.id, casseNomStation(s.notre.station.name)] as const] : [])))].sort((a, b) => a[1].localeCompare(b[1], 'fr')), [vues])
  const liste = vues.filter(v => (!gouvernorat || v.panneau.gouvernorat === gouvernorat) && (regie === '*' || v.regie === regie) && (format === '*' || v.format === format) && (!station || v.sens.some(s => s.notre?.station.id === station)) && (!recherche.trim() || cle(`${v.face.code} ${v.panneau.code} ${v.panneau.repere} ${nom(v.panneau.delegation)}`).includes(cle(recherche.trim()))))
  const retenuesLues = b.lignes.flatMap(l => l.vue ? [{ vue: l.vue, prix: l.retenue.prix, cout: l.cout }] : [])
  return <section aria-label="Faces">
    <div className={styles.tete}><div className={styles.groupe} role="group" aria-label="Faces montrées"><Button size="sm" variant="outline" aria-pressed={!toutes} onClick={() => setToutes(false)}>Comparer les faces de la campagne ({c.faces.length})</Button><Button size="sm" variant="outline" aria-pressed={toutes} onClick={() => setToutes(true)}>Toutes les faces, toutes régies ({vues.length})</Button></div></div>
    {toutes && <div className={tables.filters}>
      <label>Gouvernorat<select value={gouvernorat} onChange={e => setGouvernorat(e.target.value)}><option value="">Tous</option>{choix(v => v.panneau.gouvernorat).filter(Boolean).map(g => <option key={g} value={g}>{nom(g)}</option>)}</select></label>
      <label>Régie<select value={regie} onChange={e => setRegie(e.target.value)}><option value="*">Toutes</option>{choix(v => v.regie).map(r => <option key={r} value={r}>{direRegie(r)}</option>)}</select></label>
      <label>Format<select value={format} onChange={e => setFormat(e.target.value)}><option value="*">Tous</option>{choix(v => v.format).map(f => <option key={f} value={f}>{direTaille(f)}</option>)}</select></label>
      <label>Qui mènent à<select value={station} onChange={e => setStation(e.target.value)}><option value="">Toutes nos stations</option>{nosStations.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
      <label>Recherche<input type="search" value={recherche} placeholder="Code, adresse" onChange={e => setRecherche(e.target.value)} /></label></div>}
    <TableFaces key={String(toutes)} lignes={toutes ? liste.map(vue => ({ vue, prix: prixDe(grille, vue.regie, vue.format), cout: null })) : retenuesLues} nom={nom} retenues={retenues} choisie={choisie} voir={voir} noter={noter} basculer={modifier ? basculer : undefined} vide={toutes ? 'Aucune face dans cette sélection.' : 'La campagne n’a pas encore de face.'}
      saisirPrix={!toutes && modifier ? (v, prix) => <><input className={styles.prix} type="number" min={0} step={10} aria-label={`Prix de ${v.face.code} pour 7 jours`} value={prix ?? ''} onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) mettre({ faces: c.faces.map(f => cleFace(f) === v.cle ? { ...f, prix: n } : f) }) }} />{c.semaines > 1 && <Periode face={c.faces.find(f => cleFace(f) === v.cle)!} semaines={c.semaines} code={v.face.code} changer={x => mettre({ faces: c.faces.map(f => cleFace(f) === v.cle ? { ...f, ...x } : f) })} />}</> : undefined} />
  </section>
}

/** Les semaines louées d'une face : elle peut entrer ou sortir en cours de campagne, et ne se paie que pour elles. */
function Periode({ face: f, semaines, code, changer }: { face: FaceRetenue; semaines: number; code: string; changer: (x: Pick<FaceRetenue, 'de' | 'a'>) => void }) {
  const fin = Math.min(f.a ?? semaines - 1, semaines - 1), rangs = Array.from({ length: semaines }, (_, i) => i)
  return <span className={styles.periode}>Sem.<select aria-label={`Première semaine de ${code}`} value={Math.min(f.de, semaines - 1)} onChange={e => { const de = Number(e.target.value); changer({ de, a: f.a !== null && f.a < de ? de : f.a }) }}>{rangs.map(i => <option key={i} value={i}>{i + 1}</option>)}</select>à<select aria-label={`Dernière semaine de ${code}`} value={Math.max(fin, f.de)} onChange={e => { const a = Number(e.target.value); changer({ de: f.de, a: a === semaines - 1 ? null : a }) }}>{rangs.filter(i => i >= f.de).map(i => <option key={i} value={i}>{i + 1}</option>)}</select></span>
}
