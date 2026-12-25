'use client'

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { ArrowLeft, FileDown, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Mesures } from '@/components/hubs/fiche-point'
import { useConfirmation } from '@/components/missions/confirmation'
import commun from '@/components/shell/carte-fiche.module.css'
import { useLieux } from '@/components/territoire/lieux'
import { Button } from '@/components/ui/button'
import { AUTORISATIONS, autorisationsObtenues, autorisationsSchema, avisSchema, calculerCompte, chiffresDe, comparerReperes, contratSchema, decisionSchema, demandesProches, deuxCas, ETATS, ETATS_AUTORISATION, ETATS_POINT, ETATS_REPERE, etatDe, OBJETS, ORIGINES, SCHEMAS, SENS_AVIS, SENS_DECISION, TITRES,
  type Autorisations, type Avis, type Compte, type Decision, type Demande, type EspaceDemandes, type Operation, type Visite } from '@/lib/demandes-terrain'
import type { FichePoint, ObjectifPoint } from '@/lib/fiche-point-types'
import { direServices } from '@/lib/registre-terrain'
import { distance, nombre } from '@/lib/stations-carte'
import { aujourdhui, COULEUR_ETAT, ecrireNombre, envoyer, jourDit, lireNombre } from './outils'
import styles from './demandes.module.css'

const PointMap = dynamic(() => import('@/components/hubs/point-map'), { ssr: false, loading: () => <p className={commun.vide}>Chargement de la carte…</p> })
type Envoyer = (operation: Operation, dit: string) => Promise<void>
type Lecture = { success: true; data: unknown } | { success: false; error: { issues: { message: string }[] } }
const dinars = (v: number) => `${nombre(Math.round(v))} DT`

