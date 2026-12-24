'use client'
/**
 * Application terrain (lot 1) : session, conditions d'utilisation, accueil. La tournée, les visites, les envois,
 * les honoraires et les messages arrivent au lot 3.
 */
import { useCallback, useEffect, useState } from 'react'
import { LogOut, ShieldCheck } from 'lucide-react'
import { tapi } from './api'

type Moi = { nom: string; prenom: string; enseigne: string; conditions: { version: string; acceptees: boolean; accepteesLe: string | null; sections: { titre: string; texte: string }[] } }

export function TerrainApp() {
  const [moi, setMoi] = useState<Moi | null>(null), [erreur, setErreur] = useState<{ message: string; code?: string } | null>(null)
  const [busy, setBusy] = useState(false), [lu, setLu] = useState(false)
  const charger = useCallback(async () => {
    const d = await tapi<Moi>('/api/terrain/moi')
    if (!d.ok) { setErreur({ message: d.error, code: d.code }); setMoi(null); return }
    setErreur(null); setMoi(d)
  }, [])
  useEffect(() => { void charger() }, [charger])
  const accepter = async () => {
    if (!moi) return
    setBusy(true)
    const d = await tapi('/api/terrain/conditions', { method: 'POST', body: JSON.stringify({ version: moi.conditions.version }) })
    setBusy(false)
    if (!d.ok) { setErreur({ message: d.error }); return }
    void charger()
  }
  const deconnecter = async () => { await tapi('/api/terrain/deconnexion', { method: 'POST' }); setMoi(null); setErreur({ message: 'Vous êtes déconnecté. Rouvrez le lien transmis par votre responsable pour revenir.', code: 'SESSION' }) }

  if (erreur && !moi) return <main className="tx-login"><div className="tx-carte"><h1>BLACK BARIL <span>Terrain</span></h1><p className="tx-erreur" role="alert">{erreur.message}</p>{!['SESSION', 'REMPLACE', 'REVOQUE'].includes(erreur.code ?? '') && <button type="button" className="tx-btn tx-btn-discret" onClick={() => void charger()}>Réessayer</button>}</div></main>
  if (!moi) return <main className="tx-login"><p role="status">Chargement…</p></main>

  if (!moi.conditions.acceptees) return <main className="tx-page">
    <header className="tx-entete"><div><small>{moi.enseigne}</small><h1>Conditions d’utilisation</h1></div></header>
    <p>Bonjour {moi.prenom}. Avant votre première mission, lisez comment l’application fonctionne et ce qu’elle relève.</p>
    <div className="tx-conditions" onScroll={e => { const t = e.currentTarget; if (t.scrollTop + t.clientHeight >= t.scrollHeight - 20) setLu(true) }}>
      {moi.conditions.sections.map(s => <section key={s.titre}><h2>{s.titre}</h2><p>{s.texte}</p></section>)}
    </div>
    <label className="tx-case"><input type="checkbox" checked={lu} onChange={e => setLu(e.target.checked)} />J’ai lu ces conditions et je les accepte.</label>
    <button type="button" className="tx-btn tx-btn-principal" disabled={!lu || busy} onClick={() => void accepter()}><ShieldCheck aria-hidden />Accepter et continuer</button>
    {erreur && <p className="tx-erreur" role="alert">{erreur.message}</p>}
    <p className="tx-petit">Version du {new Date(moi.conditions.version).toLocaleDateString('fr-FR')}</p>
  </main>

  return <main className="tx-page">
    <header className="tx-entete"><div><small>{moi.enseigne}</small><h1>Bonjour {moi.prenom}</h1></div><button type="button" className="tx-btn-icone" onClick={() => void deconnecter()} aria-label="Se déconnecter"><LogOut /></button></header>
    <section className="tx-vide">
      <h2>Aucune mission pour l’instant</h2>
      <p>Quand votre responsable vous confiera une mission, vous trouverez ici votre tournée de stations, vos formulaires, vos envois et vos honoraires.</p>
    </section>
    <p className="tx-petit">Conditions acceptées le {moi.conditions.accepteesLe ? new Date(moi.conditions.accepteesLe).toLocaleDateString('fr-FR') : '—'}.</p>
  </main>
}
