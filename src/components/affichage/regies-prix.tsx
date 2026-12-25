'use client'

import { Fragment, useEffect, useMemo, useState } from 'react'
import { Check, ChevronRight, Sheet } from 'lucide-react'
import { toast } from 'sonner'
import tables from '@/components/competition/competition.module.css'
import { envoyer } from '@/components/mouvements/envoyer'
import page from '@/components/shell/carte-fiche.module.css'
import { Button } from '@/components/ui/button'
import { dt, feuilleRegies, telechargerClasseur, type NomLieu } from '@/lib/affichage-exports'
import { comparerRegies, direRegie, direTaille, grilleSchema, remiseDe, type Grille, type SaisieGrille, type Vue } from '@/lib/campagnes'
import { nombre } from '@/lib/stations-carte'
import styles from './affichage.module.css'

/** Les régies côte à côte, et dans chaque ligne imbriquée les prix que l'enseigne ou son agence saisit, par format. */
export function RegiesPrix({ vues, grille, nom, modifier, exporter, recharger }: { vues: Vue[]; grille: Grille; nom: NomLieu; modifier: boolean; exporter: boolean; recharger: () => Promise<void> }) {
  const initiale = useMemo((): SaisieGrille => ({ defaut: grille.defaut, remises: grille.remises, lignes: grille.lignes }), [grille]), [g, setG] = useState(initiale), [ouverte, setOuverte] = useState<string | null>(null), [gouvernorat, setGouvernorat] = useState(''), [erreur, setErreur] = useState(''), [occupe, setOccupe] = useState(false)
  useEffect(() => setG(initiale), [initiale])
  const gouvernorats = [...new Set(vues.map(v => v.panneau.gouvernorat))].filter(Boolean).sort((a, b) => nom(a).localeCompare(nom(b), 'fr')), lignes = useMemo(() => comparerRegies(vues.filter(v => !gouvernorat || v.panneau.gouvernorat === gouvernorat), g), [vues, g, gouvernorat]), change = JSON.stringify(g) !== JSON.stringify(initiale)
  const montant = (t: string) => t.trim() === '' ? null : Math.max(0, Number(t) || 0)
  const prix = (regie: string, format: string, v: number | null) => setG(x => ({ ...x, lignes: [...x.lignes.filter(l => l.regie !== regie || l.format !== format), ...(v === null ? [] : [{ regie, format, prix: v }])] }))
  const remise = (regie: string, pct: number) => setG(x => ({ ...x, remises: [...x.remises.filter(r => r.regie !== regie), ...(pct ? [{ regie, pct }] : [])] }))
  async function enregistrer() {
    const lu = grilleSchema.safeParse(g)
    if (!lu.success) { setErreur(lu.error.issues[0].message); return }
    setOccupe(true); setErreur('')
    try { await envoyer('/api/affichage/prix', 'PATCH', { version: grille.version, data: lu.data }); await recharger(); toast.success('Prix enregistrés.') } catch (e) { setErreur(e instanceof Error ? e.message : 'Enregistrement indisponible.') } finally { setOccupe(false) }
  }
  return <div className={page.page}>
    <div className={styles.tete}><div className={styles.champs} style={{ flex: '1 1 420px', maxWidth: 560 }}><label>Prix de départ, par face et 7 jours, DT HT<input type="number" min={0} step={10} disabled={!modifier} value={g.defaut ?? ''} placeholder="Aucun" onChange={e => setG({ ...g, defaut: montant(e.target.value) })} /></label><label>Comparer dans<select value={gouvernorat} onChange={e => setGouvernorat(e.target.value)}><option value="">Tous les gouvernorats</option>{gouvernorats.map(x => <option key={x} value={x}>{nom(x)}</option>)}</select></label></div>
      <span className={styles.groupe}>{exporter && <Button size="sm" variant="outline" disabled={!lignes.length} onClick={() => { toast.promise(telechargerClasseur('black-baril-regies.xlsx', [feuilleRegies(lignes, nom)]), { loading: 'Préparation du fichier…', success: 'Fichier téléchargé.', error: 'Le fichier n’a pas pu être produit.' }) }}><Sheet aria-hidden />Excel</Button>}{modifier && <Button size="sm" disabled={!change || occupe} onClick={() => void enregistrer()}><Check aria-hidden />{change ? 'Enregistrer les prix' : 'Prix enregistrés'}</Button>}</span></div>
    <p className={page.aide}>Le prix de départ sert tant qu’un format n’a pas le sien : c’est une hypothèse, pas un tarif de régie. Tous les prix comprennent la pose et l’impression. Vos prix restent chez vous. Une campagne déjà créée garde les siens.</p>
    {erreur && <p role="alert" className={page.erreur}>{erreur}</p>}
    {lignes.length ? <div className={tables.scroll}><table className={tables.table}><thead><tr><th aria-label="Développer" />{['Régie', 'Faces', 'Gouvernorats', 'Orientation connue', 'Mènent à nos stations', 'Remise', 'Prix moyen, 7 jours HT'].map(t => <th key={t}>{t}</th>)}</tr></thead><tbody>
      {lignes.map(r => { const ici = ouverte === r.regie; return <Fragment key={r.regie}><tr data-expanded={ici}>
        <td><button type="button" className={tables.chevron} aria-label={`${ici ? 'Replier' : 'Développer'} ${direRegie(r.regie)}`} aria-expanded={ici} onClick={() => setOuverte(ici ? null : r.regie)}><ChevronRight className={ici ? tables.rotated : ''} aria-hidden /></button></td>
        <td><strong>{direRegie(r.regie)}</strong><small>{nombre(r.panneaux)} panneau{r.panneaux > 1 ? 'x' : ''}, {r.formats.length} format{r.formats.length > 1 ? 's' : ''}</small></td><td className={tables.nombre}>{nombre(r.faces)}</td><td>{r.gouvernorats.map(nom).join(', ')}</td><td className={tables.nombre}>{nombre(r.orientees)}<small>sur {nombre(r.faces)}</small></td><td className={tables.nombre}>{r.orientees ? nombre(r.utiles) : '—'}{r.orientees > 0 && <small>sur {nombre(r.orientees)} orientée{r.orientees > 1 ? 's' : ''}</small>}</td>
        <td><input className={styles.prix} style={{ width: 66 }} type="number" min={0} max={100} disabled={!modifier} aria-label={`Remise de ${direRegie(r.regie)}, en %`} value={remiseDe(g.remises, r.regie)} onChange={e => remise(r.regie, Math.max(0, Math.min(100, Number(e.target.value) || 0)))} /> %</td><td className={tables.nombre}>{r.prixMoyen === null ? 'À saisir' : dt(r.prixMoyen)}<small>remise comprise</small></td>
      </tr>{ici && <tr className={tables.nested}><td colSpan={8}><table className={tables.trouStations}><thead><tr>{['Format', 'Faces', 'Mènent à nos stations', 'Passages déclarés / jour', 'Prix par face, 7 jours, DT HT'].map(t => <th key={t}>{t}</th>)}</tr></thead><tbody>{r.formats.map(f => <tr key={f.format}><td><strong>{direTaille(f.format)}</strong></td><td className={tables.nombre}>{nombre(f.faces)}</td><td className={tables.nombre}>{f.orientees ? `${nombre(f.utiles)} sur ${nombre(f.orientees)}` : 'À confirmer'}</td><td>{f.passages ? f.passages[0] === f.passages[1] ? nombre(f.passages[0]) : `De ${nombre(f.passages[0])} à ${nombre(f.passages[1])}` : '—'}</td>
        <td><input className={styles.prix} type="number" min={0} step={10} disabled={!modifier} aria-label={`Prix ${direRegie(r.regie)} ${direTaille(f.format)}`} value={f.saisi ? f.prix ?? '' : ''} placeholder={g.defaut === null ? 'À saisir' : nombre(g.defaut)} onChange={e => prix(r.regie, f.format, montant(e.target.value))} />{!f.saisi && g.defaut !== null && <small>prix de départ</small>}</td></tr>)}</tbody></table></td></tr>}</Fragment> })}</tbody></table></div> : <p className={page.vide}>Aucun panneau dans ce gouvernorat.</p>}
    <p className={page.aide}>« Mènent à nos stations » : faces dont l’orientation est connue et dont le conducteur trouve une de nos stations avant celle d’un concurrent. Pour ajouter une régie, ajoutez ses panneaux dans Parc et carte en écrivant son nom.</p>
  </div>
}
