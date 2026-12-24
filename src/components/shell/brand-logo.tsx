'use client'
import {useState} from 'react'
import {Fuel} from 'lucide-react'
import {couleurEnseigne} from '@/lib/enseigne-couleurs'
const logos:Record<string,string>={agil:'agil.jpg',shell:'shell.svg',ola:'ola.png',staroil:'staroil.svg',totalenergies:'totalenergies.svg'}
export function brandLogoSource(slug:string|null|undefined){return slug&&logos[slug]?'/images/brands/'+logos[slug]:null}
export function brandMapIconSource(slug:string|null|undefined){return slug==='staroil'?'/images/brands/staroil-mark.svg':brandLogoSource(slug)}
// Source unique des couleurs d'enseigne : enseigne-couleurs.ts (Shell et TotalEnergies étaient deux rouges presque identiques).
export function brandMapColor(slug:string|null|undefined){return couleurEnseigne(slug)}
export function BrandLogo({slug,name,className='',decorative=false}:{slug:string|null|undefined;name:string;className?:string;decorative?:boolean}){
 const [failed,setFailed]=useState<string|null>(null)
 const file=slug?logos[slug]:null
 return <span className={`bb-brand-logo ${className}`}>
  {file&&failed!==file?<img src={'/images/brands/'+file} alt={decorative?'':`Logo ${name}`} onError={()=>setFailed(file)} draggable={false}/>:<Fuel aria-label={decorative?undefined:name} aria-hidden={decorative}/>}
 </span>
}
