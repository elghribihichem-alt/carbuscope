// Marquage des données de DÉMONSTRATION (générées par prisma/seed*.ts). Rien n'est supprimé.
//
//   node tooling/marquer-demonstration.cjs              applique la migration (colonne), AFFICHE ce qui serait marqué
//   node tooling/marquer-demonstration.cjs --appliquer  marque les lignes
//   … --appliquer --inclure-edites                       marque AUSSI les lignes éditées (édition partielle d'une ligne du seed)
//
// Critère : une ligne jamais éditée ni importée par la Super Administration (updatedBy vide) vient du seed.
//   - InfraProject, Movement : toutes les lignes (aucune n'a de source) ;
//   - GovernoratStat, PurchasingPower, LandIndicator : lignes sans updatedBy ;
//   - DemographicDelegation : lignes sans updatedBy qui portent un parc automobile (généré par seed-cites) ;
//   - DemographicCite : lignes sans updatedBy ; la source « INS 2024 » écrite par le seed est CORRIGÉE en
//     « Démonstration (seed-cites) », car ces cités et leurs chiffres ne viennent pas de l'INS.
// Une ligne importée plus tard depuis une vraie source repasse à demonstration = false.
const fs=require('node:fs'),{parseEnv}=require('node:util'),{createHash,randomUUID}=require('node:crypto'),{PrismaClient}=require('@prisma/client');
const env={...process.env};for(const f of ['.env','.env.local'])if(fs.existsSync(f))Object.assign(env,parseEnv(fs.readFileSync(f,'utf8')));
const db=new PrismaClient({datasourceUrl:env.DIRECT_DATABASE_URL||env.DATABASE_URL});
const appliquer=process.argv.includes('--appliquer'),inclureEdites=process.argv.includes('--inclure-edites');
const name='20261214b_demonstration',sql=fs.readFileSync('prisma/migrations/'+name+'/migration.sql','utf8'),checksum=createHash('sha256').update(sql).digest('hex');
const REGLES=[
  ['InfraProject','TRUE'],
  ['Movement','TRUE'],
  ['GovernoratStat','"updatedBy" IS NULL'],
  ['PurchasingPower','"updatedBy" IS NULL'],
  ['LandIndicator','"updatedBy" IS NULL'],
  ['DemographicDelegation','"updatedBy" IS NULL AND coalesce("vehiclesLight","vehiclesUtility","vehiclesHeavy","vehiclesBuses","vehiclesMotorcycles") IS NOT NULL'],
  ['DemographicCite','"updatedBy" IS NULL'],
];
(async()=>{
  const deja=await db.$queryRaw`SELECT 1 FROM "_prisma_migrations" WHERE migration_name=${name} AND finished_at IS NOT NULL`;
  if(!deja.length){
    await db.$transaction(async tx=>{
      for(const s of sql.split('-- @@').map(v=>v.replace(/^--.*$/gm,'').trim()).filter(Boolean))await tx.$executeRawUnsafe(s);
      await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${name},CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1)`;
    });
    console.log('Migration appliquée : colonne « demonstration » sur 7 tables.');
  }
  const bilan={};
  for(const [t,w] of REGLES){const [r]=await db.$queryRawUnsafe(`SELECT count(*)::int AS total, count(*) FILTER (WHERE ${w})::int AS a_marquer FROM "${t}"`);bilan[t]=r}
  const [src]=await db.$queryRawUnsafe(`SELECT count(*)::int AS n FROM "DemographicCite" WHERE "updatedBy" IS NULL AND source='INS 2024'`);
  console.log(JSON.stringify({tables:bilan,cites_source_INS_a_corriger:src.n},null,1));
  // Lignes ÉDITÉES (updatedBy rempli) : elles ne sont pas marquées. À relire : une édition partielle (un seul champ)
  // laisse les autres valeurs du seed en place.
  for(const t of ['GovernoratStat','PurchasingPower','LandIndicator','DemographicDelegation','DemographicCite']){
    const ed=await db.$queryRawUnsafe(`SELECT * FROM "${t}" WHERE "updatedBy" IS NOT NULL ORDER BY "updatedAt" DESC NULLS LAST LIMIT 10`);
    if(ed.length)console.log(`\nLignes éditées non marquées — ${t} :`),ed.forEach(r=>console.log('  ',JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k])=>!['id','demonstration'].includes(k))))))
  }
  if(!appliquer){console.log('Rien n’est marqué. Relancez avec --appliquer.');return}
  await db.$transaction(async tx=>{
    for(const [t,w] of REGLES)await tx.$executeRawUnsafe(`UPDATE "${t}" SET demonstration=true WHERE ${inclureEdites&&t!=='DemographicDelegation'?'TRUE':w}`);
    await tx.$executeRawUnsafe(`UPDATE "DemographicCite" SET source='Démonstration (seed-cites)' WHERE "updatedBy" IS NULL AND source='INS 2024'`);
  });
  console.log('Marquage enregistré. Aucune ligne supprimée.');
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.$disconnect());
