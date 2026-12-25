'use client'

import { useCallback, useEffect, useState } from 'react'
import { Map as Carte, Megaphone, Scale, Tags } from 'lucide-react'
import { envoyer } from '@/components/mouvements/envoyer'
import styles from '@/components/shell/carte-fiche.module.css'
import { ModuleHeader } from '@/components/shell/module-page'
import { ModuleTabs, type ModuleTab } from '@/components/shell/module-tabs'
import { useLieux } from '@/components/territoire/lieux'
import { Button } from '@/components/ui/button'
import type { EspaceAffichage } from '@/lib/affichage'
import type { EspaceCampagnes } from '@/lib/campagnes'
import { useAppStore } from '@/store/app-store'
import { toast } from 'sonner'
import { Campagnes } from './campagnes'
import { Panneaux } from './panneaux-workspace'
import { RegiesPrix } from './regies-prix'
import type { NoterOrientation } from './table-faces'
import { useVues } from './use-vues'

const ONGLETS: ModuleTab[] = [{ id: 'parc', label: 'Parc et carte', icon: Carte }, { id: 'campagnes', label: 'Campagnes', icon: Scale }, { id: 'prix', label: 'Régies et prix', icon: Tags }]
type Donnees = { espace: EspaceAffichage; campagnes: EspaceCampagnes }
async function lire<T>(url: string, signal?: AbortSignal): Promise<T> {
  const r = await fetch(url, { cache: 'no-store', signal }), d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error ?? 'Affichage urbain indisponible.')
  return d
}

export function AffichageModule() {
  const demande = useAppStore(s => s.nav.media), setNav = useAppStore(s => s.setNav), onglet = ONGLETS.some(o => o.id === demande) ? demande : 'parc'
  const [donnees, setDonnees] = useState<Donnees | null>(null), [erreur, setErreur] = useState('')
  const charger = useCallback(async (signal?: AbortSignal) => { const [espace, campagnes] = await Promise.all([lire<EspaceAffichage>('/api/affichage/panneaux', signal), lire<EspaceCampagnes>('/api/affichage/campagnes', signal)]); setDonnees({ espace, campagnes }); setErreur('') }, [])
  useEffect(() => { const c = new AbortController(); charger(c.signal).catch(e => { if (!c.signal.aborted) setErreur(e.message) }); return () => c.abort() }, [charger])
  return <div className="bb-module-page">
    <ModuleHeader title="Affichage urbain" icon={Megaphone} description="Où sont les panneaux, quelles stations ils servent, et où va l’argent de vos campagnes." />
    <ModuleTabs value={onglet} onChange={id => setNav('media', id)} items={ONGLETS} label="Affichage urbain"><div className="pt-4">
      {erreur ? <p role="alert" className={styles.erreur}>{erreur} <Button variant="outline" size="sm" onClick={() => { setErreur(''); charger().catch(e => setErreur(e.message)) }}>Réessayer</Button></p>
        : !donnees ? <p role="status" className={styles.vide}>Chargement…</p>
          : <Contenu {...donnees} onglet={onglet} recharger={() => charger()} />}
    </div></ModuleTabs>
  </div>
}

/** Les trois onglets lisent le trajet du conducteur, calculé une seule fois. Le parc s'affiche sans l'attendre. */
function Contenu({ espace, campagnes, onglet, recharger }: Donnees & { onglet: string; recharger: () => Promise<void> }) {
  const lecture = useVues(espace), { vues, lire, routes } = lecture, { nom } = useLieux(), auteur = useAppStore(s => s.session?.name) ?? 'Utilisateur', dire = (c: string) => nom(c) || c
  const noter: NoterOrientation = async (v, orientation) => {
    try { await envoyer('/api/affichage/panneaux', 'PATCH', { action: 'ORIENTATION', id: v.panneau.id, version: v.panneau.origine === 'PRIVE' ? v.panneau.version : v.panneau.versionConstats, faceId: v.face.id, orientation }); await recharger(); toast.success(orientation ? `Orientation de ${v.face.code} notée.` : `Orientation de ${v.face.code} effacée.`) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Enregistrement indisponible.') }
  }
  if (onglet === 'parc') return <Panneaux espace={espace} socle={false} lecture={lecture} noter={espace.droits.modifier ? noter : undefined} recharger={recharger} />
  if (routes === 'CHARGEMENT') return <p role="status" className={styles.vide}>Lecture du réseau routier…</p>
  return <>
    {routes === 'ABSENTES' && <p role="alert" className={styles.erreur}>Le réseau routier n’a pas pu être chargé : aucun trajet ne peut être calculé. Rechargez la page.</p>}
    {!espace.stationsDisponibles && <p className={styles.alerte}>Sans le droit de consulter Mes stations, aucun trajet vers vos stations ne peut être montré.</p>}
    {onglet === 'campagnes' ? <Campagnes espace={espace} donnees={campagnes} vues={vues} lire={lire} nom={dire} auteur={auteur} noter={espace.droits.modifier ? noter : undefined} recharger={recharger} />
      : <RegiesPrix vues={vues} grille={campagnes.grille} nom={dire} modifier={espace.droits.modifier} exporter={espace.droits.exporter} recharger={recharger} />}
  </>
}
