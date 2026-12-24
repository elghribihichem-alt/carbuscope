'use client'
import '@/styles/black-baril-lieux.css'
/**
 * Lieux côté écran (lot R4a) : la liste vient de /api/geography/lieux, avec les noms choisis par l'enseigne.
 *   useLieux()       { lieux, nom(code), pret }   chargée une fois par page, partagée par tous les composants
 *   <ChoixLieu>      gouvernorat puis délégation, en listes : on choisit, on ne tape plus de nom
 *   invaliderLieux() après une modification dans Administration › Noms des lieux
 */
import { useEffect, useMemo, useState } from 'react'
import { codeGouvernorat } from '@/lib/territoire/gouvernorats'

export type LieuEcran = { code: string; niveau: 'GOUVERNORAT' | 'DELEGATION'; parentCode: string | null; nom: string }

let chargement: Promise<LieuEcran[]> | null = null
const EVENEMENT = 'bb-lieux-modifies'

function charger(): Promise<LieuEcran[]> {
  chargement ??= fetch('/api/geography/lieux', { cache: 'no-store' })
    .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((d: { lieux: LieuEcran[] }) => d.lieux)
    .catch(e => { chargement = null; throw e })
  return chargement
}

export function invaliderLieux() {
  chargement = null
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENEMENT))
}

export function useLieux() {
  const [lieux, setLieux] = useState<LieuEcran[] | null>(null)
  const [erreur, setErreur] = useState(false)
  useEffect(() => {
    let vivant = true
    const lire = () => charger().then(l => { if (vivant) { setLieux(l); setErreur(false) } }, () => { if (vivant) setErreur(true) })
    lire()
    window.addEventListener(EVENEMENT, lire)
    return () => { vivant = false; window.removeEventListener(EVENEMENT, lire) }
  }, [])
  return useMemo(() => {
    const parCode = new Map((lieux ?? []).map(l => [l.code, l]))
    const tri = (a: LieuEcran, b: LieuEcran) => a.nom.localeCompare(b.nom, 'fr')
    return {
      lieux: lieux ?? [], pret: lieux !== null, erreur,
      /** Nom affiché d'un code ; à défaut, le texte de secours (ancienne colonne), jamais un code brut à l'écran. */
      nom: (code: string | null | undefined, secours?: string | null) => (code && parCode.get(code)?.nom) || secours || '',
      gouvernorats: (lieux ?? []).filter(l => l.niveau === 'GOUVERNORAT').sort(tri),
      delegations: (gouv: string | null | undefined) => (lieux ?? []).filter(l => l.niveau === 'DELEGATION' && l.parentCode === gouv).sort(tri),
    }
  }, [lieux, erreur])
}

/**
 * Noms de l'enseigne pour des fiches qui gardent un gouvernorat en toutes lettres (hubs, louages) et une délégation par son
 * code officiel. Une délégation saisie avant le référentiel (texte libre) s'affiche telle quelle.
 */
export function useNomLieu() {
  const { nom } = useLieux()
  return useMemo(() => ({
    gouv: (valeur: string | null | undefined) => nom(codeGouvernorat(valeur), valeur),
    deleg: (valeur: string | null | undefined) => (valeur?.startsWith('DIS-') ? nom(valeur) : valeur ?? ''),
  }), [nom])
}

/** Liste des délégations d'un gouvernorat ; la valeur est le code officiel. Un ancien texte libre reste visible, à rattacher. */
export function SelectDelegation({ gouvernorat, valeur, onChange, libelle }: { gouvernorat: string; valeur: string; onChange: (code: string) => void; libelle: string }) {
  const { delegations, pret } = useLieux()
  const ancien = valeur && !valeur.startsWith('DIS-') ? valeur : ''
  return (
    <select aria-label={libelle} value={valeur} disabled={!pret} onChange={e => onChange(e.target.value)}>
      <option value="">{pret ? 'Non renseignée' : 'Chargement…'}</option>
      {ancien && <option value={ancien}>{ancien} (ancienne saisie, à rattacher)</option>}
      {delegations(codeGouvernorat(gouvernorat)).map(d => <option key={d.code} value={d.code}>{d.nom}</option>)}
    </select>
  )
}

export type ValeurLieu = { governorateCode: string | null; delegationCode: string | null }

export function ChoixLieu({ valeur, onChange, delegation = 'requise', desactive, idPrefixe = 'lieu' }: {
  valeur: ValeurLieu; onChange: (v: ValeurLieu) => void
  delegation?: 'requise' | 'facultative' | 'aucune'; desactive?: boolean; idPrefixe?: string
}) {
  const { gouvernorats, delegations, pret, erreur } = useLieux()
  const dels = delegations(valeur.governorateCode)
  return (
    <div className="bb-choix-lieu">
      <label htmlFor={`${idPrefixe}-g`}>Gouvernorat
        <select id={`${idPrefixe}-g`} value={valeur.governorateCode ?? ''} disabled={desactive || !pret} required
          onChange={e => onChange({ governorateCode: e.target.value || null, delegationCode: null })}>
          <option value="">{erreur ? 'Liste indisponible' : pret ? 'Choisir…' : 'Chargement…'}</option>
          {gouvernorats.map(g => <option key={g.code} value={g.code}>{g.nom}</option>)}
        </select>
      </label>
      {delegation !== 'aucune' && (
        <label htmlFor={`${idPrefixe}-d`}>Délégation
          <select id={`${idPrefixe}-d`} value={valeur.delegationCode ?? ''} disabled={desactive || !valeur.governorateCode} required={delegation === 'requise'}
            onChange={e => onChange({ ...valeur, delegationCode: e.target.value || null })}>
            <option value="">{delegation === 'facultative' ? '— (facultatif)' : 'Choisir…'}</option>
            {dels.map(d => <option key={d.code} value={d.code}>{d.nom}</option>)}
          </select>
        </label>
      )}
    </div>
  )
}
