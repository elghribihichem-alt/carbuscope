'use client'

import { Fragment, useMemo, useState } from 'react'
import { ChevronRight, Plus, Wand2 } from 'lucide-react'
import tables from '@/components/competition/competition.module.css'
import { envoyer } from '@/components/mouvements/envoyer'
import page from '@/components/shell/carte-fiche.module.css'
import { Button } from '@/components/ui/button'
import { AVIS, bilan, direRegie, finDe, type Bilan, type Campagne, type EspaceCampagnes, type SaisieCampagne, type Vue } from '@/lib/campagnes'
import { adresseDe, dt, lectureLigne, type NomLieu } from '@/lib/affichage-exports'
import type { EspaceAffichage, Panneau } from '@/lib/affichage'
import { nombre } from '@/lib/stations-carte'
import { jourDe } from '@/lib/suivi-affichage'
import styles from './affichage.module.css'
import { BarreArgent, Parts } from './ou-va-largent'
import { Proposer } from './proposer'
import { Simulateur } from './simulateur'
import { Suivi } from './suivi'
import { PastilleAvis, type NoterOrientation } from './table-faces'

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`
const dates = (c: Campagne) => c.debut ? `Du ${jourDe(c.debut)} au ${jourDe(finDe(c.debut, c.semaines)!)}` : 'Dates à fixer'

export function Campagnes({ espace, donnees, vues, lire, nom, auteur, noter, recharger }: { espace: EspaceAffichage; donnees: EspaceCampagnes; vues: Vue[]; lire: (p: Panneau) => Vue[]; nom: NomLieu; auteur: string; noter?: NoterOrientation; recharger: () => Promise<void> }) {
  const [active, setActive] = useState<string | null>(null), [suivie, setSuivie] = useState<string | null>(null), [ouverte, setOuverte] = useState<string | null>(null), [cochees, setCochees] = useState<string[]>([]), [propose, setPropose] = useState(false), [erreur, setErreur] = useState(''), [occupe, setOccupe] = useState(false)
  const parCle = useMemo(() => new Map(vues.map(v => [v.cle, v])), [vues]), lignes = useMemo(() => donnees.campagnes.map(c => ({ c, b: bilan(c, parCle) })), [donnees, parCle]), { droits } = espace
  const campagne = donnees.campagnes.find(c => c.id === active), aSuivre = donnees.campagnes.find(c => c.id === suivie)
  async function creer(data: SaisieCampagne) {
    setOccupe(true); setErreur('')
    try { const r = await envoyer('/api/affichage/campagnes', 'POST', data) as { resultat: string }; await recharger(); setPropose(false); setActive(r.resultat) } catch (e) { setErreur(e instanceof Error ? e.message : 'Création impossible.') } finally { setOccupe(false) }
  }
  if (campagne) return <Simulateur key={campagne.id} campagne={campagne} espace={espace} vues={vues} grille={donnees.grille} nom={nom} auteur={auteur} noter={noter} fermer={() => setActive(null)} enregistree={recharger} supprimee={async () => { setActive(null); await recharger() }} />
  if (aSuivre) return <Suivi campagne={aSuivre} espace={espace} vues={vues} lire={lire} nom={nom} fermer={() => setSuivie(null)} recharger={recharger} />
  const comparees = lignes.filter(l => cochees.includes(l.c.id))
  return <div className={page.page}>
    <div className={styles.tete}><p className={page.aide} style={{ maxWidth: 720, margin: 0 }}>Choisissez des faces chez une ou plusieurs régies, chiffrez avec vos prix, et voyez où va l’argent avant de signer.</p>
      {droits.creer && <span className={styles.groupe}><Button size="sm" variant="outline" disabled={occupe} onClick={() => void creer({ nom: `Campagne du ${new Date().toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis' })}`, message: '', debut: null, semaines: 1, budget: null, remises: [], faces: [], factures: [] })}><Plus aria-hidden />Nouvelle campagne</Button><Button size="sm" onClick={() => setPropose(true)}><Wand2 aria-hidden />Proposer une campagne</Button></span>}</div>
    {erreur && !propose && <p role="alert" className={page.erreur}>{erreur}</p>}
    {lignes.length ? <div className={tables.scroll}><table className={tables.table}><thead><tr><th aria-label="Développer" /><th aria-label="Comparer" /><th>Campagne</th><th>Faces</th><th>Régies</th><th>Durée</th><th>Total HT</th><th>Où va l’argent</th><th aria-label="Actions" /></tr></thead><tbody>
      {lignes.map(({ c, b }) => { const ici = ouverte === c.id; return <Fragment key={c.id}><tr data-expanded={ici}>
        <td><button type="button" className={tables.chevron} aria-label={`${ici ? 'Replier' : 'Développer'} ${c.nom}`} aria-expanded={ici} onClick={() => setOuverte(ici ? null : c.id)}><ChevronRight className={ici ? tables.rotated : ''} aria-hidden /></button></td>
        <td><input type="checkbox" className={styles.coche} aria-label={`Comparer ${c.nom}`} checked={cochees.includes(c.id)} disabled={!cochees.includes(c.id) && cochees.length >= 3} onChange={() => setCochees(l => l.includes(c.id) ? l.filter(x => x !== c.id) : [...l, c.id])} /></td>
        <td><strong>{c.nom}</strong><small>{dates(c)}</small></td><td className={tables.nombre}>{c.faces.length}</td><td>{b.regies.map(r => direRegie(r.nom)).join(', ') || '—'}</td><td>{pluriel(c.semaines, 'semaine')}<small>{c.semaines * 7} jours</small></td>
        <td className={tables.nombre}>{dt(b.total)}{c.budget !== null && b.total > c.budget && <small style={{ color: 'var(--destructive)' }}>dépasse de {dt(b.total - c.budget)}</small>}</td><td style={{ minWidth: 150 }}>{b.lignes.length ? <BarreArgent bilan={b} /> : '—'}</td>
        <td><span className={styles.groupe}><Button size="sm" variant="outline" onClick={() => setActive(c.id)}>Ouvrir</Button><Button size="sm" variant="outline" disabled={!c.faces.length} onClick={() => setSuivie(c.id)}>Suivre</Button></span></td>
      </tr>{ici && <tr className={tables.nested}><td colSpan={9}>{b.lignes.length ? <div className={styles.nid}>
        <section style={{ gridColumn: 'span 2' }}><h3>Les faces</h3><table className={tables.trouStations}><thead><tr>{['Face', 'Régie', 'Adresse', 'Avis', 'Coût HT'].map(t => <th key={t}>{t}</th>)}</tr></thead><tbody>{b.lignes.map(l => <tr key={`${l.retenue.panneauId}${l.retenue.faceId}`}><td><strong>{l.retenue.code}</strong></td><td>{direRegie(l.retenue.regie)}</td><td>{l.vue ? adresseDe(l.vue.panneau, nom) : 'Panneau supprimé ou hors de votre périmètre'}<small>{l.vue && l.vue.avis !== 'A_CONFIRMER' ? lectureLigne(l) : ''}</small></td><td>{l.vue && <PastilleAvis avis={l.vue.avis} />}</td><td className={tables.nombre}>{dt(l.cout)}</td></tr>)}</tbody></table></section>
        <section><h3>Où va l’argent</h3><Parts parts={b.argent} total={b.total} avis /></section>
      </div> : <p>Cette campagne n’a pas encore de face.</p>}</td></tr>}</Fragment> })}</tbody></table></div>
      : <div className={tables.empty}><p>Aucune campagne pour le moment.</p>{droits.creer && <p>Donnez un budget et une durée : BLACK BARIL propose les faces qui mènent à vos stations.</p>}</div>}
    {lignes.length > 1 && comparees.length < 2 && <p className={page.aide}>Cochez deux ou trois campagnes pour les comparer.</p>}
    {comparees.length > 1 && <Comparaison lignes={comparees} />}
    {propose && <Proposer vues={vues} grille={donnees.grille} nom={nom} occupe={occupe} erreur={erreur} fermer={() => { setPropose(false); setErreur('') }} creer={data => void creer(data)} />}
  </div>
}

