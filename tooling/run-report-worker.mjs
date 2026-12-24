import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

for(const file of ['.env.local','.env'])if(existsSync(file))for(const [key,value] of Object.entries(parseEnv(readFileSync(file,'utf8'))))process.env[key]??=value
const secret=process.env.REPORT_WORKER_SECRET
if(!secret||secret.length<32)throw Error('Configurez REPORT_WORKER_SECRET avant de lancer le planificateur.')
const origin = new URL(process.env.REPORT_WORKER_URL ?? 'http://127.0.0.1:3001')
if(origin.protocol!=='https:'&&!(origin.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(origin.hostname)))throw Error('Utilisez une URL HTTPS ou locale pour le planificateur.')
const endpoint=new URL('/api/reports/runner',origin)
let stopping=false
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{stopping=true})
do {
  try {
    const response=await fetch(endpoint,{method:'POST',headers:{'X-Report-Worker-Key':secret},signal:AbortSignal.timeout(180_000),redirect:'error'})
    if(!response.ok)throw Error(`HTTP ${response.status}`)
    const {enqueued,completed}=await response.json()
    if(enqueued||completed||process.argv.includes('--once'))console.log(JSON.stringify({enqueued,completed}))
  }catch(error){console.error('Planification des rapports',error.message);if(process.argv.includes('--once'))process.exitCode=1}
  if(!process.argv.includes('--once')&&!stopping)await new Promise(resolve=>setTimeout(resolve,60_000))
}while(!stopping&&!process.argv.includes('--once'))
