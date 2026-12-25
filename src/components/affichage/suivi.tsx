'use client'

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ChevronRight, Copy, Link2 } from 'lucide-react'
import { toast } from 'sonner'
import tables from '@/components/competition/competition.module.css'
import { envoyer } from '@/components/mouvements/envoyer'
import page from '@/components/shell/carte-fiche.module.css'
import { Button } from '@/components/ui/button'
import { direVu, type EspaceAffichage, type Panneau } from '@/lib/affichage'
import { adresseDe, dt, type NomLieu } from '@/lib/affichage-exports'
import { cleFace, direRegie, finDe, type Campagne, type Vue } from '@/lib/campagnes'
import type { Facture } from '@/lib/factures'
import { ETATS, GENRES, jourDe, suivre, type AccesRegie, type EspaceSuivi, type EtatSemaine, type Photo } from '@/lib/suivi-affichage'
import styles from './affichage.module.css'
import { ATraiter } from './a-traiter'
import { Factures } from './factures'

/** Ce qui est prouvé, ce qui reste à regarder, ce qui manque : une couleur pour chacun, partout. */
const TEINTES: Record<EtatSemaine, string> = { PROUVEE: 'var(--c-green-strong)', VUE: 'var(--c-green-strong)', RECUE: 'var(--c-amber-deep)', ATTENDUE: 'var(--c-ink-muted)', EN_RETARD: 'var(--c-terra-ink)', ABSENTE: 'var(--c-terra-ink)', A_VENIR: 'var(--c-line-2)' }
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`

export function Suivi({ campagne: c, espace, vues, lire, nom, fermer, recharger }: { campagne: Campagne; espace: EspaceAffichage; vues: Vue[]; lire: (p: Panneau) => Vue[]; nom: NomLieu; fermer: () => void; recharger: () => Promise<void> }) {
  const [d, setD] = useState<EspaceSuivi | null>(null), [erreur, setErreur] = useState(''), [ouverte, setOuverte] = useState<string | null>(null), [semaine, setSemaine] = useState<string | null>(null), [liens, setLiens] = useState<Record<string, string>>({}), [occupe, setOccupe] = useState(false)
  const charger = useCallback(async () => {
    const r = await fetch(`/api/affichage/suivi?campagne=${encodeURIComponent(c.id)}`, { cache: 'no-store' }), x = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(x.error ?? 'Suivi indisponible.')
    setD(x.resultat); setErreur('')
  }, [c.id])
  useEffect(() => { charger().catch(e => setErreur(e.message)) }, [charger])
  // Une régie invitée mais pas encore connectée peut demander son code à tout moment : il doit apparaître ici sans recharger.
  const enAttente = !!d?.acces.some(a => !a.connectee)
  useEffect(() => { if (!enAttente) return; const t = setInterval(() => { if (!document.hidden) charger().catch(() => {}) }, 8000); return () => clearInterval(t) }, [enAttente, charger])
  async function agir(corps: object, dit: string, parc = false) {
    setOccupe(true)
    try { const r = await envoyer('/api/affichage/suivi', 'PATCH', { campagne: c.id, ...corps }) as { resultat: unknown }; if (dit) toast.success(dit); await Promise.all([charger(), parc && recharger()]); return r.resultat }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Action impossible.'); await Promise.all([charger().catch(() => {}), parc && recharger()]) } finally { setOccupe(false) }
  }
  async function enregistrerFactures(factures: Facture[]) {
    const { id, version, auteur: _a, modifieeLe: _m, ...data } = c
    setOccupe(true)
    try { await envoyer('/api/affichage/campagnes', 'PATCH', { id, version, data: { ...data, factures } }); await recharger(); return true } catch (e) { toast.error(e instanceof Error ? e.message : 'Enregistrement impossible.'); return false } finally { setOccupe(false) }
  }
  const parPanneau = useMemo(() => new Map(espace.panneaux.map(p => [p.id, p])), [espace]), modifier = espace.droits.modifier
  const s = useMemo(() => d && suivre(c, d.depots, (p, f) => parPanneau.get(p)?.constats.filter(x => x.faceId === f) ?? [], espace.marque, d.jour), [c, d, parPanneau, espace.marque])
  const tete = <div className={styles.tete}><div><button type="button" className={page.lien} onClick={fermer}><ArrowLeft className="mr-1 inline h-4 w-4" aria-hidden />Campagnes</button><h2 className={page.titre} style={{ marginBottom: 0 }}>{c.nom}</h2><p className={page.aide}>{c.debut ? `Du ${jourDe(c.debut)} au ${jourDe(finDe(c.debut, c.semaines)!)}, ${pluriel(c.semaines, 'semaine')}` : 'Dates à fixer'}</p></div></div>
  if (!d || !s) return <div className={page.page}>{tete}{erreur ? <p role="alert" className={page.erreur}>{erreur}</p> : <p role="status" className={page.vide}>Chargement…</p>}</div>
  const t = s.total, regies = [...s.regies].sort((a, b) => b.commande - a.commande), copier = (lien: string) => navigator.clipboard.writeText(lien).then(() => toast.success('Lien copié.'), () => toast.error('Copie refusée : sélectionnez le lien à la main.'))
  return <div className={page.page}>
    {tete}
    {!c.debut && <p className={page.alerte}>Fixez la date de début dans le simulateur : sans elle, aucune photo n’est attendue. Les régies peuvent déjà dire si leurs faces sont libres.</p>}
    <dl className={styles.comptes}>
      <div><dt>Commandé HT</dt><dd>{dt(t.commande)}</dd></div><div style={{ '--avis': TEINTES.PROUVEE } as React.CSSProperties}><dt>Prouvé</dt><dd>{dt(t.prouve)}</dd></div><div style={{ '--avis': TEINTES.RECUE } as React.CSSProperties}><dt>Photos à contrôler</dt><dd>{dt(t.aControler)}</dd></div><div style={{ '--avis': TEINTES.EN_RETARD } as React.CSSProperties}><dt>Sans preuve</dt><dd>{dt(t.sansPreuve)}</dd></div>
      <div><dt>Facturé HT</dt><dd>{dt(t.facture)}{t.ecart > 0 && <small>{dt(t.ecart)} de plus que prouvé</small>}</dd></div>
    </dl>
    <ATraiter campagne={c} jour={d.jour} depots={d.depots} suivi={s} parPanneau={parPanneau} lire={lire} nom={nom} modifier={modifier} occupe={occupe} agir={agir} />
    <section><h3 className={page.titre}>Par régie</h3><div className={tables.scroll}><table className={tables.table}><thead><tr><th aria-label="Développer" />{['Régie', 'Faces', 'Commandé HT', 'Prouvé', 'À contrôler', 'Sans preuve', 'Facturé HT', 'Accès'].map(x => <th key={x} scope="col">{x}</th>)}</tr></thead><tbody>
      {regies.map(r => { const ici = ouverte === r.regie, acces = d.acces.find(a => a.regie === r.regie), faces = s.faces.filter(f => f.regie === r.regie); return <Fragment key={r.regie}><tr data-expanded={ici}>
        <td><button type="button" className={tables.chevron} aria-label={`${ici ? 'Replier' : 'Développer'} ${direRegie(r.regie)}`} aria-expanded={ici} onClick={() => setOuverte(ici ? null : r.regie)}><ChevronRight className={ici ? tables.rotated : ''} aria-hidden /></button></td>
        <td><strong>{direRegie(r.regie)}</strong></td><td className={tables.nombre}>{faces.length}</td><td className={tables.nombre}>{dt(r.commande)}</td><td className={tables.nombre}>{dt(r.prouve)}</td><td className={tables.nombre}>{dt(r.aControler)}</td><td className={tables.nombre}>{dt(r.sansPreuve)}</td>
        <td className={tables.nombre}>{dt(r.facture)}{r.ecart > 0 && <small style={{ color: 'var(--destructive)' }}>{dt(r.ecart)} de plus que prouvé</small>}</td>
        <td>{acces?.code ? <strong>Code {acces.code.valeur}</strong> : acces ? acces.connectee ? 'Connectée' : 'Lien créé, pas encore ouvert' : 'Pas invitée'}</td>
      </tr>{ici && <tr className={tables.nested}><td colSpan={9}><div className={page.page}>
        <Acces regie={r.regie} acces={acces} lien={liens[r.regie]} modifier={modifier && faces.length > 0} occupe={occupe} copier={copier}
          inviter={async () => { const l = await agir({ action: 'INVITER', regie: r.regie }, ''); if (typeof l === 'string') setLiens(x => ({ ...x, [r.regie]: l })) }}
          fermer={async a => { await agir({ action: 'FERMER', id: a.id }, `Accès de ${r.regie} fermé.`); setLiens(({ [r.regie]: _, ...x }) => x) }} />
        {faces.length > 0 && <table className={tables.trouStations}><thead><tr>{['Face', 'Adresse', 'Réponse de la régie', 'Semaines', 'Coût HT'].map(x => <th key={x}>{x}</th>)}</tr></thead><tbody>{faces.map(f => { const cle = cleFace(f), p = parPanneau.get(f.panneauId), x = f.semaines.find(w => `${cle}|${w.semaine.rang}` === semaine); return <Fragment key={cle}><tr>
          <td><strong style={{ whiteSpace: 'nowrap' }}>{f.code}</strong></td><td>{p ? adresseDe(p, nom) : 'Panneau supprimé ou hors de votre périmètre'}</td><td>{!f.reponse ? 'Pas encore' : f.reponse.donnees.disponible ? 'Disponible' : <strong style={{ color: 'var(--destructive)' }}>Pas disponible</strong>}{f.reponse?.donnees.note && <small>{f.reponse.donnees.note}</small>}</td>
          <td><span className={styles.semaines}>{f.semaines.map(w => { const id = `${cle}|${w.semaine.rang}`; return <button key={id} type="button" aria-pressed={semaine === id} aria-label={`Semaine ${w.semaine.rang + 1} : ${ETATS[w.etat]}`} title={`Semaine ${w.semaine.rang + 1}, du ${jourDe(w.semaine.de)} au ${jourDe(w.semaine.a)} : ${ETATS[w.etat]}`} style={{ '--avis': TEINTES[w.etat] } as React.CSSProperties} onClick={() => setSemaine(semaine === id ? null : id)}>{w.semaine.rang + 1}</button> })}{!f.semaines.length && '—'}</span></td><td className={tables.nombre} style={{ whiteSpace: 'nowrap' }}>{dt(f.cout)}</td>
        </tr>{x && <tr><td colSpan={5}><p style={{ margin: '4px 0 8px' }}><strong style={{ color: TEINTES[x.etat] === 'var(--c-line-2)' ? undefined : TEINTES[x.etat] }}>{ETATS[x.etat]}.</strong> Semaine {x.semaine.rang + 1}, du {jourDe(x.semaine.de)} au {jourDe(x.semaine.a)}. {direEtat(x.etat, x.semaine.limite, p?.constats.find(k => k.faceId === f.faceId && k.le >= x.semaine.de && k.le <= x.semaine.a)?.vu)}</p><Vignettes photos={x.photos} /></td></tr>}</Fragment> })}</tbody></table>}
        <Factures regie={r.regie} compte={r} factures={c.factures} modifier={modifier} occupe={occupe} enregistrer={enregistrerFactures} />
      </div></td></tr>}</Fragment> })}</tbody></table></div>
      <p className={page.aide}>Une semaine est prouvée quand vous avez accepté une photo de près et une de loin, ou quand vous avez noté vous-même votre affiche dans « Parc et carte ». Votre constat l’emporte toujours sur les photos. Chaque semaine louée vaut une part égale du coût de la face.</p></section>
  </div>
}
const direEtat = (e: EtatSemaine, limite: string, vu?: string) => ({ PROUVEE: 'Photos de près et de loin acceptées.', VUE: 'Votre équipe a vu votre affiche sur place.', RECUE: 'Les deux photos sont là, à vous de les contrôler.', ATTENDUE: `Photos attendues avant le ${jourDe(limite)}.`, EN_RETARD: `Il manque des photos, attendues avant le ${jourDe(limite)}.`, ABSENTE: `Votre équipe a noté sur place : ${vu ? direVu(vu).toLowerCase() : 'autre chose'}.`, A_VENIR: 'Pas encore commencée.' })[e]
export const Vignettes = ({ photos }: { photos: Photo[] }) => photos.length ? <ul className={styles.photos}>{photos.map(p => <li key={p.id}><VignettePhoto photo={p} />{p.etat !== 'RECU' && <small style={{ color: p.etat === 'REFUSE' ? 'var(--destructive)' : TEINTES.PROUVEE }}>{p.etat === 'REFUSE' ? `Refusée : ${p.motif}` : `Acceptée par ${p.traitePar}`}</small>}</li>)}</ul> : null
/** Trop loin du panneau pour l'avoir photographié : à dire, sans refuser à la place de l'enseigne. */
const LOIN_M = 300
export const VignettePhoto = ({ photo: p }: { photo: Photo }) => <><a href={`/api/affichage/photos/${p.id}`} target="_blank" rel="noreferrer"><img src={`/api/affichage/photos/${p.id}`} alt={GENRES[p.genre]} loading="lazy" /></a><strong>{p.genre === 'PRES' ? 'De près' : 'De loin'}</strong><small>{jourDe(p.le)}, {p.dateLue ? 'date lue dans la photo' : 'date déclarée par la régie'}</small><small style={p.metres !== null && p.metres > LOIN_M ? { color: 'var(--destructive)' } : undefined}>{p.metres === null ? 'Lieu absent de la photo' : `Prise à ${p.metres > 1000 ? `${String(Math.round(p.metres / 100) / 10).replace('.', ',')} km` : `${p.metres} m`} du panneau`}</small></>

function Acces({ regie, acces, lien, modifier, occupe, copier, inviter, fermer }: { regie: string; acces?: AccesRegie; lien?: string; modifier: boolean; occupe: boolean; copier: (l: string) => void; inviter: () => Promise<void>; fermer: (a: AccesRegie) => Promise<void> }) {
  if (!regie) return <p className={page.aide}>La régie de ces panneaux n’est pas connue : écrivez son nom sur leur fiche, puis remettez les faces dans la campagne.</p>
  return <div className={styles.acces}>
    <div><p><strong>{acces?.code ? `Code à dicter à ${regie} : ${acces.code.valeur}` : acces?.connectee ? `${regie} est connectée` : acces ? `${regie} n’a pas encore ouvert son lien` : `${regie} n’est pas invitée`}</strong></p>
      <p className={page.aide}>{acces?.code ? 'Donnez-le de vive voix, seulement à la personne que vous connaissez. Il reste valable 10 minutes.' : 'Elle voit une seule page : cette campagne, ses faces et ses prix. Ni vos stations, ni votre budget, ni votre avis, ni les autres régies.'}</p>
      {lien && <p className={styles.lienRegie}><code>{lien}</code><Button size="sm" variant="outline" onClick={() => copier(lien)}><Copy aria-hidden />Copier</Button></p>}
      {lien && <p className={page.aide}>Envoyez ce lien vous-même. Il ne sera plus affiché après cette page.</p>}</div>
    {modifier && <span className={styles.groupe}><Button size="sm" variant={acces ? 'outline' : 'default'} disabled={occupe} onClick={() => void inviter()}><Link2 aria-hidden />{acces ? 'Nouveau lien' : `Inviter ${regie}`}</Button>{acces && <Button size="sm" variant="outline" disabled={occupe} onClick={() => void fermer(acces)}>Fermer l’accès</Button>}</span>}
  </div>
}
