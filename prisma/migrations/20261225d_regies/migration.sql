-- Affichage urbain, lot 16 (25/12/2026) : l'accès d'une régie à UNE campagne, et la boîte où elle dépose.
-- Une régie n'a pas de compte : un lien personnel et un code, comme l'accès terrain. Seules les empreintes sont gardées.
CREATE TABLE "RegieAcces" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "tenantId" TEXT NOT NULL REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "campagneId" TEXT NOT NULL,
  "regie" TEXT NOT NULL CHECK (length("regie") BETWEEN 1 AND 80),
  "lienHash" TEXT NOT NULL,
  "codeHash" TEXT,
  "codeAffiche" TEXT,
  "codeExpireAt" TIMESTAMP(3),
  "codeDemandeAt" TIMESTAMP(3),
  "tentatives" INTEGER NOT NULL DEFAULT 0,
  "sessionHash" TEXT,
  "sessionExpireAt" TIMESTAMP(3),
  "revoqueAt" TIMESTAMP(3),
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
)
-- @@
CREATE UNIQUE INDEX "RegieAcces_lienHash_key" ON "RegieAcces"("lienHash")
-- @@
CREATE UNIQUE INDEX "RegieAcces_sessionHash_key" ON "RegieAcces"("sessionHash")
-- @@
CREATE INDEX "RegieAcces_tenantId_campagneId_idx" ON "RegieAcces"("tenantId","campagneId")
-- @@
-- Ce qu'une régie dépose : réponse sur une face, photo, face proposée. Rien n'entre dans l'espace de l'enseigne sans son accord.
-- La photo elle-même est un fichier privé, nommé par l'identifiant du dépôt.
CREATE TABLE "AffichageDepot" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "tenantId" TEXT NOT NULL REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "campagneId" TEXT NOT NULL,
  "regie" TEXT NOT NULL,
  "type" TEXT NOT NULL CHECK ("type" IN ('REPONSE','PHOTO','PROPOSITION')),
  "panneauId" TEXT,
  "faceId" TEXT,
  "donnees" JSONB NOT NULL CHECK (jsonb_typeof("donnees") = 'object'),
  "aPhoto" BOOLEAN NOT NULL DEFAULT false,
  "etat" TEXT NOT NULL DEFAULT 'RECU' CHECK ("etat" IN ('RECU','ACCEPTE','REFUSE')),
  "motif" TEXT NOT NULL DEFAULT '',
  "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "traitePar" TEXT,
  "traiteLe" TIMESTAMP(3),
  CONSTRAINT "AffichageDepot_face" CHECK ("type" = 'PROPOSITION' OR ("panneauId" IS NOT NULL AND "faceId" IS NOT NULL)),
  CONSTRAINT "AffichageDepot_photo" CHECK ("type" <> 'PHOTO' OR "aPhoto"),
  CONSTRAINT "AffichageDepot_traite" CHECK (("etat" = 'RECU') = ("traiteLe" IS NULL))
)
-- @@
CREATE INDEX "AffichageDepot_tenantId_campagneId_idx" ON "AffichageDepot"("tenantId","campagneId")
-- @@
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'black_baril_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "RegieAcces", "AffichageDepot" TO black_baril_app;
  END IF;
END $$
