# BLACK BARIL — migration PostgreSQL locale

## État au 21 octobre 2026

Le projet utilise maintenant PostgreSQL 18.6 sur le poste local, base `black_baril`, port 5432. Prisma 6 conserve les 71 modèles et dispose d'une migration initiale PostgreSQL dans `prisma/migrations/20261020_postgresql_baseline`.

Le compte applicatif `black_baril_app` est distinct de `black_baril_owner`, propriétaire du schéma. L'application n'utilise pas le superutilisateur PostgreSQL. Les URL et mots de passe générés sont dans `.env.local`, ignoré par Git ; aucun identifiant secret n'est inclus dans ce document. Le fichier `.env` est déjà versionné dans cet ancien clone : il conserve uniquement des URL d'exemple avec `CHANGE_ME`. Le lanceur Node charge `.env.local` avant ce modèle, en respectant la priorité d'une connexion explicitement fournie au processus de recette.

## PostGIS et seconde migration

PostGIS 3.6.2 est activé dans `black_baril`. La migration `20261021_station_roads_postgis` ajoute les rattachements routiers JSON, une colonne geography générée depuis latitude/longitude et son index GiST. Les champs d'origine des 1 860 stations sont conservés. Les deux migrations Prisma sont appliquées.

Une archive PostGIS a été restaurée dans une base distincte et les 71 tables comparées avant les essais métier. L'outil de restauration préinstalle l'extension avec le compte administrateur, écarte du sommaire les seules entrées de création et commentaire de l'extension, puis restaure le schéma applicatif avec son propriétaire habituel. Les droits temporaires de restauration sur `spatial_ref_sys` sont retirés : le compte applicatif y conserve uniquement la lecture. Le journal conserve ses protections. Aucune bascule automatique vers la copie de recette n'est effectuée.

Voir [Mes stations STRATA](BLACK-BARIL-STATIONS-STRATA.md) pour le périmètre fonctionnel et les limites des données GPS de démonstration.

## Conservation des données

La copie SQLite cohérente préalable est `local-recovery/postgresql-1792534747287/source.db`. `db/custom.db` reste une archive ; l'application ne l'utilise plus. Aucun seed, reset ou nouvel import de stations n'a été exécuté pendant la migration.

Le transfert transactionnel a conservé les identifiants et toutes les lignes des 71 tables. Des empreintes normalisées ont été comparées table par table : dates UTC à la milliseconde, Unicode, nombres, booléens, objets/tableaux JSON et distinction entre NULL SQL et null JSON. Toutes les comparaisons ont réussi ; les clés étrangères sont validées.

Les 1 860 stations de démonstration conservées sont réparties ainsi : Agil 1 230, Ola 180, Shell 170, Staroil 120, TotalEnergies 160. Les stations indépendantes avaient été retirées avant la migration ; l'ancien agrégat Brand demeure comme référence historique de données de veille, mais n'est pas proposé dans les listes actives.

Une vérification séparée avant remise en service confirme que les 70 tables hors AuditEvent sont encore identiques à la source de migration. AuditEvent reçoit normalement les événements de sauvegarde et de connexion. Aucune identité `qa.pg.*`, sonde de recette ni nouvelle station privée de recette n'est présente dans la base réelle.

Rapports locaux, ignorés par Git :

- `local-recovery/postgresql-1792534747287/report.json` : transfert et empreintes des 71 tables.
- `local-recovery/postgresql-live-integrity.json` : contrôle de la base réelle avant réouverture.
- `local-recovery/postgresql-restore-integrity.json` : restauration et protections de l'historique.
- `local-recovery/postgresql-matrix-qa.json` et `postgresql-api-qa.json` : contrôles fonctionnels sur la copie restaurée.

## Isolation et Matrice

Le schéma conserve les tenantId, profils, affectations, périmètres et personnalisations par champ. L'isolation reste appliquée par les contrôles serveur et les clients Prisma spécialisés ; aucune nouvelle politique PostgreSQL RLS n'est revendiquée.

Sur la base restaurée distincte `black_baril_restore_1792534912998`, les contrôles ont vérifié :

