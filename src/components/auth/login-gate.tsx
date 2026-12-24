'use client'

import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,Eye,EyeOff,KeyRound,Loader2,LockKeyhole,RefreshCw,ShieldCheck} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {Label} from '@/components/ui/label'
import {ThemeToggle} from '@/components/app/theme-toggle'
import {LangToggle} from '@/components/app/lang-toggle'
import {BrandLogo} from '@/components/shell/brand-logo'
import {toast} from 'sonner'
import {useAppStore,ROLE_LABELS,type Role,type Mode} from '@/store/app-store'
import type {DemoAccount,SessionUser} from '@/lib/types'
import { MOT_DE_PASSE_DEMO } from "@/lib/demo-password"

const roleLabel=(role:string)=>role==='SUPER_ADMIN'?'Super administration':ROLE_LABELS[role as Role]??role

/** Decorative network, independent of operational map data. */
function NetworkArtwork(){
 return <svg className="bb-entry-art" viewBox="0 0 420 390" fill="none" aria-hidden="true">
  <defs><pattern id="entry-grid" width="28" height="28" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="currentColor" opacity=".22"/></pattern><linearGradient id="entry-line" x1="80" y1="330" x2="310" y2="20" gradientUnits="userSpaceOnUse"><stop stopColor="#59e0ce" stopOpacity=".15"/><stop offset="1" stopColor="#59e0ce" stopOpacity=".9"/></linearGradient></defs>
  <rect width="420" height="390" fill="url(#entry-grid)"/>
  <path d="M83 317 114 240 99 185 164 144 209 78 284 49 328 102 304 166 265 188 272 244 212 287 193 348Z" fill="#59e0ce" fillOpacity=".025" stroke="#b6e9e1" strokeOpacity=".2"/>
  <path d="m83 317 81-173 120-95M114 240l190-74M99 185l166 3M164 144l108 100-79 104M209 78l56 110-53 99" stroke="url(#entry-line)" strokeWidth="1.5"/>
  <path d="m99 185 205-19M164 144l48 143" stroke="#f6bf4f" strokeOpacity=".45" strokeDasharray="3 6"/>
  {[[83,317],[114,240],[99,185],[209,78],[284,49],[328,102],[304,166],[265,188],[272,244],[212,287],[193,348]].map(([x,y])=><circle key={`${x}-${y}`} cx={x} cy={y} r="4" fill="#123b53" stroke="#9cdad2" strokeWidth="1.5"/>)}
  <circle cx="164" cy="144" r="27" fill="#59e0ce" fillOpacity=".06" stroke="#59e0ce" strokeOpacity=".2"/><circle cx="164" cy="144" r="13" fill="#59e0ce"/><path d="m160 144 3 3 6-7" stroke="#123b53" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
  <circle cx="272" cy="244" r="8" fill="#f47865" stroke="#123b53" strokeWidth="4"/>
 </svg>
}

