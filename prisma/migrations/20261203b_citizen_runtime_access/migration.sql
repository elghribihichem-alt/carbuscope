-- Keep citizen submissions append-only for the restricted runtime role.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'black_baril_app') THEN
  GRANT SELECT, INSERT, UPDATE ON "CitizenProfile", "CitizenRateBucket" TO black_baril_app;
  GRANT SELECT, INSERT ON "CitizenSubmission" TO black_baril_app;
 END IF;
END $$;
