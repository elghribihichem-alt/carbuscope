'use client'
/**
 * Mission Builder · confirmation d'une action, dans une fenêtre de l'application (jamais `window.confirm` :
 * la fenêtre native du navigateur sort de la charte, n'est pas traduisible et se bloque dans certains navigateurs).
 *
 *   const [confirmer, fenetreConfirmation] = useConfirmation()
 *   if (!(await confirmer({ titre: 'Révoquer l’accès ?', texte: '…', action: 'Révoquer', danger: true }))) return
 *   …
 *   return <>{…}{fenetreConfirmation}</>
 */
import { useCallback, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

export type DemandeConfirmation = {
  titre: string
  texte: React.ReactNode
  /** Libellé du bouton qui confirme : un verbe (« Révoquer »), jamais « OK ». */
  action: string
  /** Action qui coupe ou retire quelque chose : bouton rouge. */
  danger?: boolean
}

export function useConfirmation(): [(d: DemandeConfirmation) => Promise<boolean>, React.ReactNode] {
  const [demande, setDemande] = useState<DemandeConfirmation | null>(null)
  const reponse = useRef<((ok: boolean) => void) | null>(null)

  const confirmer = useCallback((d: DemandeConfirmation) => new Promise<boolean>(resolve => {
    reponse.current?.(false) // une demande précédente restée ouverte vaut refus
    reponse.current = resolve
    setDemande(d)
  }), [])

  const fermer = (ok: boolean) => { reponse.current?.(ok); reponse.current = null; setDemande(null) }

  const fenetre = <Dialog open={!!demande} onOpenChange={o => { if (!o) fermer(false) }}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{demande?.titre}</DialogTitle>
        <DialogDescription>{demande?.texte}</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button variant="outline" onClick={() => fermer(false)}>Annuler</Button>
        <Button variant={demande?.danger ? 'destructive' : 'default'} onClick={() => fermer(true)} autoFocus>{demande?.action}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>

  return [confirmer, fenetre]
}
