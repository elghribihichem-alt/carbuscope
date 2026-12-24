// Lot 0 du Mission Builder : archive les missions d'ESSAI (recette, pilotes) avant la reconstruction.
// Rien n'est supprimé : la mission passe à l'état ARCHIVED (masquée des listes, compteurs et analyses),
// ses visites, rapports et son journal restent intacts. Chaque archivage ajoute un événement au journal
// (CAMPAIGN_ARCHIVED, avec l'état d'origine), ce qui permet de restaurer.
//
//   node tooling/archiver-recette-missions.cjs                 affiche ce qui serait archivé (rien n'est écrit)
//   node tooling/archiver-recette-missions.cjs --appliquer     archive les missions retenues
//   node tooling/archiver-recette-missions.cjs --restaurer     remet chaque mission archivée par ce script dans son état d'origine
//
// Critère : titre commençant par « Recette », « Pilote » ou « Copie — Recette/Pilote ». Les autres missions
// sont listées à part et ne sont jamais touchées.
const fs=require('node:fs'),{parseEnv}=require('node:util'),{PrismaClient}=require('@prisma/client');
const env={...process.env};for(const f of ['.env','.env.local'])if(fs.existsSync(f))Object.assign(env,parseEnv(fs.readFileSync(f,'utf8')));
const db=new PrismaClient({datasourceUrl:env.DIRECT_DATABASE_URL||env.DATABASE_URL});
const appliquer=process.argv.includes('--appliquer'),restaurer=process.argv.includes('--restaurer');
const ESSAI=/^(copie\s*[—-]\s*)?(recette|pilote)\b/i;
const ACTEUR='systeme:lot0-mission-builder',MOTIF='Données d’essai archivées avant la reconstruction du Mission Builder (lot 0, 16/12/2026).';

(async()=>{
  const brands=new Map((await db.brand.findMany({select:{id:true,name:true}})).map(b=>[b.id,b.name]));
  const missions=await db.missionCampaignV2.findMany({select:{id:true,tenantId:true,title:true,status:true,version:true,createdAt:true,_count:{select:{visits:true}}},orderBy:[{tenantId:'asc'},{createdAt:'asc'}]});
  const visites=await db.missionVisitV2.groupBy({by:['campaignId','status'],_count:{_all:true}});
  const parMission=new Map();for(const v of visites){const m=parMission.get(v.campaignId)??{};m[v.status]=v._count._all;parMission.set(v.campaignId,m)}
  const panneauxFerroviaires=await db.mediaPanel.count({where:{mediaType:'FERROVIAIRE'}});

  if(restaurer){
    const evts=await db.missionEventV2.findMany({where:{actorId:ACTEUR,action:'CAMPAIGN_ARCHIVED'},orderBy:{createdAt:'desc'}});
    const faits=new Set();let n=0;
    for(const e of evts){
      if(faits.has(e.campaignId))continue;faits.add(e.campaignId)
      const m=missions.find(x=>x.id===e.campaignId);if(!m||m.status!=='ARCHIVED'){console.log(`  ignorée : ${e.campaignId} (n'est plus archivée)`);continue}
      const origine=e.payload?.from;if(!origine){console.log(`  ignorée : ${m.title} (état d'origine inconnu)`);continue}
      console.log(`  ${m.title} : ARCHIVED → ${origine}`);n++
      if(appliquer)await db.$transaction([
        db.missionCampaignV2.updateMany({where:{id:m.id,tenantId:m.tenantId,version:m.version,status:'ARCHIVED'},data:{status:origine,version:{increment:1}}}),
        db.missionEventV2.create({data:{tenantId:m.tenantId,campaignId:m.id,actorId:ACTEUR,action:'CAMPAIGN_RESTORED',payload:{from:'ARCHIVED',to:origine,version:m.version+1,motif:'Restauration du lot 0'}}}),
      ])
    }
    console.log(`\n${n} mission(s) ${appliquer?'restaurée(s)':'à restaurer (ajoutez --appliquer)'}.`);return
  }

  const retenues=missions.filter(m=>ESSAI.test(m.title.trim())&&m.status!=='ARCHIVED');
  const dejaArchivees=missions.filter(m=>m.status==='ARCHIVED');
  const autres=missions.filter(m=>!ESSAI.test(m.title.trim()));
  const ligne=m=>`  ${(brands.get(m.tenantId)??m.tenantId).padEnd(14)} ${m.status.padEnd(9)} ${String(m._count.visits).padStart(3)} visite(s) ${JSON.stringify(parMission.get(m.id)??{})}  « ${m.title} »`;
  console.log(`Missions en base : ${missions.length}\n`);
  console.log(`À ARCHIVER (essais) : ${retenues.length}`);retenues.forEach(m=>console.log(ligne(m)));
  console.log(`\nDéjà archivées : ${dejaArchivees.length}`);dejaArchivees.forEach(m=>console.log(ligne(m)));
  console.log(`\nNON TOUCHÉES (titre hors critère d'essai) : ${autres.length}`);autres.forEach(m=>console.log(ligne(m)));
  console.log(`\nPanneaux d'affichage de type FERROVIAIRE en base : ${panneauxFerroviaires} ${panneauxFerroviaires?'(à traiter : le type n’est plus accepté)':'(rien à faire)'}`);
  if(!appliquer){console.log('\nAucune écriture. Relancez avec --appliquer pour archiver.');return}
  let n=0;
  for(const m of retenues){
    const r=await db.$transaction(async tx=>{
      const u=await tx.missionCampaignV2.updateMany({where:{id:m.id,tenantId:m.tenantId,version:m.version,status:m.status},data:{status:'ARCHIVED',version:{increment:1}}});
      if(u.count!==1)return 0
      await tx.missionEventV2.create({data:{tenantId:m.tenantId,campaignId:m.id,actorId:ACTEUR,action:'CAMPAIGN_ARCHIVED',payload:{from:m.status,to:'ARCHIVED',version:m.version+1,motif:MOTIF}}})
      return 1
    });
    n+=r;if(!r)console.log(`  conflit, non archivée : « ${m.title} » (modifiée entre-temps, relancez)`)
  }
  console.log(`\n${n} mission(s) archivée(s). Visites, rapports et journal conservés. Restauration : --restaurer --appliquer.`);
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.$disconnect());