export function DemandeDossier({ demande: d, espace, recharger, ouvrir, fermer, modifier, supprimee }: {
  demande: Demande; espace: EspaceDemandes; recharger: () => Promise<void>; ouvrir: (numero: string) => void; fermer: () => void; modifier: () => void; supprimee: () => Promise<void>
}) {
  const { nom } = useLieux(), [confirmer, fenetre] = useConfirmation(), { droits, objet } = espace, { api, apiPoint, activites, prevu, mots } = OBJETS[objet], hub = objet === 'hub', etat = etatDe(d), [lng, lat] = d.point
  const [fiche, setFiche] = useState<FichePoint | null>(null), [erreur, setErreur] = useState(''), [pdf, setPdf] = useState(false)
  useEffect(() => {
    const c = new AbortController()
    fetch(`${apiPoint}?lat=${lat}&lng=${lng}&objectif=${objet}`, { cache: 'no-store', signal: c.signal }).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error ?? 'Mesures indisponibles.'); return j as FichePoint })
      .then(f => { setFiche(f); setErreur('') }).catch(e => { if (!c.signal.aborted) setErreur(e.message) })
    return () => c.abort()
  }, [apiPoint, objet, lat, lng])
  const proches = useMemo(() => demandesProches(espace.demandes, d.point, d.numero), [espace, d])
  const enregistrer: Envoyer = async (operation, dit) => {
    // Refusé parce que le dossier a changé entre-temps : on le relit, la saisie en cours reste à l'écran.
    try { await envoyer(api, 'PATCH', { numero: d.numero, version: d.version, operation }) } catch (e) { await recharger().catch(() => {}); throw e }
    await recharger(); toast.success(dit)
  }
  async function supprimer() {
    if (!(await confirmer({ titre: `Supprimer ${mots.le} ${d.numero} ?`, texte: 'Le dossier disparaît avec le nom et le téléphone notés. L’historique garde la trace de la suppression, sans ces données.', action: 'Supprimer', danger: true }))) return
    const r = await fetch(`${api}?` + new URLSearchParams({ numero: d.numero, version: String(d.version) }), { method: 'DELETE' })
    if (r.ok) await supprimee(); else toast.error((await r.json().catch(() => ({}))).error ?? 'Suppression indisponible.')
  }
  async function telecharger() {
    if (!fiche) return
    setPdf(true)
    try { await (await import('@/lib/demandes-terrain-pdf')).telechargerDossier({ demande: d, fiche, enseigne: espace.enseigne, auteur: espace.auteur, delegation: nom(d.delegation), gouvernorat: nom(d.gouvernorat) }) } catch { toast.error('Le PDF n’a pas pu être produit.') } finally { setPdf(false) }
  }

  return <div className={commun.page}>
    <div><Button size="sm" variant="ghost" onClick={fermer}><ArrowLeft aria-hidden />{mots.tous}</Button></div>
    <header className={styles.tete}>
      <div><span className={styles.etat} style={{ background: COULEUR_ETAT[etat] }}>{ETATS[etat]}</span><h2>{d.lieu}</h2><p>{d.numero} · {nom(d.delegation)}, {nom(d.gouvernorat)} · {hub ? 'ouvert' : 'reçue'} le {jourDit(d.recueLe)}</p></div>
      <div className={commun.actions}>{droits.modifier && <Button size="sm" variant="outline" onClick={modifier}><Pencil aria-hidden />Modifier le dossier</Button>}
        {droits.exporter && <Button size="sm" variant="outline" disabled={!fiche || pdf} onClick={() => void telecharger()}><FileDown aria-hidden />{pdf ? 'Préparation…' : 'Dossier PDF'}</Button>}
        {droits.supprimer && <Button size="sm" variant="outline" onClick={() => void supprimer()}><Trash2 aria-hidden />Supprimer</Button>}</div>
    </header>
    {proches.length > 0 && <div className={commun.message}>{proches.map(({ demande: p, km }) => <p key={p.numero}>{mots.deja} à {distance(km)} : <button type="button" className={commun.lien} onClick={() => ouvrir(p.numero)}>{p.numero}, {p.lieu}</button> · {ETATS[etatDe(p)]}{p.decisions.length ? ` : ${p.decisions.at(-1)!.motif}` : ''}</p>)}</div>}
    <section className={styles.etude} aria-label="L’emplacement et ce qu’il y a autour">
      <div className={styles.carte}><PointMap point={{ lat, lng }} fiche={fiche} libelle={hub ? 'Emplacement du hub' : 'Terrain proposé'} /></div>
      <div className={styles.mesures}>{erreur ? <p role="alert" className={commun.erreur}>{erreur}</p> : fiche ? <Mesures fiche={fiche} /> : <p role="status" className={commun.vide}>Mesures en cours…</p>}</div>
    </section>
    <div className={styles.blocs}>
      <section className={styles.bloc}><h3>Le dossier</h3>
        <dl className={styles.faits}><Fait titre={hub ? 'Propriétaire ou contact' : 'Demandeur'}>{d.demandeur || 'Non renseigné'}</Fait><Fait titre="Téléphone">{d.telephone || 'Non renseigné'}</Fait><Fait titre="Surface">{d.surfaceM2 === null ? 'Non renseignée' : `${nombre(d.surfaceM2)} m²`}</Fait><Fait titre={hub ? 'Façade' : 'Façade sur la route'}>{d.facadeM === null ? 'Non renseignée' : `${nombre(d.facadeM, 1)} m`}</Fait>
          <Fait titre="Profondeur">{d.profondeurM === null ? 'Non renseignée' : `${nombre(d.profondeurM, 1)} m`}</Fait><Fait titre={prevu}>{activites[d.activite]}</Fait>{hub && <Fait titre="Services prévus">{direServices(d.services) || 'À préciser'}</Fait>}
          <Fait titre={hub ? 'Situation du lieu' : 'Situation du terrain'}>{TITRES[d.titre]}</Fait><Fait titre="Origine">{ORIGINES[d.origine]}</Fait></dl>
        {d.note && <p>{d.note}</p>}<p className={commun.aide}>Ouvert le {jourDit(d.creeLe)} par {d.creePar} · {lat.toFixed(6)}, {lng.toFixed(6)}</p></section>
      {!hub && <><DeuxCas fiche={fiche} enseigne={espace.enseigne} /><Reperes demande={d} fiche={fiche} /></>}
      <BlocAvis avis={d.avis} auteur={espace.auteur} auteurId={espace.auteurId} modifiable={droits.modifier} enregistrer={enregistrer} />
      <BlocCompte key={`compte${JSON.stringify(d.compte)}`} objet={objet} compte={d.compte} modifiable={droits.modifier} enregistrer={enregistrer} />
      <BlocVisite key={`visite${JSON.stringify(d.visite)}`} objet={objet} visite={d.visite} auteur={espace.auteur} modifiable={droits.modifier} enregistrer={enregistrer} />
      <BlocDecision decisions={d.decisions} contrat={!!d.contrat} auteur={espace.auteur} modifiable={droits.modifier} enregistrer={enregistrer} />
      {!hub && (etat === 'FAVORABLE' || d.contrat || d.autorisations) && <BlocAutorisations key={`autorisations${JSON.stringify(d.autorisations)}`} autorisations={d.autorisations} modifiable={droits.modifier && (etat === 'FAVORABLE' || !!d.contrat)} enregistrer={enregistrer} />}
      {(etat === 'FAVORABLE' || d.contrat) && <BlocContrat key={`contrat${JSON.stringify(d.contrat)}`} demande={d} modifiable={droits.modifier} enregistrer={enregistrer} />}
    </div>
    {fenetre}
  </div>
}

