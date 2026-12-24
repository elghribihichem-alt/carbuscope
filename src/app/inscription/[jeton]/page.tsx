'use client'
/** Inscription publique au vivier d'une enseigne (lien par canal de recrutement). */
import { use, useEffect, useState } from 'react'
import { tapi } from '@/components/terrain/api'
import '@/styles/black-baril-terrain.css'

// Lieux du référentiel territorial avec les noms de l'enseigne (lot R4b) : on choisit des codes, on affiche des noms.
type Lieu = { code: string; niveau: 'GOUVERNORAT' | 'DELEGATION'; parentCode: string | null; nom: string }
type Info = { enseigne: string; sections: { titre: string; texte: string }[]; lieux: Lieu[] }
const tri = (a: Lieu, b: Lieu) => a.nom.localeCompare(b.nom, 'fr')

export default function InscriptionPage({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = use(params)
  const [info, setInfo] = useState<Info | null>(null), [erreur, setErreur] = useState(''), [fait, setFait] = useState(''), [busy, setBusy] = useState(false)
  const [v, setV] = useState({ nom: '', telephone: '', governorateCode: '', delegationCode: '', zonesCodes: [] as string[], accord: false, site: '' })
  useEffect(() => { void tapi<Info>(`/api/inscription/${jeton}`).then(d => { if (d.ok) setInfo(d); else setErreur(d.error) }) }, [jeton])
  const envoyer = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErreur('')
    const d = await tapi<{ message: string }>(`/api/inscription/${jeton}`, { method: 'POST', body: JSON.stringify({ ...v, delegationCode: v.delegationCode || null, accord: v.accord || undefined, site: v.site || undefined }) })
    setBusy(false)
    if (!d.ok) setErreur(d.error); else setFait(d.message)
  }
  if (!info) return <div className="tx"><main className="tx-login"><div className="tx-carte"><h1>BLACK BARIL <span>Terrain</span></h1>{erreur ? <p className="tx-erreur" role="alert">{erreur}</p> : <p role="status">Chargement…</p>}</div></main></div>
  const gouvs = info.lieux.filter(l => l.niveau === 'GOUVERNORAT').sort(tri)
  if (fait) return <div className="tx"><main className="tx-login"><div className="tx-carte"><h1>Merci</h1><p>{fait}</p></div></main></div>
  return <div className="tx"><main className="tx-page">
    <header className="tx-entete"><div><small>{info.enseigne}</small><h1>Devenir intervenant terrain</h1></div></header>
    <div className="tx-conditions tx-conditions-courtes">{info.sections.map(s => <section key={s.titre}><h2>{s.titre}</h2><p>{s.texte}</p></section>)}</div>
    <form onSubmit={envoyer} className="tx-formulaire">
      <label>Nom et prénom<input className="tx-champ" value={v.nom} onChange={e => setV({ ...v, nom: e.target.value })} required maxLength={80} /></label>
      <label>Téléphone<input className="tx-champ" inputMode="tel" value={v.telephone} onChange={e => setV({ ...v, telephone: e.target.value })} placeholder="98 123 456" required /></label>
      <label>Gouvernorat<select className="tx-champ" value={v.governorateCode} onChange={e => setV({ ...v, governorateCode: e.target.value, delegationCode: '' })} required><option value="">Choisir…</option>{gouvs.map(g => <option key={g.code} value={g.code}>{g.nom}</option>)}</select></label>
      <label>Délégation<select className="tx-champ" value={v.delegationCode} onChange={e => setV({ ...v, delegationCode: e.target.value })} disabled={!v.governorateCode}><option value="">Non précisée</option>{info.lieux.filter(d => d.parentCode === v.governorateCode).sort(tri).map(d => <option key={d.code} value={d.code}>{d.nom}</option>)}</select></label>
      <fieldset><legend>J’accepte aussi d’aller à</legend><div className="tx-zones">{gouvs.filter(g => g.code !== v.governorateCode).map(g => <label key={g.code} className="tx-case"><input type="checkbox" checked={v.zonesCodes.includes(g.code)} onChange={e => setV({ ...v, zonesCodes: e.target.checked ? [...v.zonesCodes, g.code] : v.zonesCodes.filter(z => z !== g.code) })} />{g.nom}</label>)}</div></fieldset>
      <input className="tx-piege" tabIndex={-1} autoComplete="off" aria-hidden value={v.site} onChange={e => setV({ ...v, site: e.target.value })} />
      <label className="tx-case"><input type="checkbox" checked={v.accord} onChange={e => setV({ ...v, accord: e.target.checked })} required />J’ai lu ces informations et j’accepte d’être inscrit.</label>
      <button type="submit" className="tx-btn tx-btn-principal" disabled={busy}>{busy ? 'Envoi…' : 'M’inscrire'}</button>
      {erreur && <p className="tx-erreur" role="alert">{erreur}</p>}
    </form>
  </main></div>
}
