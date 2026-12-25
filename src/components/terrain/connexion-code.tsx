'use client'
/** Lien personnel puis code dicté : le même écran pour un intervenant (/terrain) et pour une régie (/regie). */
import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Smartphone } from 'lucide-react'
import { tapi } from './api'

export function ConnexionCode<T extends { minutes: number }>({ jeton, api, vers, espace, intro, attente }: { jeton: string; api: '/api/terrain' | '/api/regie'; vers: string; espace: string; intro: ReactNode; attente: (info: T) => ReactNode }) {
  const router = useRouter()
  const [info, setInfo] = useState<T | null>(null), [code, setCode] = useState(''), [erreur, setErreur] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const demander = async () => {
    setBusy(true); setErreur(null)
    const d = await tapi<T>(`${api}/code`, { method: 'POST', body: JSON.stringify({ jeton }) })
    setBusy(false)
    if (!d.ok) { setErreur(d.error); return }
    setInfo(d); setCode('')
  }
  const valider = async () => {
    if (!/^\d{6}$/.test(code)) { setErreur('Le code a 6 chiffres.'); return }
    setBusy(true); setErreur(null)
    const d = await tapi(`${api}/connexion`, { method: 'POST', body: JSON.stringify({ jeton, code }) })
    setBusy(false)
    if (!d.ok) { setErreur(d.error); return }
    router.replace(vers)
  }
  return <main className="tx-login">
    <div className="tx-carte">
      <span className="tx-icone" aria-hidden><Smartphone /></span>
      <h1>BLACK BARIL <span>{espace}</span></h1>
      {!info ? <>
        <p>{intro}</p>
        <button type="button" className="tx-btn tx-btn-principal" onClick={demander} disabled={busy}>{busy ? 'Demande…' : 'Demander mon code'}</button>
      </> : <>
        <p>{attente(info)} Il reste valable {info.minutes} minutes.</p>
        <input className="tx-champ tx-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code}
          onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} onKeyDown={e => { if (e.key === 'Enter') void valider() }} aria-label="Code à 6 chiffres" placeholder="••••••" />
        <button type="button" className="tx-btn tx-btn-principal" onClick={valider} disabled={busy || code.length !== 6}>{busy ? 'Vérification…' : 'Ouvrir mon espace'}</button>
        <button type="button" className="tx-btn tx-btn-discret" onClick={demander} disabled={busy}>Demander un nouveau code</button>
      </>}
      {erreur && <p className="tx-erreur" role="alert">{erreur}</p>}
      <p className="tx-petit">Ce lien est personnel : ne le partagez pas.</p>
    </div>
  </main>
}