const Fait = ({ titre, children }: { titre: string; children: ReactNode }) => <div><dt>{titre}</dt><dd>{children}</dd></div>

function DeuxCas({ fiche, enseigne }: { fiche: FichePoint | null; enseigne: string }) {
  if (!fiche) return null
  const dire = { AUJOURDHUI: 'Aujourd’hui', NOUS: `Si ${enseigne} ouvre ici`, AUTRE: 'Si une autre enseigne ouvre ici' }
  return <section className={styles.bloc}><h3>Nous, ou une autre enseigne</h3>
    <table className={styles.cas}><thead><tr><th scope="col">Stations à 3 km</th><th scope="col">{enseigne}</th><th scope="col">En tout</th><th scope="col">Présence</th></tr></thead>
      <tbody>{deuxCas(chiffresDe(fiche)).map(c => <tr key={c.cas}><td>{dire[c.cas]}</td><td>{c.miennes}</td><td>{c.total}</td><td>{c.total ? `${nombre(c.miennes / c.total * 100)} %` : '—'}</td></tr>)}</tbody></table>
    <p className={commun.aide}>Un nombre de stations, pas des ventes. Une station de plus chez vous peut aussi prendre des clients à celles que vous avez déjà : regardez les vôtres sur la même route.</p></section>
}

function Reperes({ demande, fiche }: { demande: Demande; fiche: FichePoint | null }) {
  if (!fiche) return null
  return <section className={`${styles.bloc} ${styles.large}`}><h3>Repères d’urbanisme</h3>
    <table className={styles.cas}><thead><tr><th scope="col">Règle courante</th><th scope="col">Ce terrain</th><th scope="col">Résultat</th></tr></thead>
      <tbody>{comparerReperes(demande, fiche).map(l => <tr key={l.cle}><td>{l.libelle}</td><td>{l.mesure}</td><td><b data-repere={l.etat}>{ETATS_REPERE[l.etat]}</b></td></tr>)}</tbody></table>
    <p className={commun.aide}>Règle commune à plusieurs communes (Sousse, Houmt Souk, Zéramdine…), pas une loi nationale : le règlement d’urbanisme de la commune du terrain décide.{demande.activite === 'A_PRECISER' && ' Station prévue à préciser : les seuils affichés sont ceux d’une station sans lavage.'} Distances à vol d’oiseau.</p></section>
}

/** Formulaire d'un bloc : validation, envoi, erreur. */
function useEnvoi(enregistrer: Envoyer) {
  const [occupe, setOccupe] = useState(false), [erreur, setErreur] = useState('')
  async function envoi(e: FormEvent, lu: Lecture, operation: (data: never) => Operation, dit: string, apres?: () => void) {
    e.preventDefault()
    if (!lu.success) { setErreur(lu.error.issues[0].message); return }
    setOccupe(true); setErreur('')
    try { await enregistrer(operation(lu.data as never), dit); apres?.() } catch (x) { setErreur(x instanceof Error ? x.message : 'Enregistrement indisponible.') } finally { setOccupe(false) }
  }
  return { occupe, envoi, alerte: erreur && <p role="alert" className={commun.erreur}>{erreur}</p> }
}

