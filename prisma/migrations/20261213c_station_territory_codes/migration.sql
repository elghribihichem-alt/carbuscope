-- Codes territoriaux officiels sur chaque station (13 déc. 2026).
-- Ajout pur de colonnes nullables : aucune donnée existante n'est modifiée par la migration.
-- Le remplissage est fait par tooling/codes-territoriaux.cjs (point dans polygone, PostGIS).
ALTER TABLE "Station" ADD COLUMN IF NOT EXISTS "governorateCode" TEXT
-- @@
ALTER TABLE "Station" ADD COLUMN IF NOT EXISTS "delegationCode" TEXT
-- @@
ALTER TABLE "Station" ADD COLUMN IF NOT EXISTS "territoryCheck" TEXT
-- @@
CREATE INDEX IF NOT EXISTS "Station_delegationCode_idx" ON "Station"("delegationCode")
