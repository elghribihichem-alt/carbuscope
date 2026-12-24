-- Référentiel territorial unique, lot R1 : trois tables, rien d'autre ne change.
--   TerritoireNom          (plateforme) un lieu par code officiel : 24 gouvernorats, 279 délégations, avec le nom par défaut validé.
--   TerritoireVariante     (plateforme) les écritures reconnues d'un lieu (import, recherche) et leur clé de comparaison.
--   TerritoireNomEnseigne  (enseigne)   le nom qu'une enseigne préfère afficher pour un lieu ; sans ligne, le nom par défaut.
-- Les codes sont ceux de AdministrativeArea (jeu actif), qui reste la source des contours et n'est pas modifiée.
CREATE TABLE "TerritoireNom" ("code" TEXT NOT NULL PRIMARY KEY, "niveau" TEXT NOT NULL CHECK ("niveau" IN ('GOUVERNORAT','DELEGATION')), "parentCode" TEXT REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE, "district" TEXT NOT NULL, "nom" TEXT NOT NULL CHECK (length(btrim("nom")) BETWEEN 2 AND 80), "updatedBy" TEXT NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "TerritoireNom_parent_coherent" CHECK (("niveau"='GOUVERNORAT') = ("parentCode" IS NULL)));
-- @@
CREATE INDEX "TerritoireNom_parentCode_idx" ON "TerritoireNom"("parentCode");
-- @@
CREATE TABLE "TerritoireVariante" ("id" TEXT NOT NULL PRIMARY KEY, "code" TEXT NOT NULL REFERENCES "TerritoireNom"("code") ON DELETE CASCADE ON UPDATE CASCADE, "variante" TEXT NOT NULL, "cle" TEXT NOT NULL CHECK ("cle" ~ '^[a-z0-9]+$'), "source" TEXT NOT NULL CHECK ("source" IN ('NOM_VALIDE','REFERENCE_IMPORTEE','DONNEES','SOURCE_PUBLIQUE','USAGE')), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
-- @@
CREATE UNIQUE INDEX "TerritoireVariante_code_cle_key" ON "TerritoireVariante"("code","cle");
-- @@
CREATE INDEX "TerritoireVariante_cle_idx" ON "TerritoireVariante"("cle");
-- @@
CREATE TABLE "TerritoireNomEnseigne" ("tenantId" TEXT NOT NULL REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE, "code" TEXT NOT NULL REFERENCES "TerritoireNom"("code") ON DELETE RESTRICT ON UPDATE CASCADE, "nom" TEXT NOT NULL CHECK (length(btrim("nom")) BETWEEN 2 AND 80), "updatedBy" TEXT NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY ("tenantId","code"));
