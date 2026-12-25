'use client'

import { useEffect, useMemo, useState } from 'react'
import type { EspaceAffichage, Panneau } from '@/lib/affichage'
import { vuesDuPanneau, type Vue } from '@/lib/campagnes'
import { accesStations, ouvrirReseau, type Acces, type Reseau } from '@/lib/conduite'
import type { StationCarte } from '@/lib/stations-carte'

let chargement: Promise<Reseau> | null = null
/** Le réseau routier : un seul téléchargement par visite, seulement quand un écran en a besoin. */
const reseauRoutier = () => chargement ??= fetch('/donnees/reseau-conduite.json').then(r => r.ok ? r.json() : Promise.reject(new Error('Réseau routier indisponible.'))).then(ouvrirReseau).catch(e => { chargement = null; throw e })

let dernier: { reseau: Reseau; stations: string; acces: Acces } | null = null
/** Les mêmes stations relues après un enregistrement gardent leurs accès, donc les trajets déjà calculés. */
function accesDe(reseau: Reseau, stations: StationCarte[]) {
  const empreinte = JSON.stringify(stations)
  if (dernier?.reseau !== reseau || dernier.stations !== empreinte) dernier = { reseau, stations: empreinte, acces: accesStations(reseau, stations) }
  return dernier.acces
}
export type Lecture = { vues: Vue[]; /** Lit un panneau qui n'est pas encore dans le parc, comme une face proposée. */ lire: (p: Panneau) => Vue[]; routes: 'CHARGEMENT' | 'PRETES' | 'ABSENTES' }
/** Chaque face avec ce que rencontre le conducteur qui la voit. */
export function useVues(espace: EspaceAffichage): Lecture {
  const [reseau, setReseau] = useState<Reseau | null>(null), [absent, setAbsent] = useState(false)
  useEffect(() => { let vivant = true; reseauRoutier().then(r => { if (vivant) setReseau(r) }, () => { if (vivant) setAbsent(true) }); return () => { vivant = false } }, [])
  const lire = useMemo(() => { const r = reseau && { reseau, acces: accesDe(reseau, espace.stations) }; return (p: Panneau) => vuesDuPanneau(p, r) }, [reseau, espace.stations]), vues = useMemo(() => espace.panneaux.flatMap(lire), [espace.panneaux, lire])
  return { vues, lire, routes: reseau ? 'PRETES' : absent ? 'ABSENTES' : 'CHARGEMENT' }
}
