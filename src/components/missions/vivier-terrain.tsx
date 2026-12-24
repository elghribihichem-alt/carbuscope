'use client'
/**
 * Mission Builder · Intervenants terrain (lot 1) : vivier, accès séparé (lien + code remis par le responsable),
 * import Excel, liens d'inscription, bureaux d'étude. Repris du Mission Builder STRATEXA.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Copy, Download, KeyRound, Link2, Phone, Plus, Upload, UserX } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useConfirmation } from './confirmation'
import { useLieux } from '@/components/territoire/lieux'
import { CANAL_LABEL, ORIGINE_LABEL, SOURCE_LABEL, STATUT_LABEL, formatMillimes, lireDinars } from '@/lib/terrain/vivier'

type Controleur = {
  // Lieux par code (R4b) : noms affichés par useLieux (ceux de l'enseigne) ; gouvernorat et delegation en secours.
  id: string; version: number; nom: string; telephone: string; governorateCode: string | null; delegationCode: string | null; zonesCodes: string[]; gouvernorat: string; delegation: string | null
  source: 'SALARIE' | 'INDEPENDANT' | 'BUREAU'; origine: string; statut: 'ESSAI' | 'ACTIF' | 'ECARTE'; motifEcart: string | null; aAppeler: boolean
  disponible: boolean; indisponibleJusquA: string | null; notes: string | null; bureau: { id: string; nom: string } | null; lienInscription: string | null
  conditionsAcceptees: boolean; acces: { creeLe: string; connecte: boolean; codeEnAttente: boolean } | null; creeLe: string
}
type Bureau = { id: string; nom: string; actif: boolean; contactNom: string; contactTel: string | null; contactEmail: string | null; zonesCodes: string[]; primeJourMillimes: number; prixQuestionnaireMillimes: number; notes: string | null; version: number }
type Code = { controleurId: string; nom: string; telephone: string; code: string; expireLe: string }
type Lien = { id: string; libelle: string; canal: string; utilisable: boolean; actif: boolean; expireLe: string | null; creeLe: string; inscrits: number }
type LigneImport = { n: number; nom: string; telephone: string; gouvernorat: string | null; statut: string; erreurs: string[]; avertissements: string[] }

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: 'no-store', ...init, headers: init?.body instanceof FormData ? init.headers : { 'Content-Type': 'application/json', ...init?.headers } })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error((j as { error?: string }).error ?? 'Opération refusée.')
  return j as T
}
const copier = async (t: string) => { try { await navigator.clipboard.writeText(t); toast.success('Copié') } catch { toast.error('Copie impossible : sélectionnez le texte.') } }
const minutesRestantes = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 60_000))

export function VivierTerrain({ canEdit }: { canEdit: boolean }) {
  const [controleurs, setControleurs] = useState<Controleur[]>([]), [bureaux, setBureaux] = useState<Bureau[]>([])
  const { nom: nomLieu, gouvernorats } = useLieux()
  const [codes, setCodes] = useState<Code[]>([]), [charge, setCharge] = useState(true), [erreur, setErreur] = useState('')
  const [q, setQ] = useState(''), [fStatut, setFStatut] = useState(''), [fSource, setFSource] = useState(''), [fGouv, setFGouv] = useState('')
  const [fiche, setFiche] = useState<Controleur | 'nouveau' | null>(null), [lienAcces, setLienAcces] = useState<{ nom: string; lien: string } | null>(null)
  const [vue, setVue] = useState<null | 'import' | 'liens' | 'bureaux'>(null)
  const [confirmer, fenetreConfirmation] = useConfirmation()

  const charger = useCallback(async () => {
    try { const d = await api<{ controleurs: Controleur[]; bureaux: Bureau[] }>('/api/missions/terrain/controleurs'); setControleurs(d.controleurs); setBureaux(d.bureaux); setErreur('') }
    catch (e) { setErreur(e instanceof Error ? e.message : 'Chargement impossible.') } finally { setCharge(false) }
  }, [])
  const chargerCodes = useCallback(async () => { try { setCodes((await api<{ codes: Code[] }>('/api/missions/terrain/codes')).codes) } catch { /* silencieux : la liste principale signale l'erreur */ } }, [])
  useEffect(() => { void charger(); void chargerCodes() }, [charger, chargerCodes])
  useEffect(() => { const t = setInterval(() => void chargerCodes(), 15_000); return () => clearInterval(t) }, [chargerCodes])

  const visibles = useMemo(() => {
    const k = q.trim().toLowerCase()
    return controleurs.filter(c => (!fStatut || (fStatut === 'APPELER' ? c.aAppeler : c.statut === fStatut)) && (!fSource || c.source === fSource) && (!fGouv || c.zonesCodes.includes(fGouv)) && (!k || `${c.nom} ${c.telephone} ${nomLieu(c.governorateCode, c.gouvernorat)} ${nomLieu(c.delegationCode, c.delegation)}`.toLowerCase().includes(k)))
  }, [controleurs, q, fStatut, fSource, fGouv, nomLieu])
  const compte = (f: (c: Controleur) => boolean) => controleurs.filter(f).length

  async function creerAcces(c: Controleur) {
    if (c.acces && !(await confirmer({ titre: `Nouveau lien pour ${c.nom} ?`, texte: 'Il a déjà un accès : le nouveau lien déconnectera son téléphone actuel et l’ancien lien ne fonctionnera plus.', action: 'Créer un nouveau lien' }))) return
    try { const d = await api<{ lien: string; controleur: string }>(`/api/missions/terrain/controleurs/${c.id}/acces`, { method: 'POST' }); setLienAcces({ nom: d.controleur, lien: d.lien }); void charger() }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Création impossible.') }
  }
  async function revoquer(c: Controleur) {
    if (!(await confirmer({ titre: `Révoquer l’accès de ${c.nom} ?`, texte: 'Son téléphone sera déconnecté immédiatement et son lien ne fonctionnera plus. Vous pourrez lui créer un nouvel accès plus tard.', action: 'Révoquer', danger: true }))) return
    try { await api(`/api/missions/terrain/controleurs/${c.id}/acces`, { method: 'DELETE' }); toast.success('Accès révoqué'); void charger() } catch (e) { toast.error(e instanceof Error ? e.message : 'Révocation impossible.') }
  }

  return <div className="bb-vivier">
    {codes.length > 0 && <section className="bb-vivier-codes" aria-live="polite" aria-label="Codes de connexion en attente">
      <h3><KeyRound aria-hidden />Codes en attente · à dicter par téléphone</h3>
      <p>L’intervenant a ouvert son lien et attend son code. Appelez-le et dictez-le-lui : vous vérifiez ainsi que c’est bien lui.</p>
      <ul>{codes.map(c => <li key={c.controleurId}><span><b>{c.nom}</b><a href={`tel:${c.telephone.replace(/\s/g, '')}`}><Phone aria-hidden />{c.telephone}</a></span><strong className="bb-vivier-code">{c.code.slice(0, 3)} {c.code.slice(3)}</strong><small>encore {minutesRestantes(c.expireLe)} min</small></li>)}</ul>
    </section>}

    <div className="bb-vivier-kpis">
      <div><b>{controleurs.length}</b><span>intervenants</span></div>
      <div><b>{compte(c => c.statut === 'ACTIF')}</b><span>actifs</span></div>
      <div><b>{compte(c => c.statut === 'ESSAI')}</b><span>à l’essai</span></div>
      <div><b>{compte(c => c.aAppeler)}</b><span>à appeler</span></div>
      <div><b>{compte(c => !!c.acces?.connecte)}</b><span>connectés</span></div>
    </div>

    <div className="bb-vivier-outils">
      <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Nom, téléphone, délégation…" aria-label="Rechercher un intervenant" />
      <select value={fStatut} onChange={e => setFStatut(e.target.value)} aria-label="Statut"><option value="">Tous les statuts</option><option value="ACTIF">Actifs</option><option value="ESSAI">À l’essai</option><option value="APPELER">À appeler</option><option value="ECARTE">Écartés</option></select>
      <select value={fSource} onChange={e => setFSource(e.target.value)} aria-label="Source"><option value="">Toutes les sources</option>{Object.entries(SOURCE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <select value={fGouv} onChange={e => setFGouv(e.target.value)} aria-label="Gouvernorat couvert"><option value="">Tous les gouvernorats</option>{gouvernorats.map(g => <option key={g.code} value={g.code}>{g.nom}</option>)}</select>
      {canEdit && <span className="bb-vivier-actions">
        <Button size="sm" onClick={() => setFiche('nouveau')}><Plus aria-hidden />Ajouter</Button>
        <Button size="sm" variant="outline" onClick={() => setVue('import')}><Upload aria-hidden />Importer</Button>
        <Button size="sm" variant="outline" onClick={() => setVue('liens')}><Link2 aria-hidden />Liens d’inscription</Button>
        <Button size="sm" variant="outline" onClick={() => setVue('bureaux')}>Bureaux d’étude</Button>
      </span>}
    </div>

    {erreur && <p role="alert" className="bb-missions-alert">{erreur}</p>}
    {charge ? <p role="status">Chargement du vivier…</p> : !controleurs.length ? <div className="bb-missions-empty"><p><b>Aucun intervenant pour l’instant.</b></p><p>Ajoutez vos salariés et indépendants un par un, importez une liste Excel, ou créez un lien d’inscription à diffuser.</p></div> :
      <div className="bb-missions-table-wrap"><table>
        <thead><tr><th>Intervenant</th><th>Source</th><th>Territoire</th><th>Statut</th><th>Accès terrain</th><th aria-label="Actions" /></tr></thead>
        <tbody>{visibles.map(c => <tr key={c.id}>
          <td><b>{c.nom}</b><small>{c.telephone}</small></td>
          <td>{SOURCE_LABEL[c.source]}{c.bureau && <small>{c.bureau.nom}</small>}<small>{ORIGINE_LABEL[c.origine]}{c.lienInscription ? ` · ${c.lienInscription}` : ''}</small></td>
          <td>{nomLieu(c.governorateCode, c.gouvernorat)}{(c.delegationCode || c.delegation) && ` · ${nomLieu(c.delegationCode, c.delegation)}`}{c.zonesCodes.length > 1 && <small>Aussi : {c.zonesCodes.filter(z => z !== c.governorateCode).map(z => nomLieu(z)).join(', ')}</small>}</td>
          <td><span className="bb-vivier-statut" data-statut={c.statut}>{STATUT_LABEL[c.statut]}</span>{c.aAppeler && <small className="bb-vivier-appeler">À appeler</small>}{!c.disponible && <small>Indisponible{c.indisponibleJusquA ? ` jusqu’au ${new Date(c.indisponibleJusquA).toLocaleDateString('fr-FR')}` : ''}</small>}{c.statut === 'ECARTE' && c.motifEcart && <small>{c.motifEcart}</small>}</td>
          <td>{!c.acces ? <small>Aucun accès</small> : c.acces.codeEnAttente ? <span className="bb-vivier-statut" data-statut="CODE">Code en attente</span> : c.acces.connecte ? <span className="bb-vivier-statut" data-statut="ACTIF">Connecté</span> : <small>Lien transmis, pas encore connecté</small>}{c.acces && <small>{c.conditionsAcceptees ? 'Conditions acceptées' : 'Conditions non acceptées'}</small>}</td>
          <td className="bb-vivier-ligne-actions">{canEdit && <>
            <Button size="sm" variant="ghost" onClick={() => setFiche(c)}>Modifier</Button>
            {c.statut !== 'ECARTE' && <Button size="sm" variant="outline" onClick={() => void creerAcces(c)}><KeyRound aria-hidden />{c.acces ? 'Nouveau lien' : 'Créer l’accès'}</Button>}
            {c.acces && <Button size="sm" variant="ghost" onClick={() => void revoquer(c)}><UserX aria-hidden />Révoquer</Button>}
          </>}</td>
        </tr>)}</tbody>
      </table>{visibles.length < controleurs.length && <p>{visibles.length} intervenant(s) affiché(s) sur {controleurs.length}.</p>}</div>}

    {fiche && <FicheControleur fiche={fiche === 'nouveau' ? null : fiche} bureaux={bureaux.filter(b => b.actif)} onClose={() => setFiche(null)} onSaved={() => { setFiche(null); void charger() }} />}
    <Dialog open={!!lienAcces} onOpenChange={o => { if (!o) setLienAcces(null) }}>
      <DialogContent className="bb-vivier-dialog sm:max-w-lg">
        <DialogHeader><DialogTitle>Accès terrain de {lienAcces?.nom}</DialogTitle><DialogDescription>Ce lien est montré <b>une seule fois</b>. Transmettez-le à l’intervenant (WhatsApp, SMS). En l’ouvrant, il demandera un code : il apparaîtra ici, dans « Codes en attente », et vous le lui dicterez par téléphone.</DialogDescription></DialogHeader>
        <p className="bb-vivier-lien">{lienAcces?.lien}</p>
        <DialogFooter><Button variant="outline" onClick={() => lienAcces && void copier(lienAcces.lien)}><Copy aria-hidden />Copier le lien</Button><Button onClick={() => setLienAcces(null)}>J’ai transmis le lien</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    {vue === 'import' && <ImportVivier onClose={() => setVue(null)} onDone={() => { setVue(null); void charger() }} />}
    {vue === 'liens' && <LiensInscription onClose={() => setVue(null)} />}
    {vue === 'bureaux' && <Bureaux bureaux={bureaux} onClose={() => setVue(null)} onChanged={() => void charger()} />}
    {fenetreConfirmation}
  </div>
}

function FicheControleur({ fiche, bureaux, onClose, onSaved }: { fiche: Controleur | null; bureaux: Bureau[]; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState({
    nom: fiche?.nom ?? '', telephone: fiche?.telephone ?? '', governorateCode: fiche?.governorateCode ?? '', delegationCode: fiche?.delegationCode ?? '', zonesCodes: fiche?.zonesCodes.filter(z => z !== fiche.governorateCode) ?? [],
    source: fiche?.source ?? 'INDEPENDANT', bureauId: fiche?.bureau?.id ?? '', notes: fiche?.notes ?? '', statut: fiche?.statut ?? 'ESSAI', motifEcart: fiche?.motifEcart ?? '',
    disponible: fiche?.disponible ?? true, indisponibleJusquA: fiche?.indisponibleJusquA ?? '', aAppeler: fiche?.aAppeler ?? false,
  })
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const ch = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => setV(x => ({ ...x, [k]: val }))
  const { gouvernorats, delegations } = useLieux()
  const delegs = delegations(v.governorateCode)
  async function enregistrer(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      if (fiche) await api(`/api/missions/terrain/controleurs/${fiche.id}`, { method: 'PATCH', body: JSON.stringify({ version: fiche.version, nom: v.nom, telephone: v.telephone, governorateCode: v.governorateCode, delegationCode: v.delegationCode || null, zonesCodes: v.zonesCodes, notes: v.notes || null, statut: v.statut, motifEcart: v.statut === 'ECARTE' ? v.motifEcart || null : null, disponible: v.disponible, indisponibleJusquA: !v.disponible && v.indisponibleJusquA ? v.indisponibleJusquA : null, aAppeler: v.aAppeler }) })
      else await api('/api/missions/terrain/controleurs', { method: 'POST', body: JSON.stringify({ nom: v.nom, telephone: v.telephone, governorateCode: v.governorateCode, delegationCode: v.delegationCode || null, zonesCodes: v.zonesCodes, source: v.source, bureauId: v.source === 'BUREAU' ? v.bureauId || null : null, notes: v.notes || null }) })
      toast.success(fiche ? 'Fiche mise à jour' : 'Intervenant ajouté'); onSaved()
    } catch (er) { setErr(er instanceof Error ? er.message : 'Enregistrement refusé.') } finally { setBusy(false) }
  }
  return <Dialog open onOpenChange={o => { if (!o && !busy) onClose() }}>
    <DialogContent className="bb-vivier-dialog sm:max-w-xl max-h-[90vh] overflow-y-auto">
      <DialogHeader><DialogTitle>{fiche ? fiche.nom : 'Nouvel intervenant'}</DialogTitle><DialogDescription>Le strict nécessaire pour affecter, joindre et payer : ni carte d’identité ni adresse.</DialogDescription></DialogHeader>
      <form onSubmit={enregistrer} className="bb-missions bb-vivier-form">
        <label>Nom<input value={v.nom} onChange={e => ch('nom', e.target.value)} maxLength={80} required /></label>
        <label>Téléphone<input value={v.telephone} onChange={e => ch('telephone', e.target.value)} placeholder="98 123 456" inputMode="tel" required /></label>
        {!fiche && <label>Source<select value={v.source} onChange={e => ch('source', e.target.value as typeof v.source)}>{Object.entries(SOURCE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>}
        {!fiche && v.source === 'BUREAU' && <label>Bureau d’étude<select value={v.bureauId} onChange={e => ch('bureauId', e.target.value)} required><option value="">Choisir…</option>{bureaux.map(b => <option key={b.id} value={b.id}>{b.nom}</option>)}</select>{!bureaux.length && <small>Créez d’abord le bureau (bouton « Bureaux d’étude »).</small>}</label>}
        <label>Gouvernorat<select value={v.governorateCode} onChange={e => setV(x => ({ ...x, governorateCode: e.target.value, delegationCode: '' }))} required><option value="">Choisir…</option>{gouvernorats.map(g => <option key={g.code} value={g.code}>{g.nom}</option>)}</select></label>
        <label>Délégation<select value={v.delegationCode} onChange={e => ch('delegationCode', e.target.value)} disabled={!v.governorateCode}><option value="">Non précisée</option>{delegs.map(d => <option key={d.code} value={d.code}>{d.nom}</option>)}</select></label>
        <fieldset className="bb-missions-wide"><legend>Accepte aussi d’aller à</legend><div className="bb-vivier-zones">{gouvernorats.filter(g => g.code !== v.governorateCode).map(g => <label key={g.code}><input type="checkbox" checked={v.zonesCodes.includes(g.code)} onChange={e => ch('zonesCodes', e.target.checked ? [...v.zonesCodes, g.code] : v.zonesCodes.filter(z => z !== g.code))} />{g.nom}</label>)}</div></fieldset>
        {fiche && <>
          <label>Statut<select value={v.statut} onChange={e => ch('statut', e.target.value as typeof v.statut)}>{Object.entries(STATUT_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          {v.statut === 'ECARTE' && <label>Motif de l’écart<input value={v.motifEcart} onChange={e => ch('motifEcart', e.target.value)} maxLength={300} required /><small>Ses accès terrain sont fermés immédiatement.</small></label>}
          <label className="bb-vivier-case"><input type="checkbox" checked={v.disponible} onChange={e => ch('disponible', e.target.checked)} />Disponible pour de nouvelles missions</label>
          {!v.disponible && <label>Indisponible jusqu’au<input type="date" value={v.indisponibleJusquA} onChange={e => ch('indisponibleJusquA', e.target.value)} /></label>}
          <label className="bb-vivier-case"><input type="checkbox" checked={v.aAppeler} onChange={e => ch('aAppeler', e.target.checked)} />À appeler</label>
        </>}
        <label className="bb-missions-wide">Notes internes<textarea value={v.notes} onChange={e => ch('notes', e.target.value)} maxLength={500} rows={2} /><small>Jamais montrées à l’intervenant.</small></label>
        {err && <p role="alert" className="bb-missions-alert bb-missions-wide">{err}</p>}
        <DialogFooter className="bb-missions-wide"><Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Annuler</Button><Button type="submit" disabled={busy}>{fiche ? 'Enregistrer' : 'Ajouter'}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}

function ImportVivier({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [fichier, setFichier] = useState<File | null>(null), [source, setSource] = useState<'SALARIE' | 'INDEPENDANT'>('INDEPENDANT')
  const [apercu, setApercu] = useState<{ lignes: LigneImport[]; colonnesIgnorees: string[]; resume: { total: number; ok: number; erreurs: number; doublons: number; deja: number } } | null>(null)
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  async function envoyer(mode: 'apercu' | 'enregistrer') {
    if (!fichier) return
    setBusy(true); setErr('')
    const f = new FormData(); f.set('fichier', fichier); f.set('mode', mode); f.set('source', source)
    try {
      if (mode === 'apercu') setApercu(await api('/api/missions/terrain/import', { method: 'POST', body: f }))
      else { const d = await api<{ enregistres: number }>('/api/missions/terrain/import', { method: 'POST', body: f }); toast.success(`${d.enregistres} intervenant(s) ajouté(s)`); onDone() }
    } catch (e) { setErr(e instanceof Error ? e.message : 'Import refusé.') } finally { setBusy(false) }
  }
  return <Dialog open onOpenChange={o => { if (!o && !busy) onClose() }}>
    <DialogContent className="bb-vivier-dialog sm:max-w-3xl max-h-[90vh] overflow-y-auto">
      <DialogHeader><DialogTitle>Importer une liste d’intervenants</DialogTitle><DialogDescription>Excel (.xlsx) ou CSV, 2 000 lignes au plus. Colonnes : Nom, Téléphone, Gouvernorat (obligatoires), Délégation, Zones, Notes. Les lignes en erreur ne sont jamais enregistrées.</DialogDescription></DialogHeader>
      <div className="bb-missions bb-vivier-form">
        <a className="bb-vivier-modele bb-missions-wide" href="/api/missions/terrain/import" download><Download aria-hidden />Télécharger le modèle</a>
        <label>Fichier<input type="file" accept=".xlsx,.csv" onChange={e => { setFichier(e.target.files?.[0] ?? null); setApercu(null) }} /></label>
        <label>Ces personnes sont<select value={source} onChange={e => { setSource(e.target.value as typeof source); setApercu(null) }}><option value="INDEPENDANT">Des indépendants (entrent « À l’essai »)</option><option value="SALARIE">Des salariés de l’enseigne (entrent « Actifs »)</option></select></label>
      </div>
      {apercu && <>
        <p className="bb-vivier-bilan"><b>{apercu.resume.ok}</b> à enregistrer · {apercu.resume.erreurs} en erreur · {apercu.resume.doublons} doublon(s) dans le fichier · {apercu.resume.deja} déjà au vivier{apercu.colonnesIgnorees.length ? ` · colonnes ignorées : ${apercu.colonnesIgnorees.join(', ')}` : ''}</p>
        <div className="bb-missions-table-wrap bb-vivier-apercu"><table><thead><tr><th>Ligne</th><th>Nom</th><th>Téléphone</th><th>Gouvernorat</th><th>État</th></tr></thead><tbody>{apercu.lignes.map(l => <tr key={l.n} data-etat={l.statut === 'OK' ? 'ok' : 'erreur'}><td>{l.n}</td><td>{l.nom}</td><td className="bb-vivier-tel">{l.telephone}</td><td>{l.gouvernorat ?? '—'}</td><td>{l.statut === 'OK' ? 'À enregistrer' : l.erreurs.join(' · ')}{l.avertissements.length > 0 && <small>{l.avertissements.join(' · ')}</small>}</td></tr>)}</tbody></table></div>
      </>}
      {err && <p role="alert" className="bb-missions-alert">{err}</p>}
      <DialogFooter><Button variant="ghost" onClick={onClose} disabled={busy}>Annuler</Button>{!apercu ? <Button onClick={() => void envoyer('apercu')} disabled={!fichier || busy}>Vérifier le fichier</Button> : <Button onClick={() => void envoyer('enregistrer')} disabled={busy || !apercu.resume.ok}>Enregistrer {apercu.resume.ok} intervenant(s)</Button>}</DialogFooter>
    </DialogContent>
  </Dialog>
}

function LiensInscription({ onClose }: { onClose: () => void }) {
  const [liens, setLiens] = useState<Lien[]>([]), [nouveau, setNouveau] = useState<string | null>(null)
  const [confirmer, fenetreConfirmation] = useConfirmation()
  const [libelle, setLibelle] = useState(''), [canal, setCanal] = useState('SPONTANEE'), [duree, setDuree] = useState(0), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const charger = useCallback(async () => { try { setLiens((await api<{ liens: Lien[] }>('/api/missions/terrain/liens')).liens) } catch (e) { setErr(e instanceof Error ? e.message : 'Chargement impossible.') } }, [])
  useEffect(() => { void charger() }, [charger])
  async function creer(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    try { const d = await api<{ lien: string }>('/api/missions/terrain/liens', { method: 'POST', body: JSON.stringify({ libelle, canal, dureeJours: duree }) }); setNouveau(d.lien); setLibelle(''); void charger() }
    catch (er) { setErr(er instanceof Error ? er.message : 'Création refusée.') } finally { setBusy(false) }
  }
  async function desactiver(l: Lien) {
    if (!(await confirmer({ titre: `Désactiver « ${l.libelle} » ?`, texte: 'Le lien n’acceptera plus d’inscriptions. Les personnes déjà inscrites restent dans votre vivier.', action: 'Désactiver', danger: true }))) return
    try { await api(`/api/missions/terrain/liens/${l.id}`, { method: 'PATCH', body: JSON.stringify({ actif: false }) }); void charger() } catch (e) { toast.error(e instanceof Error ? e.message : 'Refusé.') }
  }
  return <Dialog open onOpenChange={o => { if (!o) onClose() }}>
    <DialogContent className="bb-vivier-dialog sm:max-w-2xl max-h-[90vh] overflow-y-auto">
      <DialogHeader><DialogTitle>Liens d’inscription</DialogTitle><DialogDescription>Un lien public par canal de recrutement. Les inscrits entrent « À l’essai, à appeler » : votre appel est la vérification.</DialogDescription></DialogHeader>
      <form onSubmit={creer} className="bb-missions bb-vivier-form">
        <label className="bb-missions-wide">Nom du lien<input value={libelle} onChange={e => setLibelle(e.target.value)} placeholder="Bureau de l’emploi Kairouan" maxLength={80} required /></label>
        <label>Canal<select value={canal} onChange={e => setCanal(e.target.value)}>{Object.entries(CANAL_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label>Validité<select value={duree} onChange={e => setDuree(Number(e.target.value))}><option value={0}>Sans limite</option><option value={30}>30 jours</option><option value={90}>90 jours</option></select></label>
        <Button type="submit" disabled={busy} className="bb-missions-wide">Créer le lien</Button>
      </form>
      {nouveau && <div className="bb-vivier-lien-nouveau"><p>Lien montré une seule fois :</p><p className="bb-vivier-lien">{nouveau}</p><Button size="sm" variant="outline" onClick={() => void copier(nouveau)}><Copy aria-hidden />Copier</Button></div>}
      {err && <p role="alert" className="bb-missions-alert">{err}</p>}
      <div className="bb-missions-table-wrap"><table><thead><tr><th>Lien</th><th>Canal</th><th>Inscrits</th><th>État</th><th aria-label="Actions" /></tr></thead><tbody>{liens.map(l => <tr key={l.id}><td>{l.libelle}<small>créé le {new Date(l.creeLe).toLocaleDateString('fr-FR')}</small></td><td>{CANAL_LABEL[l.canal]}</td><td>{l.inscrits}</td><td>{l.utilisable ? `Actif${l.expireLe ? ` jusqu’au ${new Date(l.expireLe).toLocaleDateString('fr-FR')}` : ''}` : 'Inactif'}</td><td>{l.actif && <Button size="sm" variant="ghost" onClick={() => void desactiver(l)}>Désactiver</Button>}</td></tr>)}</tbody></table>{!liens.length && <p>Aucun lien pour l’instant.</p>}</div>
      {fenetreConfirmation}
    </DialogContent>
  </Dialog>
}

function Bureaux({ bureaux, onClose, onChanged }: { bureaux: Bureau[]; onClose: () => void; onChanged: () => void }) {
  const { nom: nomLieu, gouvernorats } = useLieux()
  const vide = { nom: '', contactNom: '', contactTel: '', contactEmail: '', zonesCodes: [] as string[], prime: '', prix: '', notes: '' }
  const [v, setV] = useState(vide), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const [confirmer, fenetreConfirmation] = useConfirmation()
  async function creer(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    const prime = lireDinars(v.prime), prix = lireDinars(v.prix)
    if (prime === null || prix === null) { setErr('Indiquez la prime par jour et le prix par questionnaire en dinars, par exemple 25 ou 30,500 (0 accepté).'); return }
    setBusy(true)
    try { await api('/api/missions/terrain/bureaux', { method: 'POST', body: JSON.stringify({ nom: v.nom, contactNom: v.contactNom, contactTel: v.contactTel || null, contactEmail: v.contactEmail || null, zonesCodes: v.zonesCodes, notes: v.notes || null, primeJourMillimes: prime, prixQuestionnaireMillimes: prix }) }); setV(vide); toast.success('Bureau ajouté'); onChanged() }
    catch (er) { setErr(er instanceof Error ? er.message : 'Création refusée.') } finally { setBusy(false) }
  }
  async function basculer(b: Bureau) {
    if (b.actif && !(await confirmer({ titre: `Désactiver « ${b.nom} » ?`, texte: 'Il ne sera plus proposé pour rattacher de nouveaux enquêteurs. Ceux déjà rattachés restent dans votre vivier. Vous pourrez le réactiver.', action: 'Désactiver', danger: true }))) return
    try { await api(`/api/missions/terrain/bureaux/${b.id}`, { method: 'PATCH', body: JSON.stringify({ version: b.version, actif: !b.actif }) }); onChanged() } catch (e) { toast.error(e instanceof Error ? e.message : 'Refusé.') }
  }
  return <Dialog open onOpenChange={o => { if (!o) onClose() }}>
    <DialogContent className="bb-vivier-dialog sm:max-w-2xl max-h-[90vh] overflow-y-auto">
      <DialogHeader><DialogTitle>Bureaux d’étude partenaires</DialogTitle><DialogDescription>Leurs enquêteurs entrent dans votre vivier rattachés au bureau. Leur espace partenaire (demandes d’intervention) arrivera avec le lot 7 ; il ne montrera jamais votre formulaire ni vos données.</DialogDescription></DialogHeader>
      <div className="bb-missions-table-wrap"><table><thead><tr><th>Bureau</th><th>Contact</th><th>Tarif par défaut</th><th>État</th><th aria-label="Actions" /></tr></thead><tbody>{bureaux.map(b => <tr key={b.id}><td>{b.nom}<small>{(b.zonesCodes ?? []).map(z => nomLieu(z)).join(', ')}</small></td><td>{b.contactNom}<small>{[b.contactTel, b.contactEmail].filter(Boolean).join(' · ')}</small></td><td className="bb-vivier-nowrap">{formatMillimes(b.primeJourMillimes)} / jour<small>{formatMillimes(b.prixQuestionnaireMillimes)} / questionnaire</small></td><td>{b.actif ? 'Actif' : 'Inactif'}</td><td><Button size="sm" variant="ghost" onClick={() => void basculer(b)}>{b.actif ? 'Désactiver' : 'Réactiver'}</Button></td></tr>)}</tbody></table>{!bureaux.length && <p>Aucun bureau pour l’instant.</p>}</div>
      <form onSubmit={creer} className="bb-missions bb-vivier-form">
        <label>Nom du bureau<input value={v.nom} onChange={e => setV({ ...v, nom: e.target.value })} required maxLength={100} /></label>
        <label>Contact<input value={v.contactNom} onChange={e => setV({ ...v, contactNom: e.target.value })} required maxLength={80} /></label>
        <label>Téléphone du contact<input value={v.contactTel} onChange={e => setV({ ...v, contactTel: e.target.value })} maxLength={30} /></label>
        <label>E-mail du contact<input type="email" value={v.contactEmail} onChange={e => setV({ ...v, contactEmail: e.target.value })} maxLength={120} /></label>
        <label>Prime par jour (DT)<input inputMode="decimal" value={v.prime} onChange={e => setV({ ...v, prime: e.target.value })} placeholder="ex. 25,000" required /></label>
        <label>Prix par questionnaire (DT)<input inputMode="decimal" value={v.prix} onChange={e => setV({ ...v, prix: e.target.value })} placeholder="ex. 5,000" required /></label>
        <fieldset className="bb-missions-wide"><legend>Gouvernorats couverts</legend><div className="bb-vivier-zones">{gouvernorats.map(g => <label key={g.code}><input type="checkbox" checked={v.zonesCodes.includes(g.code)} onChange={e => setV({ ...v, zonesCodes: e.target.checked ? [...v.zonesCodes, g.code] : v.zonesCodes.filter(z => z !== g.code) })} />{g.nom}</label>)}</div></fieldset>
        <label className="bb-missions-wide">Notes internes<textarea rows={2} value={v.notes} onChange={e => setV({ ...v, notes: e.target.value })} maxLength={500} /><small>Jamais montrées au bureau.</small></label>
        {err && <p role="alert" className="bb-missions-alert bb-missions-wide">{err}</p>}
        <Button type="submit" disabled={busy} className="bb-missions-wide"><Plus aria-hidden />Ajouter le bureau</Button>
      </form>
      {fenetreConfirmation}
    </DialogContent>
  </Dialog>
}