- lecture limitée à Tunis, refus d'une modification et d'un export hors périmètre ;
- protection du compte garant, refus d'un profil étranger et conflits de version ;
- coupure d'un module et révocation immédiate ;
- refus de lecture et de modification d'un rapport d'un autre tenant ;
- modification privée d'une station sans toucher au socle ni à l'autre enseigne ; héritage d'un champ non personnalisé après mise à jour du socle ;
- création privée invisible pour le concurrent, historique et export limités au tenant ;
- personnalisation d'une face publicitaire sans modifier la valeur du socle ni celle d'un concurrent ;
- CSV et véritable XLSX avec nombres, catégorie et protection des formules textuelles.

Les déclencheurs PostgreSQL empêchent UPDATE, DELETE et TRUNCATE de TenantDataAudit. Ces opérations ont été refusées sur la copie, y compris via le propriétaire du schéma ; le compte applicatif n'a pas non plus les droits de mutation de ce journal. Un administrateur de base capable de modifier les protections reste, par définition, privilégié : ne pas présenter le dispositif comme inviolable face au superutilisateur ou à une modification hors application.

## Sauvegardes et restauration

Les nouvelles sauvegardes utilisent `pg_dump` au format custom `.dump`, puis `pg_restore --list` pour vérifier la lisibilité de l'archive, et une empreinte SHA-256 inscrite dans AuditEvent. Les fichiers se trouvent dans `db/backups`, hors Git. Le premier export a été réellement restauré dans une nouvelle base ; les 71 empreintes et les métadonnées de migration ont été vérifiées après restauration.

La route `/api/super/sauvegardes` utilise désormais les modèles existants et PostgreSQL, au lieu d'un ancien modèle Sauvegarde absent et d'une copie du fichier SQLite. La sauvegarde est réservée à la plateforme. L’écran Super Administration → Exploitation et sécurité → Supervision affiche les exécutions réellement journalisées. La sauvegarde automatique devient observable après sa première exécution.

Sur Windows, le script ci-dessous installe une tâche quotidienne à 2 h 30, heure du poste. Elle fonctionne avec une session Windows ouverte et rattrape un déclenchement manqué si la session est disponible. En production, appeler la commande Node avec les variables privées de l’instance via l’ordonnanceur de l’hébergeur.

```powershell
powershell.exe -NoProfile -File tooling/register-postgres-operations.ps1
node --env-file-if-exists=.env --env-file-if-exists=.env.local tooling/postgres-operations.mjs backup
```

Les archives restent dans `db/backups` par défaut. `BLACK_BARIL_BACKUP_DIR` permet d’utiliser un stockage privé partagé par l’application et l’ordonnanceur. Les tâches ne suppriment aucune archive historique. Les journaux de sortie de la dernière invocation Windows sont disponibles dans `db/backups/task-*.log`.

L’essai hebdomadaire vérifie l’empreinte de la dernière archive, restaure le contenu dans une base au nom unique, interroge quatre tables métier et supprime cette base d’essai. Le résultat et sa date remontent dans la console.

Sur le poste de développement, `-RestoreCheck -TemporaryLocalInstance` installe la tâche Windows le dimanche à 4 h 30. Elle crée une instance PostgreSQL temporaire sur un port local avec un mot de passe éphémère, puis la ferme et nettoie son dossier. Ce mode exige une base source locale. En production, configurer `BLACK_BARIL_RESTORE_DATABASE_URL` dans les variables privées de l’application et de l’ordonnanceur. Cette connexion désigne la base de maintenance d’une instance PostgreSQL de recette, avec PostGIS et les droits de création de bases de test.

La restauration manuelle s'effectue exclusivement dans une nouvelle base, sans écrasement automatique :

```powershell
# Connexion administrateur fournie dans l'environnement de ce processus.
# Remplacer le fichier et utiliser un nom de base de restauration neuf.
node tooling/restore-postgresql.mjs --file db/backups/ARCHIVE.dump --database black_baril_restore_20261021_controle --apply
```

