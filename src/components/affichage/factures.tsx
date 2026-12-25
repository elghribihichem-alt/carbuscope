'use client'

import { useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import page from '@/components/shell/carte-fiche.module.css'
import tables from '@/components/competition/competition.module.css'
import { Button } from '@/components/ui/button'
import { dt } from '@/lib/affichage-exports'
import { factureSchema, type Facture } from '@/lib/factures'
import { jourDe, type Compte } from '@/lib/suivi-affichage'
import styles from './affichage.module.css'

/** Les factures d'une régie, face aux dinars prouvés. BLACK BARIL ne paie rien : l'enseigne décide. */
export function Factures({ regie, compte, factures, modifier, occupe, enregistrer }: { regie: string; compte: Compte; factures: Facture[]; modifier: boolean; occupe: boolean; enregistrer: (f: Facture[]) => Promise<boolean> }) {
  const [saisie, setSaisie] = useState<{ reference: string; montant: string; le: string } | null>(null), [erreur, setErreur] = useState(''), siennes = factures.filter(f => f.regie === regie)
  async function ajouter(e: FormEvent) {
    e.preventDefault()
    const lu = factureSchema.safeParse({ id: crypto.randomUUID(), regie, reference: saisie!.reference, montant: saisie!.montant.trim() ? Number(saisie!.montant.replace(/\s/g, '').replace(',', '.')) : undefined, le: saisie!.le })
    if (!lu.success) { setErreur(lu.error.issues[0].message); return }
    setErreur(''); if (await enregistrer([...factures, lu.data])) setSaisie(null)
  }
  return <section><h4 className={page.titre} style={{ fontSize: 13 }}>Factures</h4>
    {siennes.length > 0 && <table className={tables.trouStations} style={{ marginBottom: 8 }}><thead><tr>{['Numéro', 'Date', 'Montant HT', ''].map((t, i) => <th key={i}>{t}</th>)}</tr></thead><tbody>{siennes.map(f => <tr key={f.id}><td>{f.reference}</td><td>{jourDe(f.le)}</td><td className={tables.nombre}>{dt(f.montant)}</td><td>{modifier && <button type="button" className={page.lien} disabled={occupe} onClick={() => void enregistrer(factures.filter(x => x.id !== f.id))}>Retirer</button>}</td></tr>)}</tbody></table>}
    {compte.facture > 0 && <p className={compte.ecart > 0 ? page.alerte : page.aide}>{compte.ecart > 0 ? `Facturé ${dt(compte.facture)}, prouvé ${dt(compte.prouve)} : il manque des preuves pour ${dt(compte.ecart)}.` : `Facturé ${dt(compte.facture)}, prouvé ${dt(compte.prouve)} : tout ce qui est facturé est prouvé.`}</p>}
    {saisie ? <form className={styles.champs} style={{ alignItems: 'end' }} onSubmit={ajouter} noValidate><label>Numéro<input autoFocus maxLength={60} value={saisie.reference} onChange={e => setSaisie({ ...saisie, reference: e.target.value })} /></label><label>Date<input type="date" value={saisie.le} onChange={e => setSaisie({ ...saisie, le: e.target.value })} /></label><label>Montant, DT hors taxes<input inputMode="decimal" value={saisie.montant} onChange={e => setSaisie({ ...saisie, montant: e.target.value })} /></label><span className={styles.groupe}><Button type="submit" size="sm" disabled={occupe}>Enregistrer</Button><Button type="button" size="sm" variant="outline" onClick={() => { setSaisie(null); setErreur('') }}>Annuler</Button></span></form>
      : modifier && <Button size="sm" variant="outline" onClick={() => setSaisie({ reference: '', montant: '', le: '' })}><Plus aria-hidden />Noter une facture</Button>}
    {erreur && <p role="alert" className={page.erreur}>{erreur}</p>}
  </section>
}
