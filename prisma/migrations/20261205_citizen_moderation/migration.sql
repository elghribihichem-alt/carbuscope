ALTER TABLE "Review"
  ADD COLUMN "moderationHidden" boolean NOT NULL DEFAULT false,
  ADD COLUMN "moderationVersion" integer NOT NULL DEFAULT 0;

ALTER TABLE "CitizenProfile"
  ADD COLUMN "contributionSuspended" boolean NOT NULL DEFAULT false,
  ADD COLUMN "moderationVersion" integer NOT NULL DEFAULT 0;
