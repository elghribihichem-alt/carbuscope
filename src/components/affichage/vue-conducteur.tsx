'use client'

import { useEffect, useRef, useState } from 'react'
import { brandLogoSource } from '@/components/shell/brand-logo'
import { Button } from '@/components/ui/button'
import { AVIS, type Vue } from '@/lib/campagnes'
import type { Sens } from '@/lib/conduite'
import { distance, nombre } from '@/lib/stations-carte'
import styles from './affichage.module.css'

const OEIL_M = 1.2, LOIN = 150, PRES = 20
/** Les mots du message, répartis en lignes de même longueur environ. */
function enLignes(texte: string, max: number) {
  const lignes: string[] = []
  for (const mot of texte.trim().split(/\s+/).filter(Boolean)) { const l = lignes.at(-1); if (l && `${l} ${mot}`.length <= max) lignes[lignes.length - 1] = `${l} ${mot}`; else lignes.push(mot) }
  return lignes
}

/** Le panneau vu de la route, à l'échelle : ses vraies dimensions quand elles sont connues, sinon 4 × 2,5 m et 2,5 m de haut. */
export function VueConducteur({ vue, sens, message, enseigne, marque, onMessage }: { vue: Vue; sens: Sens | null; message: string; enseigne: string; marque: string | null; onMessage: (m: string) => void }) {
  const [metres, setMetres] = useState(26), [vitesse, setVitesse] = useState(50), [nuit, setNuit] = useState(false), [roule, setRoule] = useState(false), image = useRef(0)
  const { largeurM, hauteurM, basM, eclairage } = vue.face, l = largeurM ?? 4, h = hauteurM ?? 2.5, bas = basM ?? 2.5
  const arreter = () => { cancelAnimationFrame(image.current); setRoule(false) }
  useEffect(() => () => cancelAnimationFrame(image.current), [])
  function rouler() {
    if (roule) { arreter(); return }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setMetres(metres > 25 ? PRES : LOIN); return }
    const depart = metres > 30 ? metres : LOIN, t0 = performance.now(); setRoule(true)
    const pas = (t: number) => { const m = depart - vitesse / 3.6 * Math.max(0, t - t0) / 1000; if (m <= PRES) { setMetres(PRES); setRoule(false); return } setMetres(m); image.current = requestAnimationFrame(pas) }
    image.current = requestAnimationFrame(pas)
  }
  // Un mètre vaut k pixels à cette distance ; l'horizon est à la hauteur de l'œil.
  const k = 700 / metres, gauche = sens?.panneauADroite === false, x = gauche ? 300 - (6.6 + l) * k : 300 + 5.2 * k, y = 180 - (bas + h - OEIL_M) * k
  const L = l * 100, H = h * 100, bandeau = H * .26, lignes = enLignes(message || 'Votre message ici', Math.max(8, Math.round(9.5 * L / H))), n = Math.max(1, lignes.length), corps = Math.min((H - bandeau) * .8 / n, L * 1.5 / Math.max(6, ...lignes.map(t => t.length))), logo = brandLogoSource(marque)
  const eclaire = eclairage === 'OUI' || eclairage === 'SOLAIRE', voile = nuit ? eclaire ? .1 : .68 : 0, mots = message.trim().split(/\s+/).filter(Boolean).length
  const pied = sens?.notre && vue.face.orientation ? `Station ${sens.notre.droite ? 'à droite' : 'à gauche'}, ${distance(sens.notre.km)}` : enseigne
  const c = nuit ? { ciel: '#1a2330', sol: '#10161d', ville: '#0c1117', route: '#1f2a37', trait: '#8d96a1', pied: '#33404f' } : { ciel: '#dce7ea', sol: '#d3ccbd', ville: '#b9c4c8', route: '#6b7480', trait: '#ffffff', pied: '#343c46' }
  return <section className={styles.bloc} aria-label="Ce que voit le conducteur">
    <div className={styles.tete}><h2>Ce que voit le conducteur</h2><div className={styles.groupe} role="group" aria-label="Moment">{([['Jour', false], ['Nuit', true]] as const).map(([t, v]) => <Button key={t} size="sm" variant="outline" aria-pressed={nuit === v} onClick={() => setNuit(v)}>{t}</Button>)}</div></div>
    <div className={styles.scene} style={{ background: c.ciel }}>
      <svg viewBox="0 -80 640 410" role="img" aria-label={`Panneau ${vue.face.code} vu de la route à ${Math.round(metres)} mètres`}>
        <rect y="-80" width="640" height="410" fill={c.ciel} /><rect y="180" width="640" height="150" fill={c.sol} />
        <path d="M0 180V168H46V158H92V170H150V162H196V174H262V180ZM352 180V172H398V160H440V169H505V155H548V166H640V180Z" fill={c.ville} />
        <path d="M300 180L-700 330H-1700ZM300 180L737 330H-387Z" fill={c.route} />
        <path d="M300 180L737 330H722ZM300 180L-387 330H-404ZM300 180L-700 330H-716ZM263 205L258 205L225 226L233 226ZM207 243L197 243L120 288L138 288ZM100 312L80 312L48 330L72 330Z" fill={c.trait} />
        <path d="M365 273L348 248L326 248L347 236L388 248L366 248L390 273ZM149 198L104 203L97 203L45 210L117 203L110 203L154 198Z" fill={c.trait} />
        <g transform={`translate(${x} ${y}) scale(${k / 100})`}>
          <path d={`M${L * .2} ${H}V${H + bas * 100}M${L * .8} ${H}V${H + bas * 100}`} stroke={c.pied} strokeWidth="22" /><rect x="-10" y="-10" width={L + 20} height={H + 20} fill="#343c46" /><rect width={L} height={H} fill="#fff" />
          <rect y={H - bandeau} width={L} height={bandeau} fill="#0f7d8c" />
          {lignes.map((t, i) => <text key={i} x={L * .06} y={(H - bandeau) / 2 + corps * (i - (n - 1) / 2) + corps * .35} fontFamily="var(--font-sans, sans-serif)" fontWeight="700" fontSize={corps} fill={message ? '#14181f' : '#b4bcc5'}>{t}</text>)}
          <text x={L * .06} y={H - bandeau * .32} fontFamily="var(--font-sans, sans-serif)" fontWeight="600" fontSize={Math.min(bandeau * .5, L * .74 / (pied.length * .55))} fill="#fff">{pied}</text>
          {logo && <><rect x={L - bandeau * 1.1} y={H - bandeau * .92} width={bandeau} height={bandeau * .84} rx="4" fill="#fff" /><image href={logo} x={L - bandeau * 1.04} y={H - bandeau * .86} width={bandeau * .88} height={bandeau * .72} /></>}
          <rect x="-10" y="-10" width={L + 20} height={H + 20} fill="#0b0f15" opacity={voile} />
        </g>
      </svg>
      <p>Panneau à {Math.round(metres)} m</p>{nuit && !eclaire && <p>{eclairage === 'NON' ? 'Panneau non éclairé' : 'Éclairage à relever : montré sans lumière'}</p>}
    </div>
    <div className={styles.groupe}><Button size="sm" onClick={rouler}>{roule ? 'Arrêter' : 'Rouler'}</Button><input className={styles.curseur} type="range" aria-label="Distance du panneau" min={PRES} max={LOIN} value={Math.round(metres)} onChange={e => { arreter(); setMetres(Number(e.target.value)) }} />
      <span className={styles.groupe} role="group" aria-label="Vitesse, en km/h">{[50, 70, 90].map(v => <Button key={v} size="sm" variant="outline" aria-pressed={vitesse === v} onClick={() => { arreter(); setVitesse(v) }}>{v}</Button>)}<small>km/h</small></span></div>
    <input type="text" aria-label="Message de l’affiche" maxLength={60} value={message} placeholder="Le message de l’affiche" onChange={e => onMessage(e.target.value)} />
    <p className={styles.lu}><strong>{nombre(metres / (vitesse / 3.6), 1)} s</strong><span>pour lire {mots ? `${mots} mot${mots > 1 ? 's' : ''}` : 'l’affiche'}, à {Math.round(metres)} m et {vitesse} km/h{!largeurM && '. Dimensions supposées : 4 × 2,5 m'}{basM === null && `${largeurM ? '. Hauteur' : ' ; hauteur'} supposée : 2,5 m`}</span></p>
    {vue.avis === 'A_CONFIRMER' && <small>{AVIS.A_CONFIRMER.libelle} : le côté du panneau est celui du sens choisi ci-dessus.</small>}
  </section>
}
