'use client'
/** L'écran d'une régie : la demande de l'enseigne, sa réponse sur chaque face, ses photos, et les faces qu'elle propose. */
import { useCallback, useEffect, useState } from 'react'
import { ChevronRight, LogOut, Plus } from 'lucide-react'
import { tapi } from '@/components/terrain/api'
import { GENRES, jourDe, type EspaceRegie, type Genre } from '@/lib/suivi-affichage'
import { nombre } from '@/lib/stations-carte'
import { AjoutPhoto } from './ajout-photo'
import { ProposerFace } from './proposer-face'
import { ReponseFace } from './reponse-face'

const ETATS = { RECU: 'En attente de l’enseigne', ACCEPTE: 'Acceptée', REFUSE: 'Refusée' } as const
const Etat = ({ etat, motif }: { etat: keyof typeof ETATS; motif: string }) => <span className="rg-etat" data-etat={etat}>{ETATS[etat]}{motif && ` : ${motif}`}</span>
type Ligne = EspaceRegie['faces'][number]
/** Ce qu'il reste à faire sur une face, dit en une phrase. */
function resteAFaire(f: Ligne, e: EspaceRegie) {
  if (!f.reponse) return 'Dites si elle est disponible'
  if (!f.reponse.disponible) return 'Déclarée indisponible'
  const s = f.semaines.find(x => e.jour >= x.de && e.jour <= x.a), pose = f.semaines[0]?.de
  if (!s) return pose && e.jour < pose ? `Pose le ${jourDe(pose)}` : e.debut ? 'Terminée' : 'Date de pose à fixer par l’enseigne'
  const faites = f.photos.filter(p => p.le >= s.de && p.le <= s.a && p.etat !== 'REFUSE'), manque = (Object.keys(GENRES) as Genre[]).filter(g => !faites.some(p => p.genre === g))
  return manque.length ? `${manque.length === 2 ? 'Deux photos' : `Une photo ${manque[0] === 'PRES' ? 'de près' : 'de loin'}`} avant le ${jourDe(s.limite >= e.jour ? s.limite : s.a)}` : 'Photos de la semaine envoyées'
}

