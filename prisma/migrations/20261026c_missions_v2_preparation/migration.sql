ALTER TABLE "MissionCampaignV2" ADD COLUMN "dateStart" TIMESTAMP(3), ADD COLUMN "dateEnd" TIMESTAMP(3);
ALTER TABLE "MissionCampaignV2" ADD CONSTRAINT "MissionCampaignV2_period_check" CHECK (("dateStart" IS NULL AND "dateEnd" IS NULL) OR ("dateStart" IS NOT NULL AND "dateEnd" IS NOT NULL AND "dateEnd">="dateStart"));
