'use client'
import { useState } from 'react'
import { tapi } from '@/components/terrain/api'
import { reponseSchema, type EspaceRegie } from '@/lib/suivi-affichage'
import { ChampsEtat, type EtatFace } from './champs'

export function ReponseFace({ face: f, fait }: { face: EspaceRegie['faces'][number]; fait: (dit: string) => Promise<void> }) {
  const r = f.reponse, [ouvert, setOuvert] = useState(!r), [disponible, setDisponible] = useState<boolean | undefined>(r?.disponible), [etat, setEtat] = useState<EtatFace>({ orientation: r?.orientation ?? null, eclairage: r?.eclairage ?? null, basM: r?.basM ?? null }), [note, setNote] = useState(r?.note ?? ''), [erreur, setErreur] = useState(''), [busy, setBusy] = useState(false)
  async function envoyer() {
    const lu = reponseSchema.safeParse({ panneauId: f.panneauId, faceId: f.faceId, disponible, ...etat, note })
    if (!lu.success) { setErreur(lu.error.issues[0].message); return }
    setBusy(true); setErreur('')
    const d = await tapi('/api/regie/espace', { method: 'POST', body: JSON.stringify(lu.data) })
    setBusy(false)
    if (!d.ok) { setErreur(d.error); return }
    setOuvert(false); await fait(`Réponse envoyée pour ${f.code}.`)
  }
  return <section><h3>Votre réponse</h3>
    {!ouvert && r ? <p className="rg-reponse"><strong>{r.disponible ? 'Disponible' : 'Pas disponible'}</strong> à ces dates. <button type="button" className="rg-lien" onClick={() => setOuvert(true)}>Modifier</button></p> : <div className="tx-formulaire rg-form">
      <div className="rg-choix" role="radiogroup" aria-label="Disponibilité"><button type="button" role="radio" aria-checked={disponible === true} onClick={() => setDisponible(true)}>Disponible à ces dates</button><button type="button" role="radio" aria-checked={disponible === false} onClick={() => setDisponible(false)}>Pas disponible</button></div>
      {disponible && <ChampsEtat etat={etat} mettre={setEtat} />}
      <label className="rg-large">Précision (facultatif)<input className="tx-champ" maxLength={200} value={note} onChange={e => setNote(e.target.value)} placeholder="Libre à partir du 12/01" /></label>
      {erreur && <p className="tx-erreur rg-large" role="alert">{erreur}</p>}
      <button type="button" className="tx-btn tx-btn-principal rg-court" disabled={busy || disponible === undefined} onClick={() => void envoyer()}>{busy ? 'Envoi…' : 'Envoyer la réponse'}</button>
    </div>}
  </section>
}
