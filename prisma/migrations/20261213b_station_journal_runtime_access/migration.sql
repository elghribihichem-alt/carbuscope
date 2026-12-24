-- Droits du rôle d'exécution sur le journal d'état (13 déc. 2026).
-- Lecture et ajout seulement : le journal reste append-only même pour l'application.
-- Le rôle est celui de DATABASE_URL ; il est substitué par tooling/apply-station-journal-acces.cjs.
GRANT SELECT, INSERT ON "StationEvent" TO :role
