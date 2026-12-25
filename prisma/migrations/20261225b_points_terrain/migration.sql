-- Mobility Hubs refait (lot 12, 25/12/2026) : le registre des points informels accueille aussi les garages et ateliers.
-- Une seule table, un seul moteur ; "registre" dit de quoi il s'agit. Les points déjà saisis sont gardés tels quels.
ALTER TABLE "PointInformel" RENAME TO "PointTerrain"
-- @@
ALTER TABLE "PointTerrain" ADD COLUMN "registre" TEXT NOT NULL DEFAULT 'INFORMEL', ADD COLUMN "services" JSONB NOT NULL DEFAULT '[]', ADD COLUMN "reseau" TEXT NOT NULL DEFAULT ''
-- @@
ALTER TABLE "PointTerrain" ALTER COLUMN "registre" DROP DEFAULT
-- @@
ALTER TABLE "PointTerrain" DROP CONSTRAINT "PointInformel_type_check"
-- @@
ALTER TABLE "PointTerrain" ADD CONSTRAINT "PointTerrain_registre_type" CHECK (
  ("registre" = 'INFORMEL' AND "type" IN ('BIDONS','KIOSQUE','GARAGE','EPICERIE','CAMION_CITERNE','AUTRE') AND "services" = '[]'::jsonb AND "reseau" = '') OR
  ("registre" = 'GARAGE' AND "type" IN ('GARAGE','PNEUMATIQUES','VIDANGE','LAVAGE','CENTRE_AUTO','CONCESSION','AUTRE','HUB') AND jsonb_typeof("services") = 'array'))
-- @@
-- Le hub d'une enseigne n'entre jamais dans le socle commun.
ALTER TABLE "PointTerrain" ADD CONSTRAINT "PointTerrain_hub_prive" CHECK ("type" <> 'HUB' OR "tenantId" IS NOT NULL)
-- @@
-- Les contraintes gardées suivent le nouveau nom de la table.
DO $$ DECLARE c TEXT; BEGIN
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = '"PointTerrain"'::regclass AND conname LIKE 'PointInformel%' LOOP
    EXECUTE format('ALTER TABLE "PointTerrain" RENAME CONSTRAINT %I TO %I', c, replace(c, 'PointInformel', 'PointTerrain'));
  END LOOP;
END $$
-- @@
ALTER INDEX "PointInformel_code_key" RENAME TO "PointTerrain_code_key"
-- @@
ALTER INDEX "PointInformel_tenantId_communId_key" RENAME TO "PointTerrain_tenantId_communId_key"
-- @@
DROP INDEX "PointInformel_tenantId_idx"
-- @@
CREATE INDEX "PointTerrain_registre_tenantId_idx" ON "PointTerrain"("registre","tenantId")
