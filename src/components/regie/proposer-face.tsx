'use client'
import { useRef, useState } from 'react'
import { Camera } from 'lucide-react'
import { lirePosition } from '@/lib/stations-carte'
import { propositionSchema } from '@/lib/suivi-affichage'
import { ChampsEtat, enNombre, type EtatFace } from './champs'
import { envoyerFormulaire, preparerPhoto, type PhotoPrete } from './photo'

const VIDE = { position: '', repere: '', largeur: '', hauteur: '', direction: '', passages: '', prix: '', note: '' }
export function ProposerFace({ fermer, fait }: { fermer: () => void; fait: (dit: string) => Promise<void> }) {
  const [v, setV] = useState(VIDE), [etat, setEtat] = useState<EtatFace>({ orientation: null, eclairage: null, basM: null }), [photo, setPhoto] = useState<PhotoPrete | null>(null), [erreur, setErreur] = useState(''), [busy, setBusy] = useState(false), choix = useRef<HTMLInputElement>(null)
  const point = lirePosition(v.position), champ = (cle: keyof typeof VIDE) => ({ className: 'tx-champ', value: v[cle], onChange: (e: { target: { value: string } }) => setV({ ...v, [cle]: e.target.value }) })
  async function prendre(f: File | undefined) {
    if (!f) return
    setBusy(true); setErreur('')
    try { const p = await preparerPhoto(f); setPhoto(p); if (!v.position && p.position) setV(x => ({ ...x, position: `${p.position![1]}, ${p.position![0]}` })) } catch (e) { setErreur(e instanceof Error ? e.message : 'Photo illisible.') } finally { setBusy(false) }
  }
  async function envoyer() {
    if (!point) { setErreur('Collez la position du panneau.'); return }
    const lu = propositionSchema.safeParse({ point, repere: v.repere, largeurM: enNombre(v.largeur), hauteurM: enNombre(v.hauteur), direction: v.direction, ...etat, passages: enNombre(v.passages), prix: enNombre(v.prix) ?? undefined, note: v.note })
    if (!lu.success) { setErreur(lu.error.issues[0].message); return }
    setBusy(true); setErreur('')
    const refus = await envoyerFormulaire('/api/regie/propositions', lu.data, photo?.image ?? null)
    setBusy(false)
    if (refus) setErreur(refus); else await fait('Proposition envoyée à l’enseigne.')
  }
  return <div className="tx-formulaire rg-form rg-boite">
    <label className="rg-large">Position (coordonnées copiées depuis la carte de votre téléphone)<input {...champ('position')} placeholder="35.663481, 10.091981" />{v.position && !point && <small>{/goo\.gl/i.test(v.position) ? 'Ce lien court ne contient pas la position : ouvrez-le, puis copiez les coordonnées.' : 'Position non reconnue.'}</small>}</label>
    <label className="rg-large">Repère<input {...champ('repere')} maxLength={160} placeholder="Route de Sfax, avant le rond-point" /></label>
    <label>Largeur, en mètres<input {...champ('largeur')} inputMode="decimal" placeholder="4" /></label><label>Hauteur, en mètres<input {...champ('hauteur')} inputMode="decimal" placeholder="3" /></label>
    <ChampsEtat etat={etat} mettre={setEtat} />
    <label>Le conducteur qui la voit va vers…<input {...champ('direction')} maxLength={120} placeholder="Kairouan centre" /></label>
    <label>Passages par jour (si vous les avez)<input {...champ('passages')} inputMode="numeric" /></label><label>Prix des 7 jours, DT hors taxes, pose et impression comprises<input {...champ('prix')} inputMode="decimal" placeholder="600" /></label>
    <label className="rg-large">Précision (facultatif)<input {...champ('note')} maxLength={200} /></label>
    <input ref={choix} type="file" accept="image/*" hidden onChange={e => { void prendre(e.target.files?.[0]); e.target.value = '' }} />
    <div className="rg-large rg-prete">{photo && <img src={photo.apercu} alt="Photo choisie" />}<button type="button" className="tx-btn tx-btn-discret rg-court" disabled={busy} onClick={() => choix.current?.click()}><Camera aria-hidden />{photo ? 'Changer la photo' : 'Ajouter une photo'}</button></div>
    {erreur && <p className="tx-erreur rg-large" role="alert">{erreur}</p>}
    <div className="rg-large rg-actions"><button type="button" className="tx-btn tx-btn-principal rg-court" disabled={busy} onClick={() => void envoyer()}>{busy ? 'Envoi…' : 'Envoyer la proposition'}</button><button type="button" className="tx-btn tx-btn-discret rg-court" disabled={busy} onClick={fermer}>Annuler</button></div>
  </div>
}
