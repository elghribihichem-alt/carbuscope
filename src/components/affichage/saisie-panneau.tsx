'use client'

import { useState, type FormEvent } from 'react'
import { Check, MapPin, X } from 'lucide-react'
import { envoyer } from '@/components/mouvements/envoyer'
import styles from '@/components/shell/carte-fiche.module.css'
import { Button } from '@/components/ui/button'
import { ajoutSchema, constatSchema, correctionSchema, panneauSchema, type Panneau, type SaisieFace } from '@/lib/affichage'
import { distance, kmEntre, lirePosition, type Point } from '@/lib/stations-carte'
import { ChampsConstat, constatVide } from './champs-constat'
import { ChampsFace, faceVide } from './champs-face'

const nombreOuVide = (t: string) => t.trim() === '' ? null : Number(t.replace(',', '.'))
const saisieDe = (p: Panneau): SaisieFace[] => p.faces.map(({ id, orientation, direction, eclairage, basM }) => ({ id, orientation, direction, eclairage, basM }))

/** Un panneau repéré par l'enseigne ; ou, dans la console (`socle`), les précisions d'un panneau commun. */
export function SaisiePanneau({ panneau, panneaux, socle, enseigne, marque, point, onPoint, onFermer, onFait }: {
  panneau: Panneau | null; panneaux: Panneau[]; socle: boolean; enseigne: string; marque: string | null; point: Point | null; onPoint: (p: Point) => void; onFermer: () => void; onFait: (dit: string, id: string | null) => Promise<void>
}) {
  const [position, setPosition] = useState(''), [repere, setRepere] = useState(panneau?.repere ?? ''), [regie, setRegie] = useState(panneau?.regie ?? ''), [largeur, setLargeur] = useState(String(panneau?.faces[0].largeurM ?? '')), [hauteur, setHauteur] = useState(String(panneau?.faces[0].hauteurM ?? ''))
  const [faces, setFaces] = useState<SaisieFace[]>(panneau ? saisieDe(panneau) : [faceVide('A')]), [constat, setConstat] = useState(constatVide('A')), [erreur, setErreur] = useState(''), [occupe, setOccupe] = useState(false)
  const proche = !panneau && point ? panneaux.map(p => ({ p, km: kmEntre(p.point, point) })).sort((a, b) => a.km - b.km).find(x => x.km <= 0.05) : null
  function coller(t: string) { setPosition(t); const p = lirePosition(t); if (p) { onPoint(p); setErreur('') } else if (/goo\.gl/i.test(t)) setErreur('Ce lien court ne contient pas la position. Ouvrez-le, puis copiez les coordonnées.') }
  async function enregistrer(e: FormEvent) {
    e.preventDefault(); setErreur('')
    let action: () => Promise<unknown>
    if (socle && panneau) {
      const lu = correctionSchema.safeParse({ id: panneau.id, version: panneau.version, point: point ?? undefined, faces })
      if (!lu.success) { setErreur(lu.error.issues[0].message); return }
      action = () => envoyer('/api/super/affichage/panneaux', 'PUT', lu.data)
    } else {
      const fiche = { point: point ?? undefined, repere, regie, largeurM: nombreOuVide(largeur), hauteurM: nombreOuVide(hauteur), faces }, lu = panneauSchema.safeParse(fiche)
      if (!lu.success) { setErreur(lu.error.issues[0].message); return }
      if (panneau) action = () => envoyer('/api/affichage/panneaux', 'PATCH', { action: 'FICHE', id: panneau.id, version: panneau.version, data: lu.data })
      else {
        const vu = constat.vu ? constatSchema.safeParse(constat) : null
        if (vu && !vu.success) { setErreur(vu.error.issues[0].message); return }
        action = () => envoyer('/api/affichage/panneaux', 'POST', ajoutSchema.parse({ panneau: lu.data, constat: vu?.data ?? null }))
      }
    }
    setOccupe(true)
    try { const r = await action() as { resultat?: unknown }; await onFait(panneau ? `${panneau.code} modifié.` : 'Panneau enregistré.', panneau?.id ?? (typeof r.resultat === 'string' ? r.resultat : null)) } catch (x) { setErreur(x instanceof Error ? x.message : 'Enregistrement indisponible.'); setOccupe(false) }
  }
  return <form className={styles.saisie} onSubmit={enregistrer} noValidate>
    <header className={styles.fiche}><div><p>{socle ? 'Panneau commun, vu de toutes les enseignes' : `Visible par ${enseigne} seulement`}</p><h2>{panneau ? `Modifier ${panneau.code}` : 'Ajouter un panneau repéré'}</h2></div><Button type="button" size="icon" variant="ghost" aria-label="Fermer la saisie" onClick={onFermer}><X /></Button></header>
    <label>Position copiée<input value={position} placeholder={'35.663481, 10.091981 ou 35°39\'48.5"N 10°05\'31.1"E'} onChange={e => coller(e.target.value)} /></label>
    <p className={styles.placer}><MapPin className="h-4 w-4" aria-hidden /><small>{point ? `${point[1].toFixed(6)}, ${point[0].toFixed(6)}` : 'Ou cliquez à l’endroit exact sur la carte.'}</small></p>
    {proche && <p className={styles.alerte}>{proche.p.code} est déjà à {distance(proche.km)}. Si c’est le même panneau, notez plutôt sur sa fiche ce que vous avez vu.</p>}
    {!socle && <><label>Repère<input maxLength={160} value={repere} placeholder="Route de Sfax, avant le rond-point" onChange={e => setRepere(e.target.value)} /></label>
      {!panneau && <ChampsConstat constat={constat} faces={faces.map(f => ({ id: f.id, code: `Face ${f.id}` }))} marque={marque} onChange={setConstat} />}
      <label>Régie (si elle est écrite dessus)<input maxLength={80} value={regie} onChange={e => setRegie(e.target.value)} /></label>
      <div className={styles.paire}><label>Largeur (m)<input inputMode="decimal" value={largeur} placeholder="Si connue" onChange={e => setLargeur(e.target.value)} /></label><label>Hauteur (m)<input inputMode="decimal" value={hauteur} placeholder="Si connue" onChange={e => setHauteur(e.target.value)} /></label></div>
      <label>Nombre de faces<select value={faces.length} onChange={e => { setFaces(e.target.value === '2' ? [faces[0], faces[1] ?? faceVide('B')] : [faces[0]]); setConstat({ ...constat, faceId: 'A' }) }}><option value={1}>Une face</option><option value={2}>Deux faces</option></select></label></>}
    {faces.map((f, i) => <ChampsFace key={f.id} titre={faces.length > 1 ? `Face ${panneau ? panneau.faces[i]?.code ?? f.id : f.id}` : undefined} face={f} onChange={x => setFaces(faces.map(y => y.id === x.id ? x : y))} />)}
    <p className={styles.aide}>Laissez vide ce que vous n’avez pas relevé. Sans orientation, aucun avis n’est donné sur la face.</p>
    {erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}
    <footer className={styles.actions}><Button type="button" variant="outline" onClick={onFermer} disabled={occupe}>Annuler</Button><Button type="submit" disabled={occupe}><Check aria-hidden />{occupe ? 'Enregistrement…' : 'Enregistrer'}</Button></footer>
  </form>
}
