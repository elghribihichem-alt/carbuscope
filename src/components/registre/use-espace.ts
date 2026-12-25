'use client'

import { useCallback, useEffect, useState } from 'react'
import type { EspacePoints } from '@/lib/registre-terrain'

/** Le registre d'un module, lu à l'ouverture puis après chaque enregistrement. */
export function useEspacePoints(url: string) {
  const [espace, setEspace] = useState<EspacePoints | null>(null), [erreur, setErreur] = useState('')
  const recharger = useCallback(async (signal?: AbortSignal) => {
    const r = await fetch(url, { cache: 'no-store', signal }), d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(d.error ?? 'Points indisponibles.')
    setEspace(d); setErreur('')
  }, [url])
  useEffect(() => { const c = new AbortController(); recharger(c.signal).catch(e => { if (!c.signal.aborted) setErreur(e.message) }); return () => c.abort() }, [recharger])
  return { espace, erreur, recharger: useCallback(() => recharger(), [recharger]), reessayer: () => { setErreur(''); recharger().catch(e => setErreur(e.message)) } }
}
