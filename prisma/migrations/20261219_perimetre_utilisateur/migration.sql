-- Périmètre géographique propre à un utilisateur (19/12/2026), à l'intérieur du périmètre de son profil.
-- NULL : l'utilisateur a le périmètre de son profil. Sinon { "codes": ["TN-52"], "delegations": ["DIS-03-TN-61-DE-14"] }.
-- Les droits de black_baril_app sur la table couvrent la nouvelle colonne.
ALTER TABLE "TenantMemberAccess" ADD COLUMN IF NOT EXISTS "stationScope" JSONB
