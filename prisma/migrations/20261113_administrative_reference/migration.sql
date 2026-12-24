CREATE TABLE "AdministrativeDataset" (
  "id" TEXT PRIMARY KEY,
  "source" TEXT NOT NULL,
  "receivedOn" DATE NOT NULL,
  "importedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "active" BOOLEAN NOT NULL DEFAULT FALSE,
  "normalization" JSONB NOT NULL
);
CREATE UNIQUE INDEX "AdministrativeDataset_one_active" ON "AdministrativeDataset" ("active") WHERE "active";
CREATE TABLE "AdministrativeArea" (
  "datasetId" TEXT NOT NULL REFERENCES "AdministrativeDataset"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "code" TEXT NOT NULL,
  "level" TEXT NOT NULL CHECK ("level" IN ('governorate','delegation')),
  "parentCode" TEXT,
  "name" TEXT NOT NULL,
  "nameAr" TEXT NOT NULL,
  "properties" JSONB NOT NULL,
  "geometry" geometry(MultiPolygon,4326) NOT NULL,
  PRIMARY KEY ("datasetId","code"),
  FOREIGN KEY ("datasetId","parentCode") REFERENCES "AdministrativeArea"("datasetId","code") ON DELETE RESTRICT,
  CHECK (("level"='governorate' AND "parentCode" IS NULL) OR ("level"='delegation' AND "parentCode" IS NOT NULL)),
  CHECK (ST_IsValid("geometry") AND NOT ST_IsEmpty("geometry"))
);
CREATE INDEX "AdministrativeArea_geometry_gist" ON "AdministrativeArea" USING GIST ("geometry");
CREATE INDEX "AdministrativeArea_datasetId_level_parentCode_idx" ON "AdministrativeArea" ("datasetId","level","parentCode");
