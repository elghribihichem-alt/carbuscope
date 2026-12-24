-- Référentiel territorial, lot R3 : le code officiel du lieu sur chaque table qui ne stockait qu'un nom.
-- Ajout de colonnes nullables et de clés étrangères vers TerritoireNom : un code inconnu ne peut plus entrer.
-- Les colonnes de noms existantes ne sont pas modifiées (retrait au lot R5). Le remplissage est fait par
-- tooling/apply-referentiel-r3.cjs. Station a déjà ses colonnes (20261213c) : seules les clés étrangères s'ajoutent.
ALTER TABLE "Station" ADD CONSTRAINT "Station_governorateCode_fkey" FOREIGN KEY ("governorateCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "Station" ADD CONSTRAINT "Station_delegationCode_fkey" FOREIGN KEY ("delegationCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "MediaPanel" ADD COLUMN IF NOT EXISTS "governorateCode" TEXT
-- @@
ALTER TABLE "MediaPanel" ADD COLUMN IF NOT EXISTS "delegationCode" TEXT
-- @@
ALTER TABLE "MediaPanel" ADD CONSTRAINT "MediaPanel_governorateCode_fkey" FOREIGN KEY ("governorateCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "MediaPanel" ADD CONSTRAINT "MediaPanel_delegationCode_fkey" FOREIGN KEY ("delegationCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "MobilityHub" ADD COLUMN IF NOT EXISTS "governorateCode" TEXT
-- @@
ALTER TABLE "MobilityHub" ADD CONSTRAINT "MobilityHub_governorateCode_fkey" FOREIGN KEY ("governorateCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "DemographicDelegation" ADD COLUMN IF NOT EXISTS "governorateCode" TEXT
-- @@
ALTER TABLE "DemographicDelegation" ADD COLUMN IF NOT EXISTS "delegationCode" TEXT
-- @@
ALTER TABLE "DemographicDelegation" ADD CONSTRAINT "DemographicDelegation_governorateCode_fkey" FOREIGN KEY ("governorateCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "DemographicDelegation" ADD CONSTRAINT "DemographicDelegation_delegationCode_fkey" FOREIGN KEY ("delegationCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "DemographicCite" ADD COLUMN IF NOT EXISTS "governorateCode" TEXT
-- @@
ALTER TABLE "DemographicCite" ADD COLUMN IF NOT EXISTS "delegationCode" TEXT
-- @@
ALTER TABLE "DemographicCite" ADD CONSTRAINT "DemographicCite_governorateCode_fkey" FOREIGN KEY ("governorateCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "DemographicCite" ADD CONSTRAINT "DemographicCite_delegationCode_fkey" FOREIGN KEY ("delegationCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "GovernoratStat" ADD COLUMN IF NOT EXISTS "governorateCode" TEXT
-- @@
ALTER TABLE "GovernoratStat" ADD CONSTRAINT "GovernoratStat_governorateCode_fkey" FOREIGN KEY ("governorateCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "FranchiseCandidate" ADD COLUMN IF NOT EXISTS "governorateCode" TEXT
-- @@
ALTER TABLE "FranchiseCandidate" ADD COLUMN IF NOT EXISTS "delegationCode" TEXT
-- @@
ALTER TABLE "FranchiseCandidate" ADD CONSTRAINT "FranchiseCandidate_governorateCode_fkey" FOREIGN KEY ("governorateCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "FranchiseCandidate" ADD CONSTRAINT "FranchiseCandidate_delegationCode_fkey" FOREIGN KEY ("delegationCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "TerrainControleur" ADD COLUMN IF NOT EXISTS "governorateCode" TEXT
-- @@
ALTER TABLE "TerrainControleur" ADD COLUMN IF NOT EXISTS "delegationCode" TEXT
-- @@
ALTER TABLE "TerrainControleur" ADD CONSTRAINT "TerrainControleur_governorateCode_fkey" FOREIGN KEY ("governorateCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "TerrainControleur" ADD CONSTRAINT "TerrainControleur_delegationCode_fkey" FOREIGN KEY ("delegationCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "Alert" ADD COLUMN IF NOT EXISTS "governorateCode" TEXT
-- @@
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_governorateCode_fkey" FOREIGN KEY ("governorateCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "ZoneAlert" ADD COLUMN IF NOT EXISTS "governorateCode" TEXT
-- @@
ALTER TABLE "ZoneAlert" ADD CONSTRAINT "ZoneAlert_governorateCode_fkey" FOREIGN KEY ("governorateCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "LandIndicator" ADD COLUMN IF NOT EXISTS "governorateCode" TEXT
-- @@
ALTER TABLE "LandIndicator" ADD CONSTRAINT "LandIndicator_governorateCode_fkey" FOREIGN KEY ("governorateCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "Movement" ADD COLUMN IF NOT EXISTS "governorateCode" TEXT
-- @@
ALTER TABLE "Movement" ADD CONSTRAINT "Movement_governorateCode_fkey" FOREIGN KEY ("governorateCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "PurchasingPower" ADD COLUMN IF NOT EXISTS "governorateCode" TEXT
-- @@
ALTER TABLE "PurchasingPower" ADD CONSTRAINT "PurchasingPower_governorateCode_fkey" FOREIGN KEY ("governorateCode") REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE
-- @@
ALTER TABLE "TerrainControleur" ADD COLUMN IF NOT EXISTS "zonesCodes" JSONB NOT NULL DEFAULT '[]'
-- @@
ALTER TABLE "TerrainBureau" ADD COLUMN IF NOT EXISTS "zonesCodes" JSONB NOT NULL DEFAULT '[]'
-- @@
CREATE INDEX IF NOT EXISTS "DemographicDelegation_governorateCode_idx" ON "DemographicDelegation"("governorateCode")
-- @@
CREATE INDEX IF NOT EXISTS "DemographicCite_governorateCode_idx" ON "DemographicCite"("governorateCode")
-- @@
CREATE INDEX IF NOT EXISTS "MediaPanel_governorateCode_idx" ON "MediaPanel"("governorateCode")
-- @@
CREATE INDEX IF NOT EXISTS "TerrainControleur_governorateCode_idx" ON "TerrainControleur"("governorateCode")
