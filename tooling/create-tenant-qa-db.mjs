import {PrismaClient} from '@prisma/client'
import path from 'node:path'
import fs from 'node:fs'
const file=path.resolve('local-recovery/tenant-isolation-qa-'+Date.now()+'.db').replaceAll('\\','/')
const db=new PrismaClient({datasourceUrl:'file:'+path.resolve('db/custom.db').replaceAll('\\','/')})
try{await db.$executeRawUnsafe("VACUUM INTO '"+file.replaceAll("'","''")+"'");fs.writeFileSync('local-recovery/tenant-qa-path.txt',file);console.log('Copie isolée de recette créée.')}finally{await db.$disconnect()}
