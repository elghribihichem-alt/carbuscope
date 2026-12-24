'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function ActivationForm() {
  const token = useRef('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  useEffect(() => {
    const invitation = new URLSearchParams(window.location.hash.slice(1)).get('invitation')
    if (invitation) {
      token.current = invitation
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token.current) { setError('Ouvrez le lien d’invitation transmis par votre administrateur.'); return }
    const data = new FormData(event.currentTarget)
    if (data.get('password') !== data.get('confirm')) { setError('Les deux mots de passe doivent être identiques.'); return }
    setError('')
    setBusy(true)
    try {
      const response = await fetch('/api/auth/invitation', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: token.current, password: data.get('password') }),
      })
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? 'Activation indisponible.')
      token.current = ''
      setDone(true)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Activation indisponible.')
    } finally {
      setBusy(false)
    }
  }

  return <Card className="w-full">
    <CardHeader><CardTitle>Activer mon compte BLACK BARIL</CardTitle></CardHeader>
    <CardContent>
      {done ? <div className="space-y-3"><p role="status">Votre compte est activé.</p><Button asChild><Link href="/connexion">Se connecter</Link></Button></div>
        : <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-muted-foreground">Choisissez un mot de passe de 12 caractères minimum.</p>
          <div className="space-y-1"><Label htmlFor="password">Mot de passe</Label><Input id="password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required/></div>
          <div className="space-y-1"><Label htmlFor="confirm">Confirmer le mot de passe</Label><Input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={12} maxLength={72} required/></div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={busy}>{busy ? 'Activation…' : 'Activer le compte'}</Button>
        </form>}
    </CardContent>
  </Card>
}
