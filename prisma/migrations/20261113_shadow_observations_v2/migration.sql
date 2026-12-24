CREATE TABLE "ShadowSiteV2" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "requestId" TEXT NOT NULL,
  "code" TEXT NOT NULL UNIQUE,
  "label" TEXT NOT NULL,
  "type" TEXT NOT NULL CHECK ("type" IN ('BIDONS','KIOSQUE','GARAGE','EPICERIE','CAMION_CITERNE','AUTRE')),
  "address" TEXT NOT NULL DEFAULT '',
  "lat" DOUBLE PRECISION NOT NULL CHECK ("lat" BETWEEN 29 AND 38),
  "lng" DOUBLE PRECISION NOT NULL CHECK ("lng" BETWEEN 7 AND 12.5),
  "location" JSONB NOT NULL,
  "geometry" geography(Point,4326) GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint("lng","lat"),4326)::geography) STORED,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("tenantId","requestId")
);
CREATE INDEX "ShadowSiteV2_tenantId_idx" ON "ShadowSiteV2"("tenantId");
CREATE INDEX "ShadowSiteV2_geometry_gist" ON "ShadowSiteV2" USING GIST ("geometry");
CREATE TABLE "ShadowObservationV2" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "siteId" TEXT NOT NULL REFERENCES "ShadowSiteV2"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "requestId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("status" IN ('DRAFT','SUBMITTED','VERIFIED','CHANGES_REQUESTED','VALIDATED','REJECTED')),
  "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version">0),
  "values" JSONB NOT NULL,
  "siteSnapshot" JSONB NOT NULL,
  "authorId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "authorName" TEXT NOT NULL,
  "verifiedBy" TEXT REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "validatedBy" TEXT REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "receivedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "submittedAt" TIMESTAMPTZ,
  "verifiedAt" TIMESTAMPTZ,
  "validatedAt" TIMESTAMPTZ,
  UNIQUE ("tenantId","id"),
  UNIQUE ("tenantId","requestId")
);
CREATE INDEX "ShadowObservationV2_tenantId_siteId_receivedAt_idx" ON "ShadowObservationV2"("tenantId","siteId","receivedAt");
CREATE TABLE "ShadowEventV2" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "siteId" TEXT NOT NULL REFERENCES "ShadowSiteV2"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "observationId" TEXT,
  "actorId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "actorName" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "reason" TEXT NOT NULL DEFAULT '',
  "snapshot" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("tenantId","observationId") REFERENCES "ShadowObservationV2"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ShadowEventV2_tenantId_siteId_createdAt_idx" ON "ShadowEventV2"("tenantId","siteId","createdAt");
CREATE FUNCTION bb_shadow_v2_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Shadow history is append-only'; END $$;
CREATE TRIGGER bb_shadow_event_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON "ShadowEventV2" FOR EACH STATEMENT EXECUTE FUNCTION bb_shadow_v2_immutable();
CREATE FUNCTION bb_shadow_validated_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF OLD."status" IN ('VALIDATED','REJECTED') THEN RAISE EXCEPTION 'Finalized observations are immutable'; END IF; RETURN NEW; END $$;
CREATE TRIGGER bb_shadow_observation_immutable BEFORE UPDATE ON "ShadowObservationV2" FOR EACH ROW EXECUTE FUNCTION bb_shadow_validated_immutable();
CREATE FUNCTION bb_shadow_site_scope() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS (SELECT 1 FROM "ShadowSiteV2" WHERE id=NEW."siteId" AND "tenantId" IS NOT NULL AND "tenantId"<>NEW."tenantId") THEN RAISE EXCEPTION 'Shadow site belongs to another tenant'; END IF; RETURN NEW; END $$;
CREATE TRIGGER bb_shadow_site_scope BEFORE INSERT OR UPDATE ON "ShadowObservationV2" FOR EACH ROW EXECUTE FUNCTION bb_shadow_site_scope();
