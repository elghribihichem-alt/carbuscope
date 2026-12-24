import fs from 'node:fs'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
const current=JSON.parse(fs.readFileSync('local-recovery/postgresql-current.json','utf8'))
const config=JSON.parse(fs.readFileSync(path.join(current.runDir,'connection.json'),'utf8'))
if(!process.env.PGPASSWORD)throw Error('Administrator credential required in process environment.')
const bin='C:/Program Files/PostgreSQL/18/bin'
function tool(name,args,password=process.env.PGPASSWORD){const r=spawnSync(path.join(bin,name+'.exe'),args,{encoding:'utf8',windowsHide:true,env:{...process.env,PGPASSWORD:password,PGCLIENTENCODING:'UTF8'},maxBuffer:30*1024*1024});if(r.error||r.status!==0)throw Error(`${name} failed: ${String(r.stderr??'').replaceAll(password,'[redacted]')}`);return r.stdout}
const conn=user=>['-w','-h',config.host,'-p',String(config.port),'-U',user,'-d',current.database]
const sql=(query,user='postgres',password=process.env.PGPASSWORD)=>tool('psql',['-X',...conn(user),'-v','ON_ERROR_STOP=1','-At','-c',query],password).trim()
const existing=sql(`SELECT count(*) FROM information_schema.columns WHERE table_name='Station' AND column_name='roadLinks'`)
if(existing!=='0')throw Error('Migration already present; refusing automatic reapply.')
const fingerprint=()=>createHash('sha256').update(sql(`SELECT coalesce(jsonb_agg(to_jsonb(s)-'roadLinks'-'location' ORDER BY id),'[]')::text FROM "Station" s`)).digest('hex')
const before=fingerprint()
fs.mkdirSync('db/backups',{recursive:true})
const backup=path.resolve(`db/backups/black-baril-before-spatial-${Date.now()}.dump`)
tool('pg_dump',[...conn(config.app),'--format=custom','--no-owner','--no-acl','--file',backup],config.appPassword)
tool('pg_restore',['--list',backup])
const migration=fs.readFileSync('prisma/migrations/20261021_station_roads_postgis/migration.sql','utf8')
sql('BEGIN;'+migration+`; GRANT SELECT ON spatial_ref_sys TO "${config.app}"; COMMIT;`)
if(fingerprint()!==before)throw Error('Original station fingerprint differs; inspect backup before continuing.')
const report={ok:true,database:current.database,postgis:sql('SELECT PostGIS_Lib_Version()'),stations:Number(sql('SELECT count(*) FROM "Station"')),positioned:Number(sql('SELECT count(*) FROM "Station" WHERE location IS NOT NULL')),unchangedOriginalFields:true,backup}
fs.writeFileSync('local-recovery/station-spatial-migration.json',JSON.stringify(report,null,2))
console.log(JSON.stringify(report))
