import {ArrowDown,ArrowRight,ChartNoAxesCombined,Compass,Layers3,MapPinned,Radio,Route,ShieldCheck,Signpost,ScanLine} from 'lucide-react'
import './welcome.css'

const features=[
 {number:'01',icon:MapPinned,title:'Lire son réseau',text:'Stations, services et concurrence : explorer le terrain sous plusieurs angles, du tableau à la carte.',tag:'Réseaux & concurrence'},
 {number:'02',icon:Radio,title:'Écouter le terrain',text:'Rapprocher les contrôles des agents, les observations et les avis clients, en distinguant chaque source.',tag:'Missions & veille'},
 {number:'03',icon:Route,title:'Éclairer les possibles',text:'Étudier les implantations, les hubs et les flux de mobilité avec des hypothèses explicites.',tag:'Territoires & potentiel'},
 {number:'04',icon:ScanLine,title:'Voir où l’on communique',text:'Explorer le parc d’affichage urbain et composer des simulations de campagne dans leur contexte géographique.',tag:'Média & simulation'},
]
/** Conceptual artwork only: no operational station coordinates or tenant data. */
function TerritoryArtwork(){
 return <div className="bw-atlas" aria-label="Illustration conceptuelle d’un territoire et de ses connexions" role="img">
  <div className="bw-atlas-top"><span><span className="bw-dot"/> UNE AUTRE LECTURE DU TERRAIN</span><Compass size={22} strokeWidth={1.3}/></div>
  <svg className="bw-atlas-drawing" viewBox="0 0 580 560" fill="none" aria-hidden="true">
   <defs>
    <pattern id="welcome-grid" width="26" height="26" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".8" fill="#8aaeb6" opacity=".35"/></pattern>
    <linearGradient id="welcome-land" x1="210" y1="90" x2="330" y2="500" gradientUnits="userSpaceOnUse"><stop stopColor="#def2ee"/><stop offset="1" stopColor="#edf3f4"/></linearGradient>
    <radialGradient id="welcome-halo"><stop stopColor="#5bd1c1" stopOpacity=".21"/><stop offset="1" stopColor="#5bd1c1" stopOpacity="0"/></radialGradient>
   </defs>
   <rect x="15" y="12" width="550" height="530" fill="url(#welcome-grid)"/>
   <circle cx="288" cy="266" r="220" fill="url(#welcome-halo)"/>
   <g stroke="#b8ced2" strokeWidth=".8" opacity=".55"><ellipse cx="286" cy="282" rx="230" ry="122" transform="rotate(-34 286 282)"/><ellipse cx="286" cy="282" rx="190" ry="85" transform="rotate(-34 286 282)"/><path d="M29 331 551 197M75 117 505 456" strokeDasharray="3 7"/></g>
   <path d="m239 72 32 12 17-13 23 16-6 26 23 5 21-18 15 19-19 32-4 34 29 25 27 12 6 30-28 20-15 29-27 17-7 39-27 24-5 37-32 23-37 14-17 31-40-18-25-32-26-13-4-29 19-34 9-42-8-30 23-34-12-26 27-30 3-36 25-28 1-26Z" fill="url(#welcome-land)" stroke="#9dbdc3" strokeWidth="1.3"/>
   <g stroke="#aec9cd" strokeWidth="1"><path d="m229 113 47 46 65 26M201 179l75-20 22 66 72-15M186 226l57 28 55-29 63 76M194 299l49-45 30 79 61 7M175 375l71-11 27-31M200 420l46-56 24 67"/></g>
   <g strokeLinecap="round" strokeLinejoin="round"><path d="m257 112 19 47-33 95 30 79-27 31 24 67" stroke="#087e8b" strokeWidth="3"/><path d="m213 199 63-40 22 66 35 43" stroke="#587a96" strokeWidth="2"/><path className="bw-flow" d="m213 199 30 55 90 14M243 254l-40 95 43 15" stroke="#ef8a65" strokeWidth="2" strokeDasharray="4 8"/></g>
   <g stroke="#fff" strokeWidth="3">{[[257,112],[276,159],[213,199],[298,225],[243,254],[333,268],[273,333],[203,349],[246,364],[270,431]].map(([x,y],i)=><circle key={x+'-'+y} cx={x} cy={y} r={i===4?10:5.5} fill={i===2||i===5?'#ed8865':'#087e8b'}/>)}</g>
   <circle className="bw-orbit" cx="243" cy="254" r="34" stroke="#087e8b" strokeOpacity=".3"/>
   <circle cx="243" cy="254" r="58" stroke="#087e8b" strokeOpacity=".12" strokeDasharray="3 6"/>
   <path d="M246 254h-6m3-3v6" stroke="white" strokeWidth="1.8" strokeLinecap="round"/>
   <g fill="#708f9b" fontSize="9" fontFamily="inherit" letterSpacing="1.5"><text x="56" y="76">N</text><path d="m59 86-3 10h6Z" fill="#123b53"/><text x="443" y="487">TUNISIE</text></g>
  </svg>
  <div className="bw-atlas-note bw-atlas-note-network"><span className="bw-note-icon"><Layers3 size={17}/></span><div><small>LE RÉSEAU</small><strong>Une vue d’ensemble.</strong></div></div>
  <div className="bw-atlas-note bw-atlas-note-terrain"><span className="bw-note-icon bw-note-coral"><Radio size={17}/></span><div><small>LES SIGNAUX</small><strong>Du terrain à la décision.</strong></div></div>
  <div className="bw-atlas-bottom"><span><i/> Réseau</span><span><i/> Contexte</span><span><i/> Potentiel</span><small>Vue conceptuelle</small></div>
 </div>
}