function BlocAvis({ avis, auteur, auteurId, modifiable, enregistrer }: { avis: Avis[]; auteur: string; auteurId: string; modifiable: boolean; enregistrer: Envoyer }) {
  const vide = { auteur, fonction: '', sens: 'POUR' as Avis['sens'], texte: '' }, [ouvert, setOuvert] = useState(false), [v, setV] = useState(vide), { occupe, envoi, alerte } = useEnvoi(enregistrer)
  return <section className={styles.bloc}><div className={styles.ligne}><h3>Avis des responsables</h3>{modifiable && !ouvert && <Button size="sm" variant="outline" onClick={() => { setV(vide); setOuvert(true) }}>Ajouter un avis</Button>}</div>
    {avis.length ? <ul className={styles.suite}>{avis.map(a => <li key={a.id}><div className={styles.ligne}><b>{a.auteur}{a.fonction && `, ${a.fonction}`}</b><span>{SENS_AVIS[a.sens]}</span></div>{a.texte && <p>{a.texte}</p>}
      <div className={styles.ligne}><small>{jourDit(a.le)}{a.saisiPar !== a.auteur && ` · saisi par ${a.saisiPar}`}</small>{modifiable && a.saisiParId === auteurId && <Button size="sm" variant="ghost" onClick={() => void enregistrer({ action: 'RETIRER_AVIS', data: { id: a.id } }, 'Avis retiré.').catch(e => toast.error(e.message))}>Retirer</Button>}</div></li>)}</ul>
      : !ouvert && <p className={commun.aide}>Aucun avis pour le moment.</p>}
    {ouvert && <form noValidate onSubmit={e => void envoi(e, avisSchema.safeParse(v), data => ({ action: 'AVIS', data }), 'Avis enregistré.', () => setOuvert(false))}>
      <div className={commun.paire}><label>Avis de<input maxLength={120} value={v.auteur} onChange={e => setV({ ...v, auteur: e.target.value })} /></label><label>Fonction<input maxLength={120} value={v.fonction} placeholder="Directeur expansion" onChange={e => setV({ ...v, fonction: e.target.value })} /></label></div>
      <label>Avis<select value={v.sens} onChange={e => setV({ ...v, sens: e.target.value as Avis['sens'] })}>{Object.entries(SENS_AVIS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
      <label>Pourquoi<textarea maxLength={600} value={v.texte} onChange={e => setV({ ...v, texte: e.target.value })} /></label>{alerte}
      <div className={commun.actions}><Button type="submit" size="sm" disabled={occupe}>Enregistrer l’avis</Button><Button type="button" size="sm" variant="outline" disabled={occupe} onClick={() => setOuvert(false)}>Annuler</Button></div></form>}
  </section>
}

type Champ = [cle: string, titre: string, unite?: string]
const COMMUNS: Champ[] = [['autresRevenus', 'Autres revenus nets', 'DT/mois'], ['charges', 'Charges', 'DT/mois'], ['credit', 'Remboursement du crédit', 'DT/mois'], ['investissement', 'Argent investi par l’enseigne', 'DT']]
const COMPTES: Record<ObjectifPoint, { champs: Champ[]; marge: string; manque: string }> = {
  station: { champs: [['litresJour', 'Litres vendus par jour', 'L/jour'], ['margeLitre', 'Marge par litre', 'DT'], ...COMMUNS], marge: 'Marge carburant par mois', manque: 'Le résultat apparaît avec les litres, la marge et les charges.' },
  hub: { champs: [['vehiculesJour', 'Véhicules par jour'], ['margeVehicule', 'Marge par véhicule', 'DT'], ['joursMois', 'Jours ouverts par mois'], ...COMMUNS], marge: 'Marge des services par mois', manque: 'Le résultat apparaît avec les véhicules, la marge, les jours ouverts et les charges.' },
}
function BlocCompte({ objet, compte, modifiable, enregistrer }: { objet: ObjectifPoint; compte: Compte | null; modifiable: boolean; enregistrer: Envoyer }) {
  const { champs, marge, manque } = COMPTES[objet], lire = (c: Compte | null, k: string) => (c as Record<string, number | null> | null)?.[k] ?? null
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(champs.map(([k]) => [k, ecrireNombre(lire(compte, k))]))), { occupe, envoi, alerte } = useEnvoi(enregistrer)
  const lu = SCHEMAS[objet].compte.safeParse(Object.fromEntries(champs.map(([k]) => [k, lireNombre(v[k])]))), r = lu.success ? calculerCompte(lu.data) : null
  const omis = lu.success ? champs.filter(([k]) => (k === 'autresRevenus' || k === 'credit') && lire(lu.data, k) === null).map(([, t]) => t.toLowerCase()) : []
  return <section className={styles.bloc}><h3>Petit compte</h3><p className={commun.aide}>Vos chiffres, sous votre responsabilité. Rien n’est prérempli.</p>
    <form noValidate onSubmit={e => void envoi(e, lu, data => ({ action: 'COMPTE', data }), 'Compte enregistré.')}>
      <div className={commun.paire}>{champs.map(([k, titre, unite]) => <label key={k}>{titre}{unite && ` (${unite})`}<input inputMode="decimal" disabled={!modifiable} value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} /></label>)}</div>
      {r ? <dl className={styles.faits}><Fait titre={marge}>{dinars(r.marge)}</Fait><Fait titre="Résultat par mois">{dinars(r.resultat)}</Fait><Fait titre="Argent retrouvé en">{r.moisRetour ? `${nombre(r.moisRetour)} mois` : r.resultat <= 0 ? 'Jamais, à ce résultat' : 'Investissement à remplir'}</Fait></dl>
        : <p className={commun.aide}>{manque}</p>}
      {r && omis.length > 0 && <p className={commun.aide}>Compté à zéro, car non rempli : {omis.join(', ')}.</p>}{alerte}
      {modifiable && <div className={commun.actions}><Button type="submit" size="sm" variant="outline" disabled={occupe}>Enregistrer le compte</Button></div>}</form></section>
}

