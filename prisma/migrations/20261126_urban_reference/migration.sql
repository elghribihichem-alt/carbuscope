CREATE TABLE IF NOT EXISTS "MediaUrbanReference" (
  "id" TEXT NOT NULL,
  "sourceKey" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "values" JSONB NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MediaUrbanReference_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "MediaUrbanReference_sourceKey_code_key" ON "MediaUrbanReference"("sourceKey", "code");