export function LoginGate(){
 const {setSession,setAuthStatus,setRole,setBrandSlug,setMode,setTab,stopImpersonating}=useAppStore()
 const [comptes,setComptes]=useState<DemoAccount[]>([]),[accountsState,setAccountsState]=useState<'loading'|'ready'|'error'>('loading'),[retry,setRetry]=useState(0)
 const [method,setMethod]=useState<'accounts'|'credentials'>('accounts'),[brandFilter,setBrandFilter]=useState('all')
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[showPassword,setShowPassword]=useState(false),[code,setCode]=useState('')
 const [etape,setEtape]=useState<'identifiants'|'code'>('identifiants'),[busy,setBusy]=useState(false),[erreur,setErreur]=useState<string|null>(null)
 const codeRef=useRef<HTMLInputElement>(null),pending=useRef(false)
 useEffect(()=>{
  const ctrl=new AbortController()
  fetch('/api/auth/accounts',{signal:ctrl.signal,cache:'no-store'}).then(async r=>{if(!r.ok)throw Error();const data=await r.json();if(!Array.isArray(data.comptes))throw Error();return data.comptes as DemoAccount[]}).then(rows=>{setComptes(rows);setAccountsState('ready');if(!rows.length)setMethod('credentials')}).catch(e=>{if(e.name!=='AbortError')setAccountsState('error')})
  return()=>ctrl.abort()
 },[retry])
 useEffect(()=>{if(etape==='code')codeRef.current?.focus()},[etape])
 function adopte(user:SessionUser){
  setSession(user);setAuthStatus('auth');setRole(user.role==='SUPER_ADMIN'?'ADMIN':user.role as Role)
  if(user.brandSlug)setBrandSlug(user.brandSlug)
  stopImpersonating();setTab('dashboard')
  const accueil:Mode=user.role==='SUPER_ADMIN'&&user.spaces.includes('superadmin')?'superadmin':'portail';setMode(accueil)
  toast.success(`Bienvenue, ${user.name.split(' ')[0]} !`,{description:`${roleLabel(user.role)}${user.brandName?` · ${user.brandName}`:''}`})
 }
 async function connecter(creds:{email:string;password:string;code?:string}){
  if(pending.current)return
  pending.current=true;setBusy(true);setErreur(null)
  try{
   const r=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(creds)})
   const body=await r.json().catch(()=>({})) as {user?:SessionUser;twoFactor?:boolean;error?:string}
   if(r.status===200&&body.twoFactor){setEtape('code');setCode('');return}
   if(r.status===200&&body.user){adopte(body.user);return}
   setErreur(body.error??'Connexion impossible — réessayez.')
  }catch{setErreur('Connexion impossible — vérifiez votre réseau.')}
  finally{pending.current=false;setBusy(false)}
 }
 function soumettre(e:React.FormEvent){
  e.preventDefault();if(busy)return
  if(etape==='code'&&!/^\d{6}$/.test(code.trim())){setErreur('Saisissez les 6 chiffres de votre application d’authentification.');return}
  if(!email.trim()||!password){setErreur('Renseignez votre adresse e-mail et votre mot de passe.');return}
  void connecter({email:email.trim().toLowerCase(),password,...(etape==='code'?{code:code.trim()}:{})})
 }
 function express(c:DemoAccount){if(pending.current)return;setEmail(c.email);setPassword(MOT_DE_PASSE_DEMO);setErreur(null);void connecter({email:c.email,password:MOT_DE_PASSE_DEMO})}
 function changeMethod(next:typeof method){if(busy)return;setMethod(next);setErreur(null)}
 const brands=Array.from(new Map(comptes.filter(c=>c.brandSlug).map(c=>[c.brandSlug!,c.brandName??c.brandSlug!])).entries())
 const filtered=comptes.filter(c=>brandFilter==='all'||(brandFilter==='platform'?c.role==='SUPER_ADMIN':c.brandSlug===brandFilter))
 const hasAccounts=accountsState!=='ready'||comptes.length>0

 return <div className="bb-entry">
  <header className="bb-entry-header"><a href="/accueil" className="bb-entry-brand" aria-label="BLACK BARIL — accueil"><img src="/images/black-baril-mark.svg" width="38" height="38" alt=""/><span><strong>BLACK BARIL</strong><small>Intelligence réseau & terrain</small></span></a><div className="bb-entry-tools"><a href="/accueil" className="bb-entry-home-link"><ArrowLeft aria-hidden/>Accueil</a><span>Votre espace de travail</span><LangToggle/><ThemeToggle/></div></header>
  <main className="bb-entry-main" id="contenu">
   <section className="bb-entry-story" aria-labelledby="entry-title"><div className="bb-entry-story-copy"><p className="bb-entry-kicker"><span/> INTELLIGENCE TERRITORIALE · TUNISIE</p><h2 id="entry-title">Le terrain.<br/>Une vision <em>claire.</em></h2><p>Reliez les informations du réseau<br className="bb-entry-desktop-break"/> aux décisions qui comptent.</p></div><NetworkArtwork/><div className="bb-entry-story-bottom"><span>Explorer. Comparer. Décider.</span><span className="bb-entry-story-rule"/></div></section>
   <section className="bb-entry-access" aria-labelledby="connexion-titre" aria-busy={busy}>
    <div className="bb-entry-access-heading"><p className="bb-entry-kicker">BIENVENUE SUR BLACK BARIL</p><h1 id="connexion-titre">{etape==='code'?'Vérifiez votre identité.':'Entrez dans votre espace.'}</h1><p>{etape==='code'?`Un code de vérification est requis pour ${email}.`:method==='accounts'?'Choisissez un profil pour retrouver ses outils et son périmètre.':'Connectez-vous avec vos identifiants professionnels.'}</p></div>
    {etape==='identifiants'&&hasAccounts&&<div className="bb-entry-switch" role="group" aria-label="Méthode de connexion"><button type="button" aria-pressed={method==='accounts'} disabled={busy} onClick={()=>changeMethod('accounts')}>Comptes prédéfinis</button><button type="button" aria-pressed={method==='credentials'} disabled={busy} onClick={()=>changeMethod('credentials')}>Avec mes identifiants</button></div>}
    {etape==='identifiants'&&method==='accounts'?<div className="bb-entry-accounts">
     {accountsState==='loading'?<p className="bb-entry-state" role="status"><Loader2 className="animate-spin" aria-hidden/>Chargement des comptes…</p>:accountsState==='error'?<div className="bb-entry-state" role="alert"><p>Les comptes prédéfinis ne sont pas disponibles pour le moment.</p><Button variant="outline" onClick={()=>{setAccountsState('loading');setRetry(v=>v+1)}}><RefreshCw aria-hidden/>Réessayer</Button></div>:<>
      <div className="bb-entry-account-toolbar"><span>{filtered.length} profil{filtered.length>1?'s':''} disponible{filtered.length>1?'s':''}</span><label><span className="sr-only">Filtrer les comptes par enseigne</span><select value={brandFilter} disabled={busy} onChange={e=>setBrandFilter(e.target.value)}><option value="all">Toutes les enseignes</option>{brands.map(([slug,name])=><option key={slug} value={slug}>{name}</option>)}<option value="platform">Administration BLACK BARIL</option></select></label></div>
      <div className="bb-entry-account-grid">{filtered.map(c=><button key={c.email} type="button" className="bb-entry-account" data-platform={c.role==='SUPER_ADMIN'} data-pending={busy&&email===c.email} disabled={busy} onClick={()=>express(c)} aria-label={`Ouvrir l’espace de ${c.name} — ${roleLabel(c.role)}${c.brandName?` · ${c.brandName}`:''}`}>
       {c.brandSlug?<BrandLogo slug={c.brandSlug} name={c.brandName??c.brandSlug} decorative/>:<span className="bb-entry-platform-icon"><ShieldCheck aria-hidden/></span>}
       <span className="bb-entry-account-copy"><strong>{c.name}</strong><span>{roleLabel(c.role)}{c.totpEnabled?' · 2FA':''}</span><small>{c.brandName??'Administration BLACK BARIL'}</small></span>{busy&&email===c.email?<Loader2 className="bb-entry-account-arrow animate-spin" aria-hidden/>:<ArrowRight className="bb-entry-account-arrow" aria-hidden/>}
      </button>)}</div>
      <p className="bb-entry-demo-note"><LockKeyhole aria-hidden/>Accès de démonstration · mot de passe : <code>{MOT_DE_PASSE_DEMO}</code></p>
     </>}
    </div>:<form onSubmit={soumettre} className="bb-entry-form" aria-label={etape==='code'?'Vérification en deux étapes':'Formulaire de connexion'}>
     {etape==='identifiants'?<><div><Label htmlFor="login-email">Adresse e-mail</Label><Input id="login-email" type="email" autoComplete="username" inputMode="email" placeholder="prenom.nom@enseigne.tn" value={email} onChange={e=>{setEmail(e.target.value);setErreur(null)}} required disabled={busy}/></div><div><Label htmlFor="login-password">Mot de passe</Label><div className="bb-entry-password"><Input id="login-password" type={showPassword?'text':'password'} autoComplete="current-password" placeholder="Votre mot de passe" value={password} onChange={e=>{setPassword(e.target.value);setErreur(null)}} required disabled={busy}/><button type="button" disabled={busy} onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?'Masquer le mot de passe':'Afficher le mot de passe'} aria-pressed={showPassword}>{showPassword?<EyeOff aria-hidden/>:<Eye aria-hidden/>}</button></div></div></>:<><p className="bb-entry-code-hint"><KeyRound aria-hidden/>Saisissez le code de votre application d’authentification.</p><Label htmlFor="login-code">Code de vérification à 6 chiffres</Label><Input id="login-code" ref={codeRef} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} disabled={busy} required/><button type="button" className="bb-entry-back" disabled={busy} onClick={()=>{setEtape('identifiants');setErreur(null);setCode('')}}><ArrowLeft aria-hidden/>Revenir aux identifiants</button></>}
     <Button className="bb-entry-submit" type="submit" disabled={busy}>{busy?<><Loader2 className="animate-spin" aria-hidden/>Connexion en cours…</>:<>{etape==='code'?'Valider et se connecter':'Se connecter'}<ArrowRight aria-hidden/></>}</Button>
    </form>}
    {erreur&&<p className="bb-entry-error" role="alert">{erreur}</p>}
    <p className="bb-entry-access-note"><ShieldCheck aria-hidden/>Vos accès suivent les droits de votre profil.</p>
   </section>
  </main>
  <footer className="bb-entry-footer"><span>BLACK BARIL © {new Date().getFullYear()}</span><span>Le réseau et le terrain, dans un même espace.</span></footer>
 </div>
}
