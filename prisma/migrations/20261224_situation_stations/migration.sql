-- Situation des stations (24/12/2026) : fait commun du référentiel, proposé par le calcul puis confirmé dans la console.
-- "situationEtat" : PROPOSEE (calcul, à confirmer) ou CONFIRMEE (décision de la plateforme). NULL : position non fiable, rien n'est proposé.
ALTER TABLE "Station"
  ADD COLUMN IF NOT EXISTS "situation" TEXT,
  ADD COLUMN IF NOT EXISTS "situationEtat" TEXT,
  ADD COLUMN IF NOT EXISTS "situationConfiance" TEXT,
  ADD COLUMN IF NOT EXISTS "situationRaison" TEXT,
  ADD COLUMN IF NOT EXISTS "reperes" JSONB NOT NULL DEFAULT '[]'
-- @@
ALTER TABLE "Station" ADD CONSTRAINT "Station_situation_check" CHECK (
  ("situation" IS NULL AND "situationEtat" IS NULL) OR
  ("situation" IS NOT NULL AND "situationEtat" IS NOT NULL AND "situation" IN ('AUTOROUTE','PORTE_DE_VILLE','GRANDE_ROUTE','CENTRE_VILLE','QUARTIER','VILLAGE') AND "situationEtat" IN ('PROPOSEE','CONFIRMEE')))
