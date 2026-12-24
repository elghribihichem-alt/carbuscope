-- Preserve drafts and their visits/events while offering a reversible archive.
ALTER TABLE "MissionCampaignV2" DROP CONSTRAINT "MissionCampaignV2_status_check";
ALTER TABLE "MissionCampaignV2" ADD CONSTRAINT "MissionCampaignV2_status_check"
CHECK ("status" IN ('DRAFT','LAUNCHED','CLOSED','CANCELLED','ARCHIVED'));