Le nom réel doit respecter le préfixe `black_baril_restore_` suivi uniquement de minuscules, chiffres et underscores. L'outil refuse une cible existante. Après vérification, une éventuelle bascule est une opération distincte. Revenir à l'ancienne copie SQLite après de nouvelles écritures PostgreSQL nécessiterait une réconciliation : la copie est un instantané, pas une réplication.

## Démarrage et outils

Le développement habituel utilise désormais le port 3001 par défaut, notamment la tâche VS Code **BLACK BARIL : développement local** :

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tooling/windows.ps1 dev
```

Le service Windows PostgreSQL doit être démarré. Le lanceur de recette `tooling/start-postgresql-qa.ps1` utilise la base restaurée et le port 3002 ; ne pas lancer deux serveurs Next.js du même dossier simultanément. Les anciens scripts SQLite de maintenance et de recette ne ciblent plus le fournisseur actif et ne doivent pas être réutilisés comme procédure PostgreSQL.

Les tâches locales passent par `tooling/run-local.mjs`, qui utilise Node.js directement et charge les connexions privées sans les afficher. La génération du client Prisma et `db:status` ont réussi avec ce lanceur. Le même contrôle exécuté avec les variables de recette explicites pointe bien vers la base restaurée : `.env.local` ne remplace pas cette connexion de processus. Un contrôle séparé confirme que `.env` et `.env.example` ne contiennent que `CHANGE_ME`, que les connexions réelles restent dans `.env.local` et que le secret de session est conservé.

La supervision mesure la taille de la base PostgreSQL et sonde l’origine locale en développement. En production, les sondes authentifiées utilisent exclusivement l’origine de confiance configurée par `BLACK_BARIL_PROBE_ORIGIN`.

La migration n'est pas un benchmark de performance. Les compilations Next.js en mode développement et la pression mémoire du poste restent des sujets distincts. Les données restent synthétiques jusqu'à l'import contrôlé des vagues GPS vérifiées du propriétaire. La prochaine étape métier et visuelle porte sur Mes stations ; la dette TypeScript globale et la préparation du déploiement restent des lots distincts.

## Vérifications de code et navigateur

ESLint des quatre sources applicatives modifiées et des outils de migration, restauration et recette a réussi sous Node.js. Un essai ESLint avec Bun baseline s'était arrêté sur une instruction processeur illégale ; il ne compte pas comme une réussite. Le contrôle TypeScript ciblé sur `postgres-backup.ts`, les routes sauvegardes/supervision et l'écran associé retourne zéro diagnostic. L'outil de diagnostics de l'éditeur était indisponible ; les contrôles CLI ci-dessus servent de vérification. Aucun contrôle TypeScript global ni build de production n'est revendiqué.

La recette navigateur de l'instance réelle PostgreSQL a réussi : 1 860 stations, cinq enseignes actives, requête initiale unique, trois périmètres, fiche, Concurrence, Matrice puis retour aux stations, sans erreur JavaScript ni erreur API 5xx observée. Rapport : `local-recovery/postgresql-browser.json` ; capture : `local-recovery/postgresql-stations.png`. Ce passage a affiché les lignes en 12 094 ms après compilation initiale, dans un environnement chargé. La première compilation de la page avait pris environ 2,7 minutes : ces observations ne justifient pas de déclarer le démarrage local instantané ou la lourdeur entièrement résolue.

Après séparation des secrets et redémarrage avec le lanceur Node final, la page répond HTTP 200 au port 3001. Un nouveau contrôle authentifié confirme 1 860 stations, cinq enseignes et les identifiants des profils identiques à ceux de la sauvegarde. L'enseigne Agil dispose actuellement de huit profils : c'est la configuration réellement conservée, et non un nombre de profils à réinitialiser à neuf. Le premier test de démarrage a été corrigé pour comparer les identifiants à la sauvegarde plutôt que supposer le nombre initial des modèles de profils. Rapport final : `local-recovery/postgresql-runtime.json`. Le serveur de recette au port 3002 est arrêté ; le serveur réel reste en fonctionnement au port 3001. Le dernier premier chargement a demandé 110 secondes, dont 107 de compilation, puis les requêtes réchauffées ont répondu normalement. Aucune validation de production n'est déduite de ces contrôles locaux.
