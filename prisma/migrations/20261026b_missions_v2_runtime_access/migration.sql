-- Existing application role receives only access needed by the Missions V2 foundation.
-- Event updates/deletes are intentionally not granted.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'black_baril_app') THEN
  GRANT SELECT, INSERT, UPDATE ON "MissionCampaignV2", "MissionMemberV2", "MissionVisitV2" TO black_baril_app;
  GRANT SELECT, INSERT ON "MissionEventV2" TO black_baril_app;
 END IF;
END $$;