function Comparaison({ lignes }: { lignes: { c: Campagne; b: Bilan }[] }) {
  const argent = (b: Bilan, nom: string) => b.argent.find(p => p.nom === nom), part = (b: Bilan, nom: string) => { const p = argent(b, nom); return p ? <>{dt(p.cout)}<small>{pluriel(p.faces, 'face')}{b.total > 0 && `, ${nombre(p.cout * 100 / b.total)} % du total`}</small></> : '—' }
  const rangs: [string, (l: { c: Campagne; b: Bilan }) => React.ReactNode][] = [
    ['Total HT', l => <strong>{dt(l.b.total)}</strong>], ['Durée', l => `${pluriel(l.c.semaines, 'semaine')} de 7 jours`], ['Faces', l => l.c.faces.length],
    ['Coût moyen par face, 7 jours', l => l.c.faces.length ? dt(Math.round(l.b.total / l.c.faces.length / l.c.semaines)) : '—'], ['Régies', l => l.b.regies.map(r => direRegie(r.nom)).join(', ') || '—'],
    ...[...new Set(Object.values(AVIS).map(a => a.argent))].map((n): [string, (l: { c: Campagne; b: Bilan }) => React.ReactNode] => [n, l => part(l.b, n)]),
    ['Nos stations servies', l => l.b.stations.filter(s => !['À confirmer', 'Aucune de nos stations'].includes(s.nom)).map(s => s.nom).join(', ') || '—'],
  ]
  return <section aria-label="Comparaison"><h2 className={page.titre}>Comparer</h2><div className={tables.scroll}><table className={`${tables.table} ${styles.comparaison}`}><thead><tr><th scope="col">Critère</th>{lignes.map(l => <th key={l.c.id} scope="col">{l.c.nom}</th>)}</tr></thead><tbody>{rangs.map(([t, f]) => <tr key={t}><td>{t}</td>{lignes.map(l => <td key={l.c.id}>{f(l)}</td>)}</tr>)}</tbody></table></div></section>
}
