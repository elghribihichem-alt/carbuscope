CREATE TABLE "CitizenProfile" (
 "id" TEXT NOT NULL, "tokenHash" TEXT NOT NULL, "displayName" TEXT NOT NULL,
 "active" BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "CitizenProfile_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CitizenProfile_tokenHash_key" ON "CitizenProfile"("tokenHash");
CREATE TABLE "CitizenSubmission" (
 "id" TEXT NOT NULL, "citizenId" TEXT NOT NULL, "stationId" TEXT NOT NULL,
 "stationLabel" TEXT NOT NULL, "brandSlug" TEXT NOT NULL, "kind" TEXT NOT NULL,
 "recordId" TEXT NOT NULL, "day" TEXT NOT NULL, "requestId" TEXT NOT NULL,
 "payloadHash" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "CitizenSubmission_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "CitizenSubmission_citizenId_fkey" FOREIGN KEY ("citizenId") REFERENCES "CitizenProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CitizenSubmission_citizenId_stationId_kind_day_key" ON "CitizenSubmission"("citizenId","stationId","kind","day");
CREATE UNIQUE INDEX "CitizenSubmission_citizenId_requestId_key" ON "CitizenSubmission"("citizenId","requestId");
CREATE UNIQUE INDEX "CitizenSubmission_kind_recordId_key" ON "CitizenSubmission"("kind","recordId");
CREATE INDEX "CitizenSubmission_citizenId_createdAt_idx" ON "CitizenSubmission"("citizenId","createdAt");
CREATE TABLE "CitizenRateBucket" (
 "id" TEXT NOT NULL, "count" INTEGER NOT NULL DEFAULT 0,
 "expiresAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "CitizenRateBucket_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CitizenRateBucket_expiresAt_idx" ON "CitizenRateBucket"("expiresAt");
