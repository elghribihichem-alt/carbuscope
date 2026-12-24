'use client'
/**
 * Administration › Noms des lieux (référentiel territorial, lot R2). Chaque enseigne choisit le nom qu'elle affiche pour
 * chaque gouvernorat et chaque délégation ; le code officiel ne change jamais. Sans choix, le nom par défaut s'applique.
 * Lecture : « Paramètres · Consulter ». Modification : « Paramètres · Administrer ».
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { MapPinned, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ModuleHeader } from '@/components/shell/module-page'
import { useAppStore } from '@/store/app-store'
import { allows } from '@/lib/tenant/matrix-policy'
import { cleLieu } from '@/lib/territoire/cle'
import '@/styles/black-baril-lieux.css'
import { invaliderLieux } from '@/components/territoire/lieux'

type Lieu = { code: string; niveau: 'GOUVERNORAT' | 'DELEGATION'; parentCode: string | null; district: string; nomDefaut: string; nomEnseigne: string | null; modifieLe: string | null; variantes: string[] }

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error((d as { error?: string }).error ?? (r.status >= 500 ? `Le serveur n’a pas pu répondre (erreur ${r.status}). Réessayez ; si cela persiste, prévenez l’administrateur.` : 'Opération impossible.'))
  return d as T
}

export function NomsDesLieux() {
  const session = useAppStore(s => s.session)
  const peutModifier = Boolean(session?.tenantId && session.role !== 'SUPER_ADMIN' && allows(session.matrix, 'settings', 'manage'))
  const [lieux, setLieux] = useState<Lieu[] | null>(null), [erreur, setErreur] = useState('')
  const [q, setQ] = useState(''), [gouv, setGouv] = useState(''), [seulsVotres, setSeulsVotres] = useState(false)
  const [brouillons, setBrouillons] = useState<Record<string, string>>({}), [enCours, setEnCours] = useState<string | null>(null)

  const charger = useCallback(async () => {
    try { setLieux((await api<{ lieux: Lieu[] }>('/api/tenant/territoire')).lieux); setErreur('') }
    catch (e) { setErreur(e instanceof Error ? e.message : 'Chargement impossible.') }
  }, [])
  useEffect(() => { void charger() }, [charger])

  const nom = (l: Lieu) => l.nomEnseigne ?? l.nomDefaut
  const gouvernorats = useMemo(() => (lieux ?? []).filter(l => l.niveau === 'GOUVERNORAT').sort((a, b) => nom(a).localeCompare(nom(b), 'fr')), [lieux])
  const groupes = useMemo(() => {
    if (!lieux) return []
    const k = cleLieu(q)
    const correspond = (l: Lieu) => !k || l.code.toLowerCase().includes(q.trim().toLowerCase()) || [l.nomDefaut, l.nomEnseigne ?? '', ...l.variantes].some(v => cleLieu(v).includes(k))
    return gouvernorats.filter(g => !gouv || g.code === gouv).map(g => {
      const dels = lieux.filter(l => l.parentCode === g.code).sort((a, b) => nom(a).localeCompare(nom(b), 'fr'))
      const garder = (l: Lieu) => correspond(l) && (!seulsVotres || l.nomEnseigne !== null)
      const visibles = dels.filter(garder)
      return { g, montrerG: garder(g) || visibles.length > 0, visibles }
    }).filter(x => x.montrerG)
  }, [lieux, gouvernorats, q, gouv, seulsVotres])
  const nbVotres = lieux?.filter(l => l.nomEnseigne !== null).length ?? 0

  async function enregistrer(l: Lieu) {
    const saisi = (brouillons[l.code] ?? '').trim()
    setEnCours(l.code)
    try {
      if (!saisi || saisi === l.nomDefaut) { setBrouillons(b => { const n = { ...b }; delete n[l.code]; return n }); setEnCours(null); await retablir(l); return }
      await api(`/api/tenant/territoire/${encodeURIComponent(l.code)}`, { method: 'PUT', body: JSON.stringify({ nom: saisi, attendu: l.nomEnseigne }) })
      toast.success(`Nom enregistré : ${saisi}`)
      setBrouillons(b => { const n = { ...b }; delete n[l.code]; return n })
      await charger(); invaliderLieux()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Enregistrement impossible.') }
    finally { setEnCours(null) }
  }

  async function retablir(l: Lieu) {
    if (l.nomEnseigne === null) return
    setEnCours(l.code)
    try {
      await api(`/api/tenant/territoire/${encodeURIComponent(l.code)}?attendu=${encodeURIComponent(l.nomEnseigne)}`, { method: 'DELETE' })
      toast.success(`${l.nomDefaut} : nom par défaut rétabli`)
      setBrouillons(b => { const n = { ...b }; delete n[l.code]; return n })
      await charger(); invaliderLieux()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Opération impossible.') }
    finally { setEnCours(null) }
  }

  const ligne = (l: Lieu) => {
    const brouillon = brouillons[l.code], valeur = brouillon ?? l.nomEnseigne ?? ''
    const modifie = brouillon !== undefined && brouillon.trim() !== (l.nomEnseigne ?? '')
    return <tr key={l.code} data-niveau={l.niveau}>
      <td><span className="bb-lieux-nom">{nom(l)}</span><small>{l.niveau === 'GOUVERNORAT' ? `Gouvernorat · ${l.district}` : 'Délégation'} · {l.code}</small></td>
      <td>{l.nomDefaut}</td>
      <td>{peutModifier
        ? <input className="bb-lieux-saisie" value={valeur} placeholder={l.nomDefaut} maxLength={80} aria-label={`Votre nom pour ${l.nomDefaut}`} disabled={enCours === l.code}
          onChange={e => setBrouillons(b => ({ ...b, [l.code]: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter' && modifie) void enregistrer(l); if (e.key === 'Escape') setBrouillons(b => { const n = { ...b }; delete n[l.code]; return n }) }} />
        : (l.nomEnseigne ?? <span className="text-muted-foreground">Nom par défaut</span>)}</td>
      <td className="bb-lieux-actions">{peutModifier && <>
        {modifie && <Button size="sm" onClick={() => void enregistrer(l)} disabled={enCours === l.code}>Enregistrer</Button>}
        {!modifie && l.nomEnseigne !== null && <Button size="sm" variant="ghost" onClick={() => void retablir(l)} disabled={enCours === l.code}><RotateCcw aria-hidden />Nom par défaut</Button>}
      </>}</td>
    </tr>
  }

  return <section className="bb-module-page bb-lieux space-y-4">
    <ModuleHeader title="Noms des lieux" category="Administration" icon={MapPinned}
      description="Le nom affiché pour chaque gouvernorat et chaque délégation dans votre enseigne : écrans, exports et rapports. Il n’existe pas d’orthographe officielle unique en Tunisie : choisissez la vôtre. Le code officiel, lui, ne change jamais." />
    {erreur && <p role="alert" className="bb-lieux-alerte">{erreur}</p>}
    {!lieux && !erreur && <p role="status">Chargement des 303 lieux…</p>}
    {lieux && <>
      <p className="text-sm">{nbVotres === 0 ? 'Vous utilisez les noms par défaut de BLACK BARIL pour les 303 lieux.' : `${nbVotres} nom(s) choisi(s) par votre enseigne ; les ${lieux.length - nbVotres} autres lieux gardent le nom par défaut.`}
        {!peutModifier && ' Consultation : le droit « Paramètres · Administrer » est nécessaire pour modifier les noms.'}</p>
      <div className="bb-lieux-outils">
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Nom, ancienne écriture ou code…" aria-label="Rechercher un lieu" />
        <select value={gouv} onChange={e => setGouv(e.target.value)} aria-label="Gouvernorat"><option value="">Tous les gouvernorats</option>{gouvernorats.map(g => <option key={g.code} value={g.code}>{nom(g)}</option>)}</select>
        <label className="bb-lieux-case"><input type="checkbox" checked={seulsVotres} onChange={e => setSeulsVotres(e.target.checked)} />Seulement vos noms</label>
      </div>
      {groupes.length === 0 ? <p>Aucun lieu ne correspond.</p> :
        <div className="bb-lieux-table"><table>
          <thead><tr><th>Lieu</th><th>Nom par défaut</th><th>Votre nom</th><th aria-label="Actions" /></tr></thead>
          <tbody>{groupes.flatMap(({ g, visibles }) => [ligne(g), ...visibles.map(ligne)])}</tbody>
        </table></div>}
      <p className="text-xs text-muted-foreground">Laissez « Votre nom » vide pour garder le nom par défaut. Entrée enregistre, Échap annule. Les anciennes écritures (« Djerba Midoun », « Médenine », « Al Munastir »…) restent reconnues à l’import et dans la recherche.</p>
    </>}
  </section>
}
