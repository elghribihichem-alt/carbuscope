'use client'
/**
 * Connexion de l'intervenant : il a ouvert le lien transmis par son responsable. Il demande un code, son responsable
 * le lui dicte par téléphone (aucun SMS n'est envoyé), il le saisit et son espace s'ouvre.
 */
import { use, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Smartphone } from 'lucide-react'
import { tapi } from '@/components/terrain/api'

export default function LienPage({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = use(params)
  const router = useRouter()
  const [etape, setEtape] = useState<'demande' | 'code'>('demande')
  const [info, setInfo] = useState<{ prenom: string; telephone: string; enseigne: string; minutes: number } | null>(null)
  const [code, setCode] = useState(''), [erreur, setErreur] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const demander = async () => {
    setBusy(true); setErreur(null)
    const d = await tapi<{ prenom: string; telephone: string; enseigne: string; minutes: number }>('/api/terrain/code', { method: 'POST', body: JSON.stringify({ jeton }) })
    setBusy(false)
    if (!d.ok) { setErreur(d.error); return }
    setInfo(d); setEtape('code'); setCode('')
  }
  const valider = async () => {
    if (!/^\d{6}$/.test(code)) { setErreur('Le code a 6 chiffres.'); return }
    setBusy(true); setErreur(null)
    const d = await tapi('/api/terrain/connexion', { method: 'POST', body: JSON.stringify({ jeton, code }) })
    setBusy(false)
    if (!d.ok) { setErreur(d.error); return }
    router.replace('/terrain')
  }
  return <main className="tx-login">
    <div className="tx-carte">
      <span className="tx-icone" aria-hidden><Smartphone /></span>
      <h1>BLACK BARIL <span>Terrain</span></h1>
      {etape === 'demande' ? <>
        <p>Votre responsable vous a transmis ce lien pour ouvrir votre espace de missions. Pour vérifier que c’est bien vous, demandez un code : <b>votre responsable vous l’annoncera par téléphone</b>.</p>
        <button type="button" className="tx-btn tx-btn-principal" onClick={demander} disabled={busy}>{busy ? 'Demande…' : 'Demander mon code'}</button>
      </> : <>
        <p>Bonjour {info?.prenom}. Votre code a été transmis à votre responsable{info?.enseigne ? ` chez ${info.enseigne}` : ''} : il va vous appeler au <b>{info?.telephone}</b> pour vous le donner. Il reste valable {info?.minutes} minutes.</p>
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
