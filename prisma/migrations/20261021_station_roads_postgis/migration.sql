CREATE EXTENSION IF NOT EXISTS postgis;
ALTER TABLE "Station" ADD COLUMN "roadLinks" JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE "Station" ADD COLUMN "location" geography(Point,4326)
  GENERATED ALWAYS AS (
    CASE WHEN "lat" BETWEEN -90 AND 90 AND "lng" BETWEEN -180 AND 180
      THEN ST_SetSRID(ST_MakePoint("lng","lat"),4326)::geography ELSE NULL END
  ) STORED;
CREATE INDEX "Station_location_gist" ON "Station" USING GIST ("location");
