import {urbanCoordinate,type UrbanSupport} from './urban-park'
export type UrbanCluster={id:string;lat:number;lng:number;members:UrbanSupport[]}
/** Screen-space components preserve source coordinates and distinct face identities. */
export function clusterUrbanSupports(supports:UrbanSupport[],zoom:number,radius=46):UrbanCluster[]{
 if(!Number.isFinite(zoom)||zoom<0||zoom>24||!Number.isFinite(radius)||radius<=0)throw new Error('Paramètres de regroupement invalides.')
 const points=supports.filter(p=>urbanCoordinate(p.lat,p.lng)).slice().sort((a,b)=>a.id.localeCompare(b.id))
 if(new Set(points.map(p=>p.id)).size!==points.length)throw new Error('Identifiants de supports répétés.')
 const scale=256*2**zoom,projected=points.map(p=>{const sine=Math.sin(p.lat!*Math.PI/180);return {x:(p.lng!+180)/360*scale,y:(.5-Math.log((1+sine)/(1-sine))/(4*Math.PI))*scale}}),parents=points.map((_,i)=>i),cells=new Map<string,number[]>()
 function root(index:number):number{while(parents[index]!==index){parents[index]=parents[parents[index]];index=parents[index]}return index}
 for(let i=0;i<points.length;i++){
  const p=projected[i],cx=Math.floor(p.x/radius),cy=Math.floor(p.y/radius)
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(const j of cells.get(`${cx+dx}:${cy+dy}`)??[]){const q=projected[j];if((p.x-q.x)**2+(p.y-q.y)**2<=radius**2){const a=root(i),b=root(j);parents[Math.max(a,b)]=Math.min(a,b)}}
  const key=`${cx}:${cy}`,bucket=cells.get(key)??[];bucket.push(i);cells.set(key,bucket)
 }
 const groups=new Map<number,UrbanSupport[]>()
 points.forEach((point,i)=>{const key=root(i),group=groups.get(key)??[];group.push(point);groups.set(key,group)})
 return [...groups.values()].map(members=>({id:'urban-cluster:'+members[0].id,lat:members.reduce((sum,p)=>sum+p.lat!,0)/members.length,lng:members.reduce((sum,p)=>sum+p.lng!,0)/members.length,members}))
}