export function WelcomePage({loginHref='/connexion'}:{loginHref?:string}){
 return <div className="bb-welcome">
  <a className="bw-skip" href="#contenu">Aller au contenu</a>
  <header className="bw-header bw-container">
   <a className="bw-brand" href="/accueil" aria-label="BLACK BARIL — accueil"><img src="/images/black-baril-mark.svg" alt="" width="40" height="40"/><span><strong>BLACK BARIL</strong><small>INTELLIGENCE RÉSEAU & TERRAIN</small></span></a>
   <nav className="bw-nav" aria-label="Présentation de BLACK BARIL"><a href="#plateforme">La plateforme</a><a href="#approche">Notre approche</a></nav>
   <a className="bw-button bw-button-outline bw-header-login" href={loginHref}>Connexion<ArrowRight size={16} aria-hidden/></a>
  </header>
  <main id="contenu">
   <section className="bw-hero bw-container" aria-labelledby="welcome-title">
    <div className="bw-hero-copy"><p className="bw-eyebrow"><span/> INTELLIGENCE TERRITORIALE · TUNISIE</p><h1 id="welcome-title">Le terrain.<br/>Une longueur<br/><em>d’avance.</em></h1><p className="bw-lead">Comprendre votre réseau.<br/>Voir ce qui l’entoure. Décider avec perspective.</p><p className="bw-intro">BLACK BARIL relie les stations, le terrain et leur contexte dans un espace d’intelligence dédié à votre enseigne.</p><div className="bw-hero-actions"><a href={loginHref} className="bw-button bw-button-primary">Accéder à mon espace<ArrowRight size={17} aria-hidden/></a><a href="#plateforme" className="bw-text-link">Découvrir la plateforme<ArrowDown size={15} aria-hidden/></a></div><p className="bw-access-caption"><ShieldCheck size={14} aria-hidden/>Un espace par enseigne. Des accès selon votre profil.</p><p className="bw-access-caption"><MapPinned size={14} aria-hidden/><span>Vous cherchez une station ? <a href="/application" style={{textDecoration:"underline",textUnderlineOffset:3}}>Ouvrir l’espace citoyen</a></span></p></div>
    <TerritoryArtwork/>
   </section>
   <div className="bw-divider bw-container"><span>LOCALISER</span><span className="bw-divider-rule"/><span>COMPRENDRE</span><span className="bw-divider-rule"/><span>DÉCIDER</span><Compass size={20} strokeWidth={1.4} aria-hidden/></div>
   <section id="plateforme" className="bw-platform bw-container" aria-labelledby="platform-title"><header className="bw-section-heading"><div><p className="bw-eyebrow">UNE VISION RELIÉE</p><h2 id="platform-title">Le réseau ne s’arrête pas<br/>aux portes de la station<span>.</span></h2></div><p>Chaque donnée prend sa valeur dans son contexte.<br/>Explorez les liens entre votre réseau et son territoire.</p></header><div className="bw-feature-grid">{features.map(f=><article className="bw-feature" key={f.number}><div className="bw-feature-top"><f.icon size={23} strokeWidth={1.4} aria-hidden/><span>{f.number}</span></div><p className="bw-feature-tag">{f.tag}</p><h3>{f.title}</h3><p>{f.text}</p></article>)}</div></section>
   <section id="approche" className="bw-approach bw-container" aria-labelledby="approach-title"><div className="bw-approach-copy"><p className="bw-eyebrow">NOTRE FIL CONDUCTEUR</p><h2 id="approach-title">Moins d’informations<br/>éparpillées.<br/><em>Plus de perspective.</em></h2><p>Une lecture structurée du terrain, au service de vos décisions.</p><a href={loginHref} className="bw-button bw-button-light">Entrer dans BLACK BARIL<ArrowRight size={16} aria-hidden/></a></div><div className="bw-principles"><article><MapPinned size={21} strokeWidth={1.5} aria-hidden/><div><h3>Partir du terrain</h3><p>Localiser, dater et qualifier les informations pour savoir sur quoi repose chaque lecture.</p></div></article><article><ChartNoAxesCombined size={21} strokeWidth={1.5} aria-hidden/><div><h3>Croiser avec méthode</h3><p>Rapprocher les données utiles et garder les hypothèses des simulations explicites.</p></div></article><article><Signpost size={21} strokeWidth={1.5} aria-hidden/><div><h3>Agir dans son périmètre</h3><p>Retrouver les outils de votre direction et partager une même compréhension du réseau.</p></div></article></div></section>
  </main>
  <footer className="bw-footer bw-container"><a href="/accueil" className="bw-footer-brand">BLACK BARIL<span>Intelligence réseau & terrain</span></a><p>Conçu pour lire le territoire tunisien.</p><span>© {new Date().getFullYear()} BLACK BARIL</span></footer>
 </div>
}
