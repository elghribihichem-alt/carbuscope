'use client'
/**
 * Choix d'un territoire (19/12/2026) : gouvernorats entiers ou délégations isolées, à l'intérieur d'un plafond
 * (le périmètre du profil). Sert au périmètre propre d'un utilisateur dans la Matrice ; noms de l'enseigne (useLieux).
 */
import { useState } from 'react'
import { useLieux } from './lieux'
import { dansTerritoire, type Territoire } from '@/lib/territoire/perimetre'

export function ChoixTerritoire({ plafond, valeur, onChange, desactive, nomPlafond }: {
  plafond: Territoire | null; valeur: Territoire; onChange: (t: Territoire) => void; desactive?: boolean; nomPlafond?: string
}) {
  const { gouvernorats, delegations, pret } = useLieux()
  const [ouverts, setOuverts] = useState<string[]>(() => [...new Set(valeur.delegations.map(d => /(TN-\d{2})-DE-/.exec(d)?.[1] ?? ''))])
  if (!pret) return <p className="text-xs text-muted-foreground">Chargement des lieux…</p>
  const gouvPermis = (g: string) => !plafond || plafond.codes.includes(g)
  const delegPermise = (g: string, d: string) => !plafond || dansTerritoire(plafond, g, d)
  const visibles = gouvernorats.filter(g => gouvPermis(g.code) || delegations(g.code).some(d => delegPermise(g.code, d.code)))
  const basculerGouv = (g: string, oui: boolean) => onChange({
    codes: oui ? [...valeur.codes, g] : valeur.codes.filter(c => c !== g),
    delegations: valeur.delegations.filter(d => !d.includes(`${g}-DE-`)),
  })
  const basculerDeleg = (d: string, oui: boolean) => onChange({ ...valeur, delegations: oui ? [...valeur.delegations, d] : valeur.delegations.filter(x => x !== d) })
  const nb = valeur.codes.length + valeur.delegations.length
  return (
    <div className="bb-choix-territoire space-y-2">
      <p className="text-xs text-muted-foreground">
        {nomPlafond ? `Dans la limite du profil « ${nomPlafond} ». ` : ''}Cochez un gouvernorat entier, ou ouvrez-le pour choisir des délégations.
        {' '}{nb ? `${valeur.codes.length} gouvernorat(s) entier(s), ${valeur.delegations.length} délégation(s).` : 'Rien n’est encore choisi.'}
      </p>
      <ul className="grid gap-1 sm:grid-cols-2">
        {visibles.map(g => {
          const entier = valeur.codes.includes(g.code), ouvert = ouverts.includes(g.code)
          const dels = delegations(g.code).filter(d => delegPermise(g.code, d.code))
          const choisies = dels.filter(d => valeur.delegations.includes(d.code)).length
          return (
            <li key={g.code} className="rounded border bg-background px-2 py-1 text-xs">
              <div className="flex items-center gap-2">
                <label className="flex flex-1 items-center gap-2">
                  <input type="checkbox" checked={entier} disabled={desactive || !gouvPermis(g.code)} onChange={e => basculerGouv(g.code, e.target.checked)} />
                  <span>{g.nom}{!gouvPermis(g.code) ? ' (délégations du profil seulement)' : ''}</span>
                </label>
                {!entier && <button type="button" className="text-[#0f7d8c] underline-offset-2 hover:underline" aria-expanded={ouvert}
                  onClick={() => setOuverts(o => ouvert ? o.filter(x => x !== g.code) : [...o, g.code])}>
                  {choisies ? `${choisies} délégation(s)` : 'Délégations'} {ouvert ? '▴' : '▾'}
                </button>}
              </div>
              {ouvert && !entier && (
                <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 border-t pt-1">
                  {dels.map(d => (
                    <label key={d.code} className="flex items-center gap-2">
                      <input type="checkbox" checked={valeur.delegations.includes(d.code)} disabled={desactive} onChange={e => basculerDeleg(d.code, e.target.checked)} />
                      {d.nom}
                    </label>
                  ))}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
