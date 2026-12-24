'use client'
import { useEffect, useState } from 'react'
import { FlaskConical } from 'lucide-react'

export type JeuDemonstration = 'parc' | 'cites' | 'projets' | 'mouvements' | 'pouvoirAchat' | 'foncier' | 'trafic'
export type EtatDemonstration = { jeux: Record<Exclude<JeuDemonstration, 'trafic'>, number>; traficDisponible: boolean; axes: number }

const LIBELLES: Record<JeuDemonstration, string> = {
  parc: 'parc automobile', cites: 'cités et leur population', projets: 'projets d’infrastructure',
  mouvements: 'mouvements du marché', pouvoirAchat: 'pouvoir d’achat', foncier: 'foncier', trafic: 'trafic routier',
}

let enCours: Promise<EtatDemonstration | null> | null = null
/** État partagé (une seule requête par page). */
export function chargerEtatDemonstration(): Promise<EtatDemonstration | null> {
  enCours ??= fetch('/api/demonstration', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null)
  return enCours
}

/** Libellés des jeux concernés encore en démonstration (trafic : « non disponible »). */
export function jeuxEnDemonstration(etat: EtatDemonstration | null, jeux: JeuDemonstration[]): { demo: string[]; indisponibles: string[] } {
  if (!etat) return { demo: [], indisponibles: [] }
  return {
    demo: jeux.filter(j => j !== 'trafic' && (etat.jeux[j as Exclude<JeuDemonstration, 'trafic'>] ?? 0) > 0).map(j => LIBELLES[j]),
    indisponibles: jeux.includes('trafic') && !etat.traficDisponible ? [LIBELLES.trafic] : [],
  }
}

/**
 * Bandeau « Démonstration » : s'affiche tant qu'un des jeux utilisés par l'écran vient du seed.
 * Disparaît de lui-même quand la source réelle est importée. Ne jamais le masquer à la main.
 */
export function BandeauDemonstration({ jeux, className }: { jeux: JeuDemonstration[]; className?: string }) {
  const [etat, setEtat] = useState<EtatDemonstration | null>(null)
  useEffect(() => { let vivant = true; void chargerEtatDemonstration().then(e => { if (vivant) setEtat(e) }); return () => { vivant = false } }, [])
  const { demo, indisponibles } = jeuxEnDemonstration(etat, jeux)
  if (!demo.length && !indisponibles.length) return null
  return (
    <div role="note" className={`bb-bandeau-demo ${className ?? ''}`}>
      <FlaskConical aria-hidden />
      <p>
        {demo.length > 0 && <><strong>Données de démonstration</strong> : {demo.join(', ')}. Elles ne proviennent d’aucune source officielle et ne doivent pas être lues comme réelles. </>}
        {indisponibles.length > 0 && <><strong>Non disponible</strong> : {indisponibles.join(', ')} (aucun comptage sourcé, critère non noté).</>}
      </p>
    </div>
  )
}
