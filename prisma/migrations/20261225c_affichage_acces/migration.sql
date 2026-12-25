-- Affichage urbain (25/12/2026) : la console complète les panneaux livrés par la régie (position, orientation, direction, éclairage,
-- hauteur). Le compte de l'application doit pouvoir lire et modifier ces lignes ; il ne peut ni en ajouter, ni en effacer par ce droit.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'black_baril_app') THEN
    GRANT SELECT, UPDATE ON "MediaUrbanReference" TO black_baril_app;
  END IF;
END $$;
