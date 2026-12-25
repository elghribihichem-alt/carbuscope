'use client'

import { useState, type FormEvent } from 'react'
import { Check, ExternalLink, Pencil, Plus, Send, Trash2, X } from 'lucide-react'
import { useConfirmation } from '@/components/missions/confirmation'
import styles from '@/components/shell/carte-fiche.module.css'
import { Button } from '@/components/ui/button'
import { direEtat, direProduits, direServices, direType, etatDe, ORIGINES, REGISTRES, SCHEMAS, servicesDe, stationsProches, trierReleves, typesDe, type Droits, type FichePoint, type Operation, type PointTerrain, type Registre, type TypePoint } from '@/lib/registre-terrain'
import { distance, lirePosition, type StationCarte } from '@/lib/stations-carte'
import { ChampsServices } from './champs-services'
import { COULEURS, jourDit } from './outils'
import { ReleveEditor } from './releve-editor'

export function PointFiche({ registre, point: p, socle, droits, stations, lieu, agir, supprimer, fermer }: {
  registre: Registre; point: PointTerrain; socle: boolean; droits: Droits; stations: StationCarte[]; lieu: string
  agir: (op: Operation, message: string) => Promise<void>; supprimer: () => Promise<void>; fermer: () => void
}) {
  const [mode, setMode] = useState<'LIRE' | 'RELEVE' | 'FICHE'>('LIRE'), [erreur, setErreur] = useState(''), [confirmer, fenetre] = useConfirmation()
  const { un, fin, services: avecServices } = REGISTRES[registre], hub = p.type === 'HUB'
  const etat = etatDe(p), dit = direEtat(registre, etat), couleur = COULEURS[registre][etat], services = servicesDe(p), releves = trierReleves(p.releves), proches = stationsProches(p.point, stations), duSocle = !socle && p.origine === 'COMMUN', [lng, lat] = p.point
  const essayer = async (action: () => Promise<void>) => { setErreur(''); try { await action() } catch (e) { setErreur(e instanceof Error ? e.message : 'Action impossible.') } }
  async function proposer() {
    if (await confirmer({ titre: `Proposer ce ${un} au socle commun ?`, texte: `S’il est retenu, toutes les enseignes verront sa position, son type, son repère, son accès${avecServices ? ', ses services' : ''} et la date de vos constats. Vos notes${avecServices ? '' : ', vos prix'} et votre nom restent chez vous.`, action: 'Proposer' })) await essayer(() => agir({ action: 'PROPOSER' }, 'Proposition envoyée au socle commun.'))
  }
  const plutot = `Pour un ${un} ${fin}, ajoutez plutôt un relevé « ${direEtat(registre, 'DISPARU').libelle} ».`
  async function retirer() {
    if (await confirmer({ titre: `Supprimer le ${un} ${p.code} ?`, texte: p.origine === 'COMPLETE' ? `Vos relevés sur ce ${un} sont effacés. Celui du socle commun, s’il existe encore, réapparaît.` : socle ? `Il disparaît chez toutes les enseignes, sauf celles qui l’ont complété. ${plutot}` : `Le ${un} et ses relevés sont effacés. ${plutot}`, action: 'Supprimer', danger: true })) await essayer(supprimer)
  }
  return <><header className={styles.fiche}><div><p>{direType(registre, p.type)} · {p.code}</p><h2>{p.repere}</h2></div><Button size="icon" variant="ghost" aria-label="Fermer la fiche" onClick={fermer}><X /></Button></header>
    <div className={styles.corps}>
      <p className={styles.nombre}><i style={{ background: etat === 'VU' ? couleur : 'transparent', border: `2px solid ${couleur}` }} />{dit.libelle}</p><p className={styles.aide}>{dit.aide}</p>
      {mode === 'FICHE' ? <FicheEditor registre={registre} socle={socle} point={p} onAnnuler={() => setMode('LIRE')} onEnregistrer={async data => { await agir({ action: 'FICHE', data }, 'Fiche modifiée.'); setMode('LIRE') }} />
        : mode === 'RELEVE' ? <>{duSocle && <p className={styles.message}>Votre relevé reste dans votre espace. Votre version du {un} y remplacera celle du socle.</p>}
          <ReleveEditor registre={registre} depart={etat === 'DISPARU' ? 'DISPARU' : 'VU'} onAnnuler={() => setMode('LIRE')} onEnregistrer={async (releve, point) => { await agir({ action: 'RELEVE', data: { releve, point } }, 'Relevé enregistré.'); setMode('LIRE') }} /></>
        : <>
          <p>{lieu}{p.acces && <><br />{p.acces}</>}</p>
          {avecServices && <p>{p.reseau && <><strong>{p.reseau}</strong><br /></>}{services.length ? direServices(services) : <small>Services non relevés</small>}</p>}
          <p><a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`}>Y aller<ExternalLink className="h-3.5 w-3.5" aria-hidden /></a> <small>{lat.toFixed(6)}, {lng.toFixed(6)}</small></p>
          {!socle && <p className={styles.aide}>{hub ? 'Hub de votre enseigne, visible chez vous seulement' : ORIGINES[p.origine]}{p.proposition === 'PROPOSE' ? ' · proposé au socle commun, réponse attendue' : p.proposition === 'REFUSE' ? ' · proposition non retenue' : ''}</p>}
          <h3>Stations les plus proches</h3>
          {proches.length ? <ul className={styles.liste}>{proches.map(({ station: s, km }) => <li key={s.id} className={styles.placer}><i style={{ background: s.brandColor }} /><span>{s.name}<small>{s.brandName}</small></span><b>{distance(km)}</b></li>)}</ul> : <p className={styles.aide}>Aucune station à position sûre.</p>}
          <h3>Relevés · {releves.length}</h3>
          <ul className={styles.liste}>{releves.map(r => <li key={r.id} className={styles.axe}><div className={styles.placer}><span><strong>{jourDit(r.le)}</strong> · {direEtat(registre, r.etat).libelle}</span>
            {!duSocle && droits.modifier && releves.length > 1 && r.saisiPar !== 'Une enseigne' && (socle || r.saisiPar !== 'BLACK BARIL') && <Button size="icon" variant="ghost" aria-label={`Retirer le relevé du ${jourDit(r.le)}`} onClick={async () => { if (await confirmer({ titre: `Retirer le relevé du ${jourDit(r.le)} ?`, texte: 'À utiliser pour une erreur de saisie. Le retrait reste dans l’historique.', action: 'Retirer', danger: true })) await essayer(() => agir({ action: 'RETIRER_RELEVE', data: { id: r.id } }, 'Relevé retiré.')) }}><Trash2 /></Button>}</div>
            {r.produits.length > 0 && <small>{direProduits(r)}</small>}{r.note && <small>{r.note}</small>}<small>{[r.source, `saisi par ${r.saisiPar}`].filter(Boolean).join(' · ')}</small></li>)}</ul>
          {erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}
          <div className={styles.placer}>
            {droits.modifier && <Button size="sm" onClick={() => setMode('RELEVE')}><Plus aria-hidden />{duSocle ? 'Ajouter mon relevé' : 'Ajouter un relevé'}</Button>}
            {droits.modifier && !duSocle && <Button size="sm" variant="outline" onClick={() => setMode('FICHE')}><Pencil aria-hidden />Modifier</Button>}
            {!socle && droits.modifier && p.origine === 'PRIVE' && !hub && p.proposition !== 'PROPOSE' && <Button size="sm" variant="outline" onClick={() => void proposer()}><Send aria-hidden />Proposer au socle</Button>}
            {droits.supprimer && !duSocle && <Button size="sm" variant="outline" onClick={() => void retirer()}><Trash2 aria-hidden />Supprimer</Button>}
          </div></>}
    </div>{fenetre}</>
}

function FicheEditor({ registre, socle, point: p, onAnnuler, onEnregistrer }: { registre: Registre; socle: boolean; point: PointTerrain; onAnnuler: () => void; onEnregistrer: (f: FichePoint) => Promise<void> }) {
  const [repere, setRepere] = useState(p.repere), [type, setType] = useState(p.type), [acces, setAcces] = useState(p.acces), [services, setServices] = useState(p.services), [reseau, setReseau] = useState(p.reseau), [position, setPosition] = useState(`${p.point[1]}, ${p.point[0]}`), [erreur, setErreur] = useState(''), [occupe, setOccupe] = useState(false)
  async function enregistrer(e: FormEvent) {
    e.preventDefault()
    const lu = SCHEMAS[registre].fiche.safeParse({ repere, type, acces, services, reseau, point: lirePosition(position) ?? undefined })
    if (!lu.success) { setErreur(lu.error.issues[0].path[0] === 'point' ? 'Position illisible. Exemple : 35.674684, 10.094902.' : lu.error.issues[0].message); return }
    setOccupe(true); setErreur('')
    try { await onEnregistrer(lu.data) } catch (x) { setErreur(x instanceof Error ? x.message : 'Enregistrement indisponible.'); setOccupe(false) }
  }
  return <form className={styles.saisie} style={{ width: '100%', padding: 0 }} onSubmit={enregistrer} noValidate>
    <label>Repère<input maxLength={120} value={repere} onChange={e => setRepere(e.target.value)} /></label>
    <label>Type<select value={type} onChange={e => setType(e.target.value as TypePoint)}>{typesDe(registre, socle).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    {REGISTRES[registre].services && <ChampsServices services={services} reseau={reseau} onServices={setServices} onReseau={setReseau} />}
    <label>Accès (facultatif)<input maxLength={200} value={acces} placeholder="Comment le trouver" onChange={e => setAcces(e.target.value)} /></label>
    <label>Position<input value={position} onChange={e => setPosition(e.target.value)} /></label>
    {erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}
    <footer className={styles.actions}><Button type="button" size="sm" variant="outline" disabled={occupe} onClick={onAnnuler}>Annuler</Button><Button type="submit" size="sm" disabled={occupe}><Check aria-hidden />{occupe ? 'Enregistrement…' : 'Enregistrer'}</Button></footer>
  </form>
}