type Points = Record<string, { etat: keyof typeof ETATS_POINT | null; note: string }>
function BlocVisite({ objet, visite, auteur, modifiable, enregistrer }: { objet: ObjectifPoint; visite: Visite | null; auteur: string; modifiable: boolean; enregistrer: Envoyer }) {
  const groupes = OBJETS[objet].visite
  const [ouvert, setOuvert] = useState(false), [v, setV] = useState({ le: visite?.le ?? aujourdhui(), par: visite?.par ?? auteur, points: (visite?.points ?? {}) as Points }), { occupe, envoi, alerte } = useEnvoi(enregistrer)
  const point = (id: string) => v.points[id] ?? { etat: null, note: '' }, mettre = (id: string, patch: Partial<Points[string]>) => setV({ ...v, points: { ...v.points, [id]: { ...point(id), ...patch } } })
  const tous = groupes.flatMap(g => g.points), lus = (visite?.points ?? {}) as Points, compter = (e: keyof typeof ETATS_POINT) => tous.filter(p => lus[p.id]?.etat === e).length, aVoir = tous.filter(p => lus[p.id]?.etat === 'BLOQUANT' || lus[p.id]?.etat === 'VIGILANCE')
  return <section className={`${styles.bloc} ${styles.large}`}><div className={styles.ligne}><h3>Visite sur place</h3>{modifiable && !ouvert && <Button size="sm" variant="outline" onClick={() => setOuvert(true)}>{visite ? 'Modifier la fiche de visite' : 'Remplir la fiche de visite'}</Button>}</div>
    {!ouvert && (visite ? <><p>Visité le {jourDit(visite.le)} par {visite.par} : {compter('CONFORME')} conforme{compter('CONFORME') > 1 ? 's' : ''}, {compter('VIGILANCE')} à surveiller, {compter('BLOQUANT')} bloquant{compter('BLOQUANT') > 1 ? 's' : ''}, sur {tous.length} points.</p>
      {aVoir.length > 0 && <ul className={styles.suite}>{aVoir.map(p => <li key={p.id}><div className={styles.ligne}><span>{p.libelle}</span><b>{ETATS_POINT[lus[p.id].etat!]}</b></div>{lus[p.id].note && <small>{lus[p.id].note}</small>}</li>)}</ul>}</> : <p className={commun.aide}>Pas encore de visite : {tous.length} points à regarder, sur place ou auprès de l’administration.</p>)}
    {ouvert && <form noValidate onSubmit={e => void envoi(e, SCHEMAS[objet].visite.safeParse(v), data => ({ action: 'VISITE', data }), 'Fiche de visite enregistrée.')}>
      <div className={commun.paire}><label>Date de la visite<input type="date" max={aujourdhui()} value={v.le} onChange={e => setV({ ...v, le: e.target.value })} /></label><label>Visité par<input maxLength={120} value={v.par} onChange={e => setV({ ...v, par: e.target.value })} /></label></div>
      {groupes.map(g => <div key={g.groupe}><h4>{g.groupe}</h4>{g.points.map(p => <div key={p.id} className={styles.controle}><div>{p.libelle}<small>{p.aide}</small></div>
        <select aria-label={`État : ${p.libelle}`} value={point(p.id).etat ?? ''} onChange={e => mettre(p.id, { etat: (e.target.value || null) as Points[string]['etat'] })}><option value="">À vérifier</option>{Object.entries(ETATS_POINT).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        <input aria-label={`Note : ${p.libelle}`} maxLength={300} placeholder="Note" value={point(p.id).note} onChange={e => mettre(p.id, { note: e.target.value })} /></div>)}</div>)}{alerte}
      <div className={commun.actions}><Button type="submit" size="sm" disabled={occupe}>Enregistrer la visite</Button><Button type="button" size="sm" variant="outline" disabled={occupe} onClick={() => setOuvert(false)}>Annuler</Button></div></form>}
  </section>
}

function BlocDecision({ decisions, contrat, auteur, modifiable, enregistrer }: { decisions: Decision[]; contrat: boolean; auteur: string; modifiable: boolean; enregistrer: Envoyer }) {
  const vide = { sens: 'A_VISITER' as Decision['sens'], par: auteur, motif: '' }, [ouvert, setOuvert] = useState(false), [v, setV] = useState(vide), { occupe, envoi, alerte } = useEnvoi(enregistrer)
  return <section className={styles.bloc}><div className={styles.ligne}><h3>Décision</h3>{modifiable && !contrat && !ouvert && <Button size="sm" onClick={() => { setV(vide); setOuvert(true) }}>{decisions.length ? 'Nouvelle décision' : 'Décider'}</Button>}</div>
    {decisions.length ? <ul className={styles.suite}>{[...decisions].reverse().map(x => <li key={x.le}><div className={styles.ligne}><b>{SENS_DECISION[x.sens]}</b><small>{jourDit(x.le)}</small></div><p>{x.motif}</p><small>Décidé par {x.par}{x.saisiPar !== x.par && `, saisi par ${x.saisiPar}`}. Ce jour-là, à 3 km : {direChiffres(x)}.</small></li>)}</ul> : !ouvert && <p className={commun.aide}>Aucune décision pour le moment.</p>}
    {ouvert && <form noValidate onSubmit={e => void envoi(e, decisionSchema.safeParse(v), data => ({ action: 'DECISION', data }), 'Décision enregistrée.', () => setOuvert(false))}>
      <div className={commun.paire}><label>Décision<select value={v.sens} onChange={e => setV({ ...v, sens: e.target.value as Decision['sens'] })}>{Object.entries(SENS_DECISION).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label><label>Décidé par<input maxLength={120} value={v.par} onChange={e => setV({ ...v, par: e.target.value })} /></label></div>
      <label>Motif<textarea maxLength={600} value={v.motif} placeholder="Obligatoire : il servira si un terrain voisin est proposé plus tard" onChange={e => setV({ ...v, motif: e.target.value })} /></label><p className={commun.aide}>Les chiffres du jour sont gardés avec la décision.</p>{alerte}
      <div className={commun.actions}><Button type="submit" size="sm" disabled={occupe}>Enregistrer la décision</Button><Button type="button" size="sm" variant="outline" disabled={occupe} onClick={() => setOuvert(false)}>Annuler</Button></div></form>}
  </section>
}
const direChiffres = ({ chiffres: c }: Decision) => { const s = c.stations.find(x => x.km === 3), g = c.garages?.find(x => x.km === 3); return `${s?.miennes ?? 0} station${(s?.miennes ?? 0) > 1 ? 's' : ''} à vous, ${s?.autres ?? 0} concurrente${(s?.autres ?? 0) > 1 ? 's' : ''}${g ? `, ${g.vus} garage${g.vus > 1 ? 's' : ''} vu${g.vus > 1 ? 's' : ''} sur place` : ''}` }

type Etapes = Record<string, { etat: keyof typeof ETATS_AUTORISATION | ''; le: string; reference: string }>
function BlocAutorisations({ autorisations, modifiable, enregistrer }: { autorisations: Autorisations | null; modifiable: boolean; enregistrer: Envoyer }) {
  const [v, setV] = useState<Etapes>(() => Object.fromEntries(AUTORISATIONS.map(a => { const x = autorisations?.[a.id]; return [a.id, { etat: x?.etat ?? '', le: x?.le ?? '', reference: x?.reference ?? '' }] }))), { occupe, envoi, alerte } = useEnvoi(enregistrer)
  const mettre = (id: string, patch: Partial<Etapes[string]>) => setV({ ...v, [id]: { ...v[id], ...patch } })
  // Une étape sans état n'est pas commencée : elle n'est pas enregistrée.
  const saisie = Object.fromEntries(Object.entries(v).filter(([, x]) => x.etat).map(([id, x]) => [id, { ...x, le: x.le || null }]))
  return <section className={`${styles.bloc} ${styles.large}`}><div className={styles.ligne}><h3>Autorisations</h3><span>{autorisationsObtenues(autorisations)} obtenue{autorisationsObtenues(autorisations) > 1 ? 's' : ''} sur {AUTORISATIONS.length}</span></div>
    <p className={commun.aide}>Facultatif, dans l’ordre que vous voulez. Faites confirmer la liste des démarches par l’administration.</p>
    <form noValidate onSubmit={e => void envoi(e, autorisationsSchema.safeParse(saisie), data => ({ action: 'AUTORISATIONS', data }), 'Autorisations enregistrées.')}>
      <div>{AUTORISATIONS.map(a => <div key={a.id} className={styles.etape}><div>{a.libelle}<small>{a.aide}</small></div>
        <select aria-label={`État : ${a.libelle}`} disabled={!modifiable} value={v[a.id].etat} onChange={e => mettre(a.id, e.target.value ? { etat: e.target.value as Etapes[string]['etat'] } : { etat: '', le: '', reference: '' })}><option value="">Pas commencée</option>{Object.entries(ETATS_AUTORISATION).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        <input type="date" aria-label={`Date : ${a.libelle}`} max={aujourdhui()} disabled={!modifiable || !v[a.id].etat} value={v[a.id].le} onChange={e => mettre(a.id, { le: e.target.value })} />
        <input aria-label={`Référence : ${a.libelle}`} maxLength={60} placeholder="Référence" disabled={!modifiable || !v[a.id].etat} value={v[a.id].reference} onChange={e => mettre(a.id, { reference: e.target.value })} /></div>)}</div>{alerte}
      {modifiable && <div className={commun.actions}><Button type="submit" size="sm" variant="outline" disabled={occupe}>Enregistrer les autorisations</Button></div>}</form></section>
}

function BlocContrat({ demande: { contrat }, modifiable, enregistrer }: { demande: Demande; modifiable: boolean; enregistrer: Envoyer }) {
  const [v, setV] = useState({ reference: contrat?.reference ?? '', signeLe: contrat?.signeLe ?? aujourdhui() }), { occupe, envoi, alerte } = useEnvoi(enregistrer)
  return <section className={styles.bloc}><h3>Contrat signé</h3><p className={commun.aide}>Facultatif : seulement la date et la référence. Le contrat reste chez vous.</p>
    <form noValidate onSubmit={e => void envoi(e, contratSchema.safeParse(v), data => ({ action: 'CONTRAT', data }), 'Contrat enregistré.')}>
      <div className={commun.paire}><label>Référence<input maxLength={60} disabled={!modifiable} value={v.reference} onChange={e => setV({ ...v, reference: e.target.value })} /></label><label>Signé le<input type="date" max={aujourdhui()} disabled={!modifiable} value={v.signeLe} onChange={e => setV({ ...v, signeLe: e.target.value })} /></label></div>{alerte}
      {modifiable && <div className={commun.actions}><Button type="submit" size="sm" variant="outline" disabled={occupe}>Enregistrer</Button>{contrat && <Button type="button" size="sm" variant="ghost" disabled={occupe} onClick={() => void enregistrer({ action: 'CONTRAT', data: null }, 'Contrat retiré.').catch(e => toast.error(e.message))}>Retirer</Button>}</div>}</form></section>
}
