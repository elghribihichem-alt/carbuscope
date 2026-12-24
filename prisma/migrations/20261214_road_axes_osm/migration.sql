-- Axes routiers OSM : trafic facultatif (jamais inventé), source et famille du code.
ALTER TABLE "RoadAxis" ALTER COLUMN "tmj" DROP NOT NULL;
-- @@
ALTER TABLE "RoadAxis" ALTER COLUMN "heavyVehiclePct" DROP NOT NULL;
-- @@
ALTER TABLE "RoadAxis" ADD COLUMN IF NOT EXISTS "famille" TEXT;
-- @@
ALTER TABLE "RoadAxis" ADD COLUMN IF NOT EXISTS "source" TEXT;
-- @@
ALTER TABLE "RoadAxis" ADD COLUMN IF NOT EXISTS "sourceDate" TIMESTAMP(3);
-- @@
ALTER TABLE "RoadAxis" ADD COLUMN IF NOT EXISTS "lengthKm" DOUBLE PRECISION;
