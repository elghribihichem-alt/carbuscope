'use client'
import { useMemo, useState } from 'react'
import { FolderPlus, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useNomLieu } from '@/components/territoire/lieux'
import { codeGouvernorat } from '@/lib/territoire/gouvernorats'
import { gouvernoratDeDelegation } from '@/lib/territoire/perimetre'
import { GOVERNORATES, HUB_CORE_SERVICES, siteSchema, tunisToday, type SiteInput } from '@/lib/hubs-workspace'
import type { Evaluation, FichePoint } from '@/lib/fiche-point-types'
import styles from './point.module.css'

const VERDICT: Record<Evaluation['verdict'], string> = { FAVORABLE: 'favorable', A_ETUDIER: 'à étudier', DEFAVORABLE: 'défavorable', INSUFFISANT: 'données insuffisantes' }

/**
 * « Créer un dossier de hub » depuis un point évalué : enregistre le point comme site « Création de hub » de l'enseigne
 * (Sites & ateliers), puis ouvre un dossier dans « Dossiers de hub » avec ce site pour candidat.
 */
export function DossierDepuisPoint({ fiche, nom, releve, onCreer }: {
  fiche: FichePoint; nom?: string; releve?: { source: string; date: string }
  onCreer: (values: SiteInput) => Promise<void>
}) {
  const lieu = useNomLieu(), note = fiche.evaluation
  const gouv = useMemo(() => GOVERNORATES.find(g => codeGouvernorat(g) === (gouvernoratDeDelegation(fiche.territoire.delegationCode) ?? codeGouvernorat(fiche.territoire.gouvernorat))) ?? '', [fiche])
  const dateReleve = releve?.date && /^\d{4}-\d{2}-\d{2}$/.test(releve.date) && releve.date <= tunisToday() ? releve.date : tunisToday()
  const [ouvert, setOuvert] = useState(false), [busy, setBusy] = useState(false), [erreur, setErreur] = useState('')
  const [v, setV] = useState({
    name: nom ?? `Hub · ${fiche.territoire.delegation ?? 'nouvel emplacement'}`,
    governorate: gouv as string, address: [fiche.territoire.delegation, fiche.territoire.gouvernorat].filter(Boolean).join(', '),
    sourceKind: (releve?.source ? 'FIELD' : 'DOCUMENT') as SiteInput['sourceKind'],
    source: releve?.source ? `${releve.source} · évalué au simulateur BLACK BARIL` : 'Simulateur BLACK BARIL · fiche du point',
    observedOn: dateReleve,
  })
  const ch = (k: keyof typeof v, val: string) => setV(x => ({ ...x, [k]: val }))
  async function creer(e: React.FormEvent) {
    e.preventDefault(); setErreur('')
    const parsed = siteSchema.safeParse({
      name: v.name, kind: 'NEW_BUILD', status: 'IDENTIFIED', governorate: v.governorate, delegation: gouvernoratDeDelegation(fiche.territoire.delegationCode) === codeGouvernorat(v.governorate) ? fiche.territoire.delegationCode ?? '' : '',
      address: v.address, lat: fiche.point.lat, lng: fiche.point.lng, services: [...HUB_CORE_SERVICES], surfaceM2: null, bays: null,
      sourceKind: v.sourceKind, source: v.source, observedOn: v.observedOn,
      notes: `Simulateur : score hub ${note?.score ?? '-'}/100 (${VERDICT[note?.verdict ?? 'INSUFFISANT']}), ${note?.poidsAppliques ?? 0} points de poids réels, calculé le ${new Date(fiche.calculeLe).toLocaleDateString('fr-FR')}.`,
    })
    if (!parsed.success) { setErreur(parsed.error.issues.map(i => i.message).join(' · ')); return }
    setBusy(true)
    try { await onCreer(parsed.data); setOuvert(false) } catch (er) { setErreur(er instanceof Error ? er.message : 'Création impossible.') } finally { setBusy(false) }
  }
  return <>
    <Button size="sm" onClick={() => setOuvert(true)}><FolderPlus aria-hidden />Créer un dossier de hub</Button>
    <Dialog open={ouvert} onOpenChange={o => { if (!busy) setOuvert(o) }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>Créer un dossier de hub</DialogTitle>
          <DialogDescription>Le point est enregistré comme site « Création de hub » de votre enseigne (Sites & ateliers), avec le programme vidange, pneumatiques et diagnostic. Un dossier s’ouvre ensuite dans « Dossiers de hub » avec ce site pour candidat.</DialogDescription></DialogHeader>
        <form onSubmit={creer} className="space-y-3">
          <label className={styles.champ}>Nom du site<input value={v.name} onChange={e => ch('name', e.target.value)} maxLength={120} required /></label>
          <label className={styles.champ}>Gouvernorat<select value={v.governorate} onChange={e => ch('governorate', e.target.value)} required className={styles.selectChamp}><option value="">Choisir…</option>{GOVERNORATES.map(g => <option key={g} value={g}>{lieu.gouv(g)}</option>)}</select></label>
          <label className={styles.champ}>Adresse ou repère<input value={v.address} onChange={e => ch('address', e.target.value)} maxLength={250} required placeholder="Ex. bord RN1, sortie Bir El Bey direction Hammam-Lif" /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className={styles.champ}>Nature de la source<select value={v.sourceKind} onChange={e => ch('sourceKind', e.target.value)} className={styles.selectChamp}><option value="FIELD">Observation terrain</option><option value="DOCUMENT">Document</option><option value="OWNER">Déclaration du propriétaire</option></select></label>
            <label className={styles.champ}>Date d’observation<input type="date" value={v.observedOn} max={tunisToday()} onChange={e => ch('observedOn', e.target.value)} required /></label>
          </div>
          <label className={styles.champ}>Source<input value={v.source} onChange={e => ch('source', e.target.value)} maxLength={300} required /></label>
          <p className={styles.note}>Position : {fiche.point.lat.toFixed(6)}, {fiche.point.lng.toFixed(6)} · {fiche.territoire.delegation ?? 'hors délégation'} · score hub {note?.score ?? '-'}/100, repris dans les notes du site.</p>
          {erreur && <p role="alert" className={styles.erreur}>{erreur}</p>}
          <DialogFooter><Button type="button" variant="ghost" onClick={() => setOuvert(false)} disabled={busy}>Annuler</Button>
            <Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" aria-hidden /> : <FolderPlus aria-hidden />}Créer le site et le dossier</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </>
}
