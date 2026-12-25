'use client'

import { useEffect, useMemo, useState } from 'react'
import type { EspaceAffichage } from '@/lib/affichage'
import { vueDe, type Vue } from '@/lib/campagnes'
import { accesStations, lireFace, ouvrirReseau, type Reseau } from '@/lib/conduite'

let chargement: Promise<Reseau> | null = null
/** Le réseau routier : un seul téléchargement par visite, seulement quand un écran en a besoin. */
const reseauRoutier = () => chargement ??= fetch('/donnees/reseau-conduite.json').then(r => r.ok ? r.json() : Promise.reject(new Error('Réseau routier indisponible.'))).then(ouvrirReseau).catch(e => { chargement = null; throw e })

/** Chaque face avec ce que rencontre le conducteur qui la voit. */
export function useVues(espace: EspaceAffichage): { vues: Vue[]; routes: 'CHARGEMENT' | 'PRETES' | 'ABSENTES' } {
  const [reseau, setReseau] = useState<Reseau | null>(null), [absent, setAbsent] = useState(false)
  useEffect(() => { let vivant = true; reseauRoutier().then(r => { if (vivant) setReseau(r) }, () => { if (vivant) setAbsent(true) }); return () => { vivant = false } }, [])
  const vues = useMemo(() => {
    const acces = reseau && accesStations(reseau, espace.stations)
    return espace.panneaux.flatMap(p => p.faces.map(f => vueDe(p, f, reseau && acces ? lireFace(reseau, acces, p.point, f.orientation) : [])))
  }, [reseau, espace])
  return { vues, routes: reseau ? 'PRETES' : absent ? 'ABSENTES' : 'CHARGEMENT' }
}
