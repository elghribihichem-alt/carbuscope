-- Marquage des données de démonstration (seed) : colonne, puis marquage des lignes jamais remplacées par une source.
ALTER TABLE "GovernoratStat" ADD COLUMN IF NOT EXISTS "demonstration" BOOLEAN NOT NULL DEFAULT false;
-- @@
ALTER TABLE "InfraProject" ADD COLUMN IF NOT EXISTS "demonstration" BOOLEAN NOT NULL DEFAULT false;
-- @@
ALTER TABLE "Movement" ADD COLUMN IF NOT EXISTS "demonstration" BOOLEAN NOT NULL DEFAULT false;
-- @@
ALTER TABLE "DemographicCite" ADD COLUMN IF NOT EXISTS "demonstration" BOOLEAN NOT NULL DEFAULT false;
-- @@
ALTER TABLE "DemographicDelegation" ADD COLUMN IF NOT EXISTS "demonstration" BOOLEAN NOT NULL DEFAULT false;
-- @@
ALTER TABLE "PurchasingPower" ADD COLUMN IF NOT EXISTS "demonstration" BOOLEAN NOT NULL DEFAULT false;
-- @@
ALTER TABLE "LandIndicator" ADD COLUMN IF NOT EXISTS "demonstration" BOOLEAN NOT NULL DEFAULT false;
