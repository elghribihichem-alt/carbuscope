-- Mission Builder, lot 1 : intervenants terrain (vivier, bureaux d'étude, accès séparé, liens d'inscription, affectations).
-- Repris du Mission Builder STRATEXA. Toutes les tables portent tenantId ; les liens entre tables sont composites (tenantId, id)
-- pour qu'aucune ligne ne puisse pointer vers une autre enseigne. Aucun jeton, code de session ou lien n'est gardé en clair.
CREATE TABLE "TerrainBureau" ("id" TEXT NOT NULL PRIMARY KEY, "tenantId" TEXT NOT NULL REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE, "nom" TEXT NOT NULL, "contactNom" TEXT NOT NULL, "contactEmail" TEXT, "contactTel" TEXT, "zones" JSONB NOT NULL DEFAULT '[]', "actif" BOOLEAN NOT NULL DEFAULT true, "notes" TEXT, "primeJourMillimes" INTEGER NOT NULL DEFAULT 0 CHECK ("primeJourMillimes">=0), "prixQuestionnaireMillimes" INTEGER NOT NULL DEFAULT 0 CHECK ("prixQuestionnaireMillimes">=0), "version" INTEGER NOT NULL DEFAULT 1, "createdBy" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL);
-- @@
CREATE UNIQUE INDEX "TerrainBureau_tenantId_id_key" ON "TerrainBureau"("tenantId","id");
-- @@
CREATE TABLE "TerrainLienInscription" ("id" TEXT NOT NULL PRIMARY KEY, "tenantId" TEXT NOT NULL REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE, "libelle" TEXT NOT NULL, "canal" TEXT NOT NULL CHECK ("canal" IN ('SPONTANEE','BUREAU_EMPLOI','RECOMMANDATION')), "jetonHash" TEXT NOT NULL, "actif" BOOLEAN NOT NULL DEFAULT true, "expireAt" TIMESTAMP(3), "createdBy" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
-- @@
CREATE UNIQUE INDEX "TerrainLienInscription_jetonHash_key" ON "TerrainLienInscription"("jetonHash");
-- @@
CREATE UNIQUE INDEX "TerrainLienInscription_tenantId_id_key" ON "TerrainLienInscription"("tenantId","id");
-- @@
CREATE TABLE "TerrainControleur" ("id" TEXT NOT NULL PRIMARY KEY, "tenantId" TEXT NOT NULL REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE, "bureauId" TEXT, "lienInscriptionId" TEXT, "nom" TEXT NOT NULL, "telephone" TEXT NOT NULL, "telephoneCle" TEXT NOT NULL, "gouvernorat" TEXT NOT NULL, "delegation" TEXT, "zones" JSONB NOT NULL DEFAULT '[]', "source" TEXT NOT NULL CHECK ("source" IN ('SALARIE','INDEPENDANT','BUREAU')), "origine" TEXT NOT NULL CHECK ("origine" IN ('SAISIE','IMPORT','INSCRIPTION','BUREAU')), "statut" TEXT NOT NULL DEFAULT 'ESSAI' CHECK ("statut" IN ('ESSAI','ACTIF','ECARTE')), "motifEcart" TEXT, "aAppeler" BOOLEAN NOT NULL DEFAULT false, "disponible" BOOLEAN NOT NULL DEFAULT true, "indisponibleJusquA" DATE, "notes" TEXT, "consentementAt" TIMESTAMP(3), "consentementVersion" TEXT, "version" INTEGER NOT NULL DEFAULT 1, "createdBy" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "TerrainControleur_bureau_fkey" FOREIGN KEY ("tenantId","bureauId") REFERENCES "TerrainBureau"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "TerrainControleur_lien_fkey" FOREIGN KEY ("tenantId","lienInscriptionId") REFERENCES "TerrainLienInscription"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "TerrainControleur_bureau_coherent" CHECK (("source"='BUREAU') = ("bureauId" IS NOT NULL)),
 CONSTRAINT "TerrainControleur_ecart_motif" CHECK ("statut"<>'ECARTE' OR "motifEcart" IS NOT NULL));
-- @@
CREATE UNIQUE INDEX "TerrainControleur_tenantId_id_key" ON "TerrainControleur"("tenantId","id");
-- @@
CREATE UNIQUE INDEX "TerrainControleur_tenantId_telephoneCle_key" ON "TerrainControleur"("tenantId","telephoneCle");
-- @@
CREATE INDEX "TerrainControleur_tenantId_gouvernorat_disponible_idx" ON "TerrainControleur"("tenantId","gouvernorat","disponible");
-- @@
CREATE TABLE "TerrainAcces" ("id" TEXT NOT NULL PRIMARY KEY, "tenantId" TEXT NOT NULL REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE, "controleurId" TEXT NOT NULL, "lienHash" TEXT NOT NULL, "codeHash" TEXT, "codeAffiche" TEXT, "codeExpireAt" TIMESTAMP(3), "codeDemandeAt" TIMESTAMP(3), "tentatives" INTEGER NOT NULL DEFAULT 0, "sessionHash" TEXT, "sessionExpireAt" TIMESTAMP(3), "revoqueAt" TIMESTAMP(3), "createdBy" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "TerrainAcces_controleur_fkey" FOREIGN KEY ("tenantId","controleurId") REFERENCES "TerrainControleur"("tenantId","id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "TerrainAcces_code_format" CHECK ("codeAffiche" IS NULL OR "codeAffiche" ~ '^[0-9]{6}$'));
-- @@
CREATE UNIQUE INDEX "TerrainAcces_lienHash_key" ON "TerrainAcces"("lienHash");
-- @@
CREATE UNIQUE INDEX "TerrainAcces_sessionHash_key" ON "TerrainAcces"("sessionHash");
-- @@
CREATE INDEX "TerrainAcces_tenantId_controleurId_idx" ON "TerrainAcces"("tenantId","controleurId");
-- @@
CREATE TABLE "TerrainAffectation" ("id" TEXT NOT NULL PRIMARY KEY, "tenantId" TEXT NOT NULL REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE, "campaignId" TEXT NOT NULL, "controleurId" TEXT NOT NULL, "statut" TEXT NOT NULL DEFAULT 'PROPOSE' CHECK ("statut" IN ('PROPOSE','CONFIRME','REFUSE')), "debut" DATE, "fin" DATE, "primeJourMillimes" INTEGER NOT NULL DEFAULT 0 CHECK ("primeJourMillimes">=0), "prixQuestionnaireMillimes" INTEGER NOT NULL DEFAULT 0 CHECK ("prixQuestionnaireMillimes">=0), "confirmeAt" TIMESTAMP(3), "ordreMissionCode" TEXT, "version" INTEGER NOT NULL DEFAULT 1, "createdBy" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "TerrainAffectation_campagne_fkey" FOREIGN KEY ("tenantId","campaignId") REFERENCES "MissionCampaignV2"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "TerrainAffectation_controleur_fkey" FOREIGN KEY ("tenantId","controleurId") REFERENCES "TerrainControleur"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE);
-- @@
CREATE UNIQUE INDEX "TerrainAffectation_campaignId_controleurId_key" ON "TerrainAffectation"("campaignId","controleurId");
-- @@
CREATE UNIQUE INDEX "TerrainAffectation_ordreMissionCode_key" ON "TerrainAffectation"("ordreMissionCode");
-- @@
CREATE INDEX "TerrainAffectation_tenantId_controleurId_idx" ON "TerrainAffectation"("tenantId","controleurId");
-- @@
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'black_baril_app') THEN
  GRANT SELECT, INSERT, UPDATE, DELETE ON "TerrainBureau", "TerrainLienInscription", "TerrainControleur", "TerrainAcces", "TerrainAffectation" TO black_baril_app;
 END IF;
END $$;
