'use client'
import { useRef, useState } from 'react'
import { Camera } from 'lucide-react'
import { GENRES, jourDe, type EspaceRegie, type Genre } from '@/lib/suivi-affichage'
import { envoyerFormulaire, preparerPhoto, type PhotoPrete } from './photo'

/** Une photo à la fois. Sa date vient du téléphone quand il l'a écrite dedans ; sinon la régie la déclare, et l'enseigne le sait. */
export function AjoutPhoto({ face, debut, fin, fait }: { face: EspaceRegie['faces'][number]; debut: string; fin: string; fait: (dit: string) => Promise<void> }) {
  const choix = useRef<HTMLInputElement>(null), [genre, setGenre] = useState<Genre>('PRES'), [photo, setPhoto] = useState<PhotoPrete | null>(null), [le, setLe] = useState(''), [erreur, setErreur] = useState(''), [busy, setBusy] = useState(false)
  const vider = () => { if (photo) URL.revokeObjectURL(photo.apercu); setPhoto(null); setLe('') }
  async function prendre(fichier: File | undefined) {
    if (!fichier) return
    vider(); setErreur(''); setBusy(true)
    try { const p = await preparerPhoto(fichier); setPhoto(p); setLe(p.le ?? '') } catch (e) { setErreur(e instanceof Error ? e.message : 'Photo illisible.') } finally { setBusy(false) }
  }
  const hors = le && (le < debut || le > fin)
  async function envoyer() {
    if (!photo || !le) return
    setBusy(true); setErreur('')
    const refus = await envoyerFormulaire('/api/regie/photos', { panneauId: face.panneauId, faceId: face.faceId, genre, le, dateLue: photo.le !== null, position: photo.position }, photo.image)
    setBusy(false)
    if (refus) { setErreur(refus); return }
    vider(); setGenre(genre === 'PRES' ? 'LOIN' : 'PRES'); await fait(`Photo envoyée pour ${face.code}.`)
  }
  return <div className="rg-ajout">
    <div className="rg-choix" role="radiogroup" aria-label="Type de photo">{(Object.keys(GENRES) as Genre[]).map(g => <button key={g} type="button" role="radio" aria-checked={genre === g} onClick={() => setGenre(g)}>{GENRES[g]}</button>)}</div>
    <input ref={choix} type="file" accept="image/*" hidden onChange={e => { void prendre(e.target.files?.[0]); e.target.value = '' }} />
    {!photo ? <button type="button" className="tx-btn tx-btn-principal rg-court" disabled={busy} onClick={() => choix.current?.click()}><Camera aria-hidden />{busy ? 'Lecture…' : 'Choisir une photo'}</button> : <div className="rg-prete"><img src={photo.apercu} alt="Photo choisie" /><div>
      {photo.le ? <p>Prise le <strong>{jourDe(photo.le)}</strong>, d’après la photo.</p> : <label>Cette photo ne dit pas sa date. Prise le<input className="tx-champ" type="date" min={debut} max={fin} value={le} onChange={e => setLe(e.target.value)} /></label>}
      {hors && <p className="tx-erreur">Cette date est en dehors des semaines louées.</p>}
      <button type="button" className="tx-btn tx-btn-principal" disabled={busy || !le || !!hors} onClick={() => void envoyer()}>{busy ? 'Envoi…' : 'Envoyer cette photo'}</button><button type="button" className="tx-btn tx-btn-discret" disabled={busy} onClick={vider}>En choisir une autre</button></div></div>}
    {erreur && <p className="tx-erreur" role="alert">{erreur}</p>}
  </div>
}