export function RegieApp() {
  const [e, setE] = useState<EspaceRegie | null>(null), [erreur, setErreur] = useState<{ texte: string; code?: string } | null>(null), [ouverte, setOuverte] = useState<string | null>(null), [propose, setPropose] = useState(false), [dit, setDit] = useState('')
  const charger = useCallback(async () => { const d = await tapi<{ espace: EspaceRegie }>('/api/regie/espace'); if (d.ok) { setE(d.espace); setErreur(null) } else { setErreur({ texte: d.error, code: d.code }); if (d.code) setE(null) } }, [])
  useEffect(() => { void charger() }, [charger])
  const fait = async (texte: string) => { await charger(); setDit(texte) }
  const reprendre = async (id: string) => { const d = await tapi(`/api/regie/espace?id=${encodeURIComponent(id)}`, { method: 'DELETE' }); await charger(); if (d.ok) setDit('Envoi repris.'); else setErreur({ texte: d.error }) }
  const sortir = async () => { await tapi('/api/regie/deconnexion', { method: 'POST' }); setE(null); setErreur({ texte: 'Vous êtes déconnecté. Rouvrez le lien transmis par l’enseigne pour revenir.', code: 'SESSION' }) }
  if (!e) return <main className="tx-login">{erreur ? <div className="tx-carte"><h1>BLACK BARIL <span>Régies</span></h1><p className="tx-erreur" role="alert">{erreur.texte}</p>{!erreur.code && <button type="button" className="tx-btn tx-btn-discret" onClick={() => void charger()}>Réessayer</button>}</div> : <p role="status">Chargement…</p>}</main>
  const total = e.faces.reduce((n, f) => n + f.cout, 0), sansReponse = e.faces.filter(f => !f.reponse).length
  return <main className="tx-page rg-page">
    <header className="tx-entete"><div><small>{e.enseigne}</small><h1>{e.campagne}</h1></div><button type="button" className="tx-btn-icone" onClick={() => void sortir()} aria-label="Se déconnecter"><LogOut /></button></header>
    <dl className="rg-resume"><div><dt>Votre régie</dt><dd>{e.regie}</dd></div><div><dt>Dates</dt><dd>{e.debut && e.fin ? `Du ${jourDe(e.debut)} au ${jourDe(e.fin)}` : 'À fixer par l’enseigne'}</dd></div><div><dt>Vos faces</dt><dd>{e.faces.length}{sansReponse > 0 && <small>{sansReponse} sans réponse</small>}</dd></div><div><dt>Total hors taxes</dt><dd>{nombre(total, 3)} DT<small>Pose et impression comprises</small></dd></div></dl>
    {erreur && <p className="tx-erreur" role="alert">{erreur.texte}</p>}{dit && <p className="rg-dit" role="status">{dit}</p>}
    <section><h2>Les faces demandées</h2>
      <p className="rg-aide">Ouvrez une face pour répondre et envoyer vos photos : une de près et une de loin, dans les 48 heures après la pose, puis chaque semaine.</p>
      {e.faces.length === 0 && <p className="tx-vide">L’enseigne n’a plus de face chez vous dans cette campagne. Vous pouvez en proposer.</p>}
      <ul className="rg-liste">{e.faces.map(f => { const cle = `${f.panneauId}|${f.faceId}`, ici = ouverte === cle; return <li key={cle} data-ouverte={ici}>
        <button type="button" className="rg-ligne" aria-expanded={ici} onClick={() => { setOuverte(ici ? null : cle); setDit('') }}><ChevronRight aria-hidden /><span><strong>{f.code}</strong><small>{[f.adresse, f.format.replace(/ /g, '\u00a0')].filter(Boolean).join(', ')}</small></span><span className="rg-reste">{resteAFaire(f, e)}</span><b>{nombre(f.cout, 3)} DT</b></button>
        {ici && <div className="rg-detail">
          <p className="rg-aide">{nombre(f.prix, 3)} DT les 7 jours, {f.nbSemaines} semaine{f.nbSemaines > 1 ? 's' : ''}{f.semaines.length > 0 && `, du ${jourDe(f.semaines[0].de)} au ${jourDe(f.semaines.at(-1)!.a)}`}{f.remise > 0 && `, remise ${nombre(f.remise, 1)} %`}. Un prix à corriger se dit à l’enseigne : elle seule le modifie.</p>
          <ReponseFace face={f} fait={fait} />
          {f.semaines.length > 0 && e.jour >= f.semaines[0].de ? <section><h3>Photos</h3>
            {f.semaines.filter(s => s.de <= e.jour).reverse().map(s => { const lot = f.photos.filter(p => p.le >= s.de && p.le <= s.a); return <div key={s.rang} className="rg-semaine"><h4>Semaine {s.rang + 1}<small>du {jourDe(s.de)} au {jourDe(s.a)}</small></h4>
              {lot.length ? <ul className="rg-photos">{lot.map(p => <li key={p.id}><a href={`/api/regie/photos/${p.id}`} target="_blank" rel="noreferrer"><img src={`/api/regie/photos/${p.id}`} alt={`${GENRES[p.genre]}, ${jourDe(p.le)}`} loading="lazy" /></a><small>{p.genre === 'PRES' ? 'De près' : 'De loin'}, {jourDe(p.le)}</small><Etat etat={p.etat} motif={p.motif} />{p.etat === 'RECU' && <button type="button" className="rg-lien" onClick={() => void reprendre(p.id)}>Retirer</button>}</li>)}</ul> : <p className="rg-aide">Aucune photo.</p>}</div> })}
            <AjoutPhoto face={f} debut={f.semaines[0].de} fin={f.semaines.at(-1)!.a < e.jour ? f.semaines.at(-1)!.a : e.jour} fait={fait} />
          </section> : <p className="rg-aide">Les photos s’envoient à partir du jour de la pose.</p>}
        </div>}
      </li> })}</ul></section>
    <section><h2>Proposer une autre face</h2>
      <p className="rg-aide">Une meilleure face, ou une face pour remplacer celle qui n’est pas libre : l’enseigne la reçoit, puis accepte ou refuse.</p>
      {e.propositions.length > 0 && <ul className="rg-liste">{e.propositions.map(p => <li key={p.id} className="rg-proposee"><span><strong>{p.repere}</strong><small>{nombre(p.prix, 3)} DT les 7 jours, proposée le {jourDe(p.le)}</small></span><Etat etat={p.etat} motif={p.motif} />{p.etat === 'RECU' && <button type="button" className="rg-lien" onClick={() => void reprendre(p.id)}>Retirer</button>}</li>)}</ul>}
      {propose ? <ProposerFace fermer={() => setPropose(false)} fait={async t => { setPropose(false); await fait(t) }} /> : <button type="button" className="tx-btn tx-btn-principal rg-court" onClick={() => { setPropose(true); setDit('') }}><Plus aria-hidden />Proposer une face</button>}</section>
    <p className="tx-petit">Cette page ne montre que vos faces dans cette campagne. N’écrivez ni nom, ni téléphone, ni plaque.</p>
  </main>
}
