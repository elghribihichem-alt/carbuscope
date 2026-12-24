'use client'

/** Dernier recours d'un écran. Après une mise à jour, un onglet resté ouvert demande des fichiers qui n'existent plus : on recharge une fois, seul. */
import { useEffect } from 'react'
import { Button } from '@/components/ui/button'

const CLE = 'bb-rechargement-version', DELAI_MS = 30_000
const ancienneVersion = (e: Error) => e.name === 'ChunkLoadError' || /failed to load chunk|loading chunk|dynamically imported module/i.test(e.message)

export default function ErreurEcran({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const perimee = ancienneVersion(error)
  useEffect(() => {
    console.error(error)
    if (!perimee) return
    try {
      if (Date.now() - Number(sessionStorage.getItem(CLE) ?? 0) < DELAI_MS) return
      sessionStorage.setItem(CLE, String(Date.now()))
    } catch { return } // sans mémoire de session, pas de rechargement automatique : il pourrait tourner en boucle
    window.location.reload()
  }, [error, perimee])
  return <main className="bb-lagune grid min-h-dvh place-items-center p-6"><section role="alert" className="max-w-md space-y-3 rounded-lg border bg-background p-6">
    <h1 className="text-lg font-semibold">{perimee ? 'BLACK BARIL a été mis à jour' : 'Cet écran a rencontré un problème'}</h1>
    <p className="text-sm text-muted-foreground">{perimee ? 'Rechargez la page pour utiliser la nouvelle version.' : 'Réessayez. Si le problème revient, rechargez la page.'}{error.digest ? ` Référence : ${error.digest}.` : ''}</p>
    <div className="flex gap-2">{!perimee && <Button onClick={reset}>Réessayer</Button>}<Button variant={perimee ? 'default' : 'outline'} onClick={() => window.location.reload()}>Recharger la page</Button></div>
  </section></main>
}
