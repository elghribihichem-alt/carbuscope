-- Référentiel territorial : droits du compte de l'application, oubliés dans 20261218_referentiel_territorial.
-- Lecture seule sur ce qui est commun à la plateforme (noms par défaut, variantes : écrits par les scripts d'administration),
-- lecture et écriture sur les noms propres à chaque enseigne (écran Administration › Noms des lieux).
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'black_baril_app') THEN
  GRANT SELECT ON "TerritoireNom", "TerritoireVariante" TO black_baril_app;
  GRANT SELECT, INSERT, UPDATE, DELETE ON "TerritoireNomEnseigne" TO black_baril_app;
 END IF;
END $$;
