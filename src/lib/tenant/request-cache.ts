import {cookies} from 'next/headers'

// Keys are request cookie-store objects, not tenant IDs: nothing survives into another request.
const requests=new WeakMap<object,Map<string,Promise<unknown>>>()
export async function requestCatalog<T>(key:string,load:()=>Promise<T>):Promise<T>{
  let request:object
  try{request=await cookies()}catch{return load()} // explicit offline maintenance / isolated tests
  let cache=requests.get(request)
  if(!cache){cache=new Map();requests.set(request,cache)}
  if(!cache.has(key))cache.set(key,load())
  return cache.get(key) as Promise<T>
}
export async function invalidateRequestCatalog(){
  try{requests.delete(await cookies())}catch{/* no request outside Next.js */}
}
