'use client'

import { useRef, useState, type FormEvent } from 'react'
import { Check, Download, FileUp, MapPin, Trash2, X } from 'lucide-react'
import styles from '@/components/shell/carte-fiche.module.css'
import { Button } from '@/components/ui/button'
import { direEtat, lireListe, MAX_AJOUT, REGISTRES, SCHEMAS, separerServices, typesDe, voisins, type Etat, type PointTerrain, type Registre, type Service, type TypePoint } from '@/lib/registre-terrain'
import { distance, type Point } from '@/lib/stations-carte'
import { ChampsServices } from './champs-services'
import { lireClasseur, telechargerModele, type LigneImportee } from './import-points'
import { aujourdhui } from './outils'

type Brouillon = { cle: number; point: Point; repere: string; type: TypePoint; services: Service[]; inconnus: string[]; reseau: string; acces: string; le?: string; source?: string }

/** Un point ou cent : on colle des positions, on lit un classeur ou on clique sur la carte, puis on relit chaque ligne. */
export function AjoutPoints({ registre, points, socle, enseigne, placement, onPlacement, recevoir, onFermer, onEnregistrer }: {
  registre: Registre; points: PointTerrain[]; socle: boolean; enseigne: string; placement: boolean; onPlacement: (v: boolean) => void
  /** La carte transmet ici le point cliqué. */
  recevoir: (f: ((p: Point) => void) | null) => void; onFermer: () => void; onEnregistrer: (points: unknown[]) => Promise<void>
}) {
  const { un, des, defaut, services: avecServices } = REGISTRES[registre]
  const [lignes, setLignes] = useState<Brouillon[]>([]), [colle, setColle] = useState(''), [rejets, setRejets] = useState<string[]>([]), [erreur, setErreur] = useState(''), [occupe, setOccupe] = useState(false)
  const [etat, setEtat] = useState<Extract<Etat, 'REPERE' | 'VU'>>('REPERE'), [le, setLe] = useState(aujourdhui), [source, setSource] = useState('')
  const suite = useRef(1), fichier = useRef<HTMLInputElement>(null)
  const ajouter = (recues: LigneImportee[], refus: string[] = []) => {
    const neuves = recues.map(l => ({ ...l, cle: suite.current++, type: l.type ?? defaut, services: l.services ?? [], inconnus: l.inconnus ?? [], reseau: l.reseau ?? '', acces: l.acces ?? '' }))
    setLignes(l => [...l, ...neuves].slice(0, MAX_AJOUT)); setRejets(refus); setErreur('')
  }
  const mettre = (cle: number, patch: Partial<Brouillon>) => setLignes(l => l.map(b => b.cle === cle ? { ...b, ...patch } : b))
  function lire() { const lu = lireListe(colle); ajouter(avecServices ? lu.lignes.map(l => ({ ...l, ...separerServices(l.repere) })) : lu.lignes, lu.rejets); setColle(lu.rejets.join('\n')) }
  async function lireFichier(f: File | undefined) {
    if (!f) return
    try { const lu = await lireClasseur(registre, f); ajouter(lu.lignes, lu.rejets) } catch { setErreur('Ce fichier n’a pas pu être lu. Utilisez un classeur Excel ou un fichier CSV.') }
    if (fichier.current) fichier.current.value = ''
  }
  function placer() { const actif = !placement; recevoir(actif ? p => { ajouter([{ point: p, repere: '' }]); recevoir(null); onPlacement(false) } : null); onPlacement(actif) }
  async function enregistrer(e: FormEvent) {
    e.preventDefault()
    const lu = SCHEMAS[registre].ajout.safeParse({ points: lignes.map(({ cle: _c, inconnus: _i, le: date, source: origine, ...f }) => ({ ...f, releve: { etat, le: date ?? le, source: origine || source, note: '', produits: [] } })) })
    if (!lu.success) { const i = lu.error.issues[0], n = i.path[1]; setErreur(lignes.length ? `${typeof n === 'number' ? `Ligne ${n + 1} : ` : ''}${i.message}` : `Ajoutez au moins un ${un}.`); return }
    setOccupe(true); setErreur('')
    try { await onEnregistrer(lu.data.points) } catch (x) { setErreur(x instanceof Error ? x.message : 'Enregistrement indisponible.') } finally { setOccupe(false) }
  }
  return <form className={styles.saisie} onSubmit={enregistrer} noValidate>
    <header className={styles.fiche}><div><p>{socle ? 'Socle commun · visible de toutes les enseignes' : `Visible par ${enseigne} seulement`}</p><h2>Ajouter des {des}</h2></div>
      <Button type="button" size="icon" variant="ghost" aria-label="Fermer la saisie" onClick={onFermer}><X /></Button></header>
    <p className={styles.alerte}>On note un lieu, jamais une personne : ni nom, ni téléphone, ni plaque.</p>
    <label>Positions copiées, une par ligne<textarea value={colle} placeholder={avecServices ? '35.674684, 10.094902 ; face au marché ; pneus, vidange' : '35.674684, 10.094902 ; sortie de ville, côté droit'} onChange={e => setColle(e.target.value)} /></label>
    <div className={styles.placer}><Button type="button" size="sm" disabled={!colle.trim()} onClick={lire}>Lire ces positions</Button>
      <Button type="button" size="sm" variant={placement ? 'default' : 'outline'} aria-pressed={placement} onClick={placer}><MapPin aria-hidden />Placer sur la carte</Button>
      <Button type="button" size="sm" variant="outline" onClick={() => fichier.current?.click()}><FileUp aria-hidden />Lire un fichier Excel</Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => void telechargerModele(registre)}><Download aria-hidden />Modèle</Button>
      <input ref={fichier} type="file" accept=".xlsx,.xls,.csv" hidden aria-label={`Fichier de ${des}`} onChange={e => void lireFichier(e.target.files?.[0])} /></div>
    {rejets.length > 0 && <p className={styles.alerte}>{rejets.length} ligne{rejets.length > 1 ? 's' : ''} non lue{rejets.length > 1 ? 's' : ''} : {rejets.slice(0, 3).join(' · ')}{rejets.length > 3 ? '…' : ''}{rejets.some(r => /goo\.gl/i.test(r)) && ' Un lien court ne contient pas la position : ouvrez-le, puis copiez les coordonnées.'}</p>}
    <label>Comment les connaissez-vous ?<select value={etat} onChange={e => setEtat(e.target.value as typeof etat)}><option value="REPERE">{direEtat(registre, 'REPERE').libelle}</option><option value="VU">{direEtat(registre, 'VU').libelle}</option></select></label>
    <p className={styles.aide}>{direEtat(registre, etat).aide}</p>
    <div className={styles.paire}><label>Date du constat<input type="date" max={aujourdhui()} value={le} onChange={e => setLe(e.target.value)} /></label><label>Source (facultatif)<input maxLength={120} value={source} placeholder="En ligne, enquêteur…" onChange={e => setSource(e.target.value)} /></label></div>
    {lignes.length > 0 && <strong>{lignes.length} {lignes.length > 1 ? des : un} à enregistrer</strong>}
    {lignes.map((b, i) => { const [proche] = voisins(b.point, points), jumeau = lignes.findIndex(x => x !== b && voisins(b.point, [{ point: x.point } as PointTerrain]).length > 0)
      return <fieldset key={b.cle} className={styles.axe}><div className={styles.placer}><small>{i + 1}. {b.point[1].toFixed(6)}, {b.point[0].toFixed(6)}</small><Button type="button" size="icon" variant="ghost" aria-label={`Retirer la ligne ${i + 1}`} onClick={() => setLignes(l => l.filter(x => x !== b))}><Trash2 /></Button></div>
        <div className={styles.paire}><label>Repère<input maxLength={120} value={b.repere} placeholder="Près de…" onChange={e => mettre(b.cle, { repere: e.target.value })} /></label>
          <label>Type<select value={b.type} onChange={e => mettre(b.cle, { type: e.target.value as TypePoint })}>{typesDe(registre, socle).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div>
        {avecServices && <ChampsServices replie services={b.services} reseau={b.reseau} onServices={services => mettre(b.cle, { services })} onReseau={reseau => mettre(b.cle, { reseau })} />}
        {b.inconnus.length > 0 && <p className={styles.alerte}>Service non reconnu : {b.inconnus.join(', ')}. Cochez le plus proche, ou laissez.</p>}
        {proche ? <p className={styles.alerte}>Déjà connu à {distance(proche.km)} : {proche.point.repere} ({proche.point.code}). Retirez cette ligne si c’est le même.</p> : jumeau >= 0 && <p className={styles.alerte}>Même endroit que la ligne {jumeau + 1}.</p>}</fieldset> })}
    {erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}
    <footer className={styles.actions}><Button type="button" variant="outline" onClick={onFermer} disabled={occupe}>Annuler</Button><Button type="submit" disabled={occupe || !lignes.length}><Check aria-hidden />{occupe ? 'Enregistrement…' : 'Enregistrer'}</Button></footer>
  </form>
}
