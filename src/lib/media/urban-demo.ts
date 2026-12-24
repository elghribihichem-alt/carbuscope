import type {UrbanSupport} from './urban-park'
import {codeGouvernorat} from '../territoire/gouvernorats'
/** Client-only illustrative catalogue. Never seeded or submitted as real media IDs. */
const locations=[
 ['Tunis','Tunis','Centre urbain',36.811,10.18,'GRAND_FORMAT','4 × 3',4,3],
 ['Ariana','Ariana','Axe urbain',36.862,10.179,'GRAND_FORMAT','5 × 3',5,3],
 ['Ben Arous','Ben Arous','Quartier commercial',36.751,10.224,'MUR','6 × 4',6,4],
 ['Tunis','Tunis','Accès urbain',36.839,10.206,'UNIPOLE','8 × 3',8,3],
 ['Sousse','Sousse','Centre-ville',35.831,10.633,'TOITURE','6 × 3',6,3],
 ['Sfax','Sfax','Boulevard urbain',34.743,10.755,'TOITURE','6 × 4',6,4],
 ['Nabeul','Nabeul','Avenue commerciale',36.455,10.735,'GRAND_FORMAT','4 × 3',4,3],
 ['Bizerte','Bizerte','Entrée de ville',37.269,9.872,'UNIPOLE','5 × 3',5,3],
 ['Kairouan','Kairouan','Axe commerçant',35.676,10.097,'MUR','5 × 3',5,3],
 ['Monastir','Monastir','Boulevard',35.764,10.825,'ABRIBUS','1,2 × 1,8',1.2,1.8],
] as const
export const URBAN_DEMO:UrbanSupport[]=locations.map(([governorat,city,place,lat,lng,type,format,widthM,heightM],i)=>{
 const id=`demo-urban-${i+1}`,code=`DEMO-${String(i+1).padStart(3,'0')}`
 return {id,code,name:`${place} · exemple ${i+1}`,type,format,widthM,heightM,governorat,governorateCode:codeGouvernorat(governorat),delegation:'',city,owner:`Régie fictive ${i%2?'B':'A'}`,lat,lng,position:'DEMO',source:{kind:'DEMO',label:'Exemple fictif BLACK BARIL — emplacement illustratif',date:null},faces:Array.from({length:i%3===0?2:1},(_,j)=>({id:`${id}-${j}`,code:`${code}-${j?'B':'A'}`,access:'FULL',orientation:j?'SO':'NE',direction:j?'DROITE_GAUCHE':'GAUCHE_DROITE'}))}
})
