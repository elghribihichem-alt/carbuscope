-- Stations écartées du référentiel (23/12/2026) : litige, station non visible, changement d'enseigne à vérifier sur place.
-- La fiche reste en base ; toutes les lectures de listes l'ignorent tant que "ecarteeLe" est rempli.
ALTER TABLE "Station" ADD COLUMN IF NOT EXISTS "ecarteeLe" TIMESTAMP(3), ADD COLUMN IF NOT EXISTS "ecarteeMotif" TEXT
