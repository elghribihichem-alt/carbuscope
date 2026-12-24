-- Journal d'état des stations (13 déc. 2026). Ajout pur : aucune table existante n'est modifiée.
CREATE TABLE "StationEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "stationId" TEXT NOT NULL REFERENCES "Station"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "tenantId" TEXT,
  "previousStatus" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "previousBrandId" TEXT,
  "newBrandId" TEXT,
  "occurredOn" DATE NOT NULL,
  "source" TEXT NOT NULL,
  "note" TEXT NOT NULL DEFAULT '',
  "actorId" TEXT NOT NULL,
  "actorName" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
)
-- @@
CREATE INDEX "StationEvent_stationId_createdAt_idx" ON "StationEvent"("stationId", "createdAt")
-- @@
CREATE INDEX "StationEvent_tenantId_createdAt_idx" ON "StationEvent"("tenantId", "createdAt")
-- @@
CREATE OR REPLACE FUNCTION station_event_immuable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Journal des stations : un événement ne se modifie pas. Enregistrez un nouvel événement.';
END $$
-- @@
CREATE TRIGGER "StationEvent_immuable" BEFORE UPDATE ON "StationEvent" FOR EACH ROW EXECUTE FUNCTION station_event_immuable()
