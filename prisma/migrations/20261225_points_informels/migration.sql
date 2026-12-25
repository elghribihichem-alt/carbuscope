-- Shadow Market refait (lot 11, 24/12/2026) : points de vente informels.
-- "tenantId" NULL : socle commun, tenu par la console et vu de toutes les enseignes. Sinon : point privé d'une enseigne.
-- "communId" : point commun que l'enseigne complète chez elle ; il remplace alors le point commun dans son seul espace.
-- "releves" : liste datée des constats, jamais de nom, de téléphone ni de plaque. Un lieu inconnu du référentiel ne peut pas entrer.
CREATE TABLE "PointInformel" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "code" TEXT NOT NULL,
  "tenantId" TEXT REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "type" TEXT NOT NULL CHECK ("type" IN ('BIDONS','KIOSQUE','GARAGE','EPICERIE','CAMION_CITERNE','AUTRE')),
  "repere" TEXT NOT NULL,
  "acces" TEXT NOT NULL DEFAULT '',
  "lat" DOUBLE PRECISION NOT NULL CHECK ("lat" BETWEEN 30 AND 38),
  "lng" DOUBLE PRECISION NOT NULL CHECK ("lng" BETWEEN 7 AND 12.5),
  "governorateCode" TEXT NOT NULL REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE,
  "delegationCode" TEXT NOT NULL REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE,
  "releves" JSONB NOT NULL CHECK (jsonb_typeof("releves") = 'array' AND jsonb_array_length("releves") > 0),
  "communId" TEXT REFERENCES "PointInformel"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "proposition" TEXT CHECK ("proposition" IN ('PROPOSE','REFUSE')),
  "version" INTEGER NOT NULL DEFAULT 1,
  "creePar" TEXT NOT NULL,
  "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "modifieLe" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PointInformel_commun_simple" CHECK ("tenantId" IS NOT NULL OR ("communId" IS NULL AND "proposition" IS NULL))
)
-- @@
CREATE UNIQUE INDEX "PointInformel_code_key" ON "PointInformel"("code")
-- @@
CREATE UNIQUE INDEX "PointInformel_tenantId_communId_key" ON "PointInformel"("tenantId","communId")
-- @@
CREATE INDEX "PointInformel_tenantId_idx" ON "PointInformel"("tenantId")
