# Données et performances — 20 octobre 2026

> Mise à jour du 21 octobre : PostgreSQL est migré et vérifié ; voir [l'état actuel](BLACK-BARIL-POSTGRESQL.md). Les mentions d'attente de connexion ci-dessous décrivent l'étape historique du 20 octobre et ne sont plus le point de reprise.

## Données de démonstration conservées

À la demande du propriétaire, les 1 125 stations de l'agrégat « Indépendants » sont supprimées du référentiel actif, avec leurs relations de services, avis et historiques de fiche. Elles ne sont ni redistribuées ni assimilées à Shadow Market. Une copie SQLite cohérente préalable est conservée dans `local-recovery/before-independent-removal-1792533087452.db` ; la suppression est inscrite dans AuditEvent.

Les 1 860 stations sous enseigne restent inchangées : Agil 1 230, Ola 180, Shell 170, Staroil 120, TotalEnergies 160. Il s'agit toujours de quotas synthétiques de test, sans valeur de recensement certifié. Le contrôle compare les lignes conservées et leurs relations à la sauvegarde, ainsi que les comptes, la Matrice et les personnalisations. Les 4 048 événements tenant antérieurs sont préservés. Le rapport détaillé est dans `local-recovery/independent-stations-applied.json` ; les scripts de maintenance et vérification sont `tooling/remove-independent-stations.mjs` et `tooling/check-independent-removal.mjs`.

L'API des enseignes exclut désormais l'agrégat historique et les routes de création refusent son utilisation. Le générateur de démonstration est adapté aux cinq enseignes ; il n'a pas été exécuté. Aucun remplacement des stations conservées ni import GPS n'a été effectué.

La ligne Brand historique de cet agrégat reste conservée en base : au moins une WatchlistAlert la référence encore. Une vérification de suppression de cette seule entrée vide a refusé l'opération et annulé sa transaction ; aucune donnée de veille ni historique n'a été supprimé pour faire disparaître un ancien sélecteur. L'agrégat est exclu des listes actives et des répartitions de concurrence, parts de réseau et réputation.

## Performances

Trois sujets distincts ont été observés :

- Compilation Next.js en développement : des compilations de plusieurs dizaines de secondes ont été enregistrées. L'espace enseigne charge maintenant ses destinations via `next/dynamic` au lieu d'importer immédiatement tous les modules métier.
- Chargement des stations : la taille de lot passe de 1 000 à 2 200, limite déjà acceptée par le serveur. Les 1 860 stations actuelles tiennent en une requête ; la boucle de pagination reste utilisable au-delà. Le filtrage et les personnalisations par tenant sont conservés. Il reste à envisager une pagination métier côté serveur pour un volume sensiblement supérieur, avec export et comparaison cohérents.
- Ressources locales : mesure ponctuelle de 8 195 464 Ko de mémoire physique totale, 342 964 Ko libres et 1 475 004 Ko de mémoire virtuelle libre. Ces mesures indiquent une forte pression mémoire pendant la séance ; elles ne constituent pas un benchmark de production. Plusieurs applications et serveurs extérieurs au projet sont présents et n'ont pas été arrêtés. Des délais Prisma P1008 sont survenus pendant la maintenance SQLite concurrente ; un redémarrage propre de l'instance de développement est nécessaire après les contrôles.

PostgreSQL est pertinent pour la cible multi-utilisateur, notamment les écritures et journaux simultanés. Il ne corrige pas la compilation Next.js ni la pression mémoire du poste. Ne pas promettre un gain chiffré avant comparaison dans les mêmes conditions.

## Migration PostgreSQL locale : attente de connexion

Le service Windows `postgresql-x64-18` fonctionne, utilise `C:\Program Files\PostgreSQL\18\data` et écoute sur 5432. Le compte `postgres` confirmé par le propriétaire a refusé l'authentification avec le mot de passe fourni, via IPv4 et localhost IPv6. Aucun mot de passe, service ni règle d'authentification PostgreSQL n'a été modifié. L'application reste sur SQLite ; aucun schéma ni environnement n'est basculé prématurément.

Après validation d'une connexion locale :

1. Arrêter temporairement les écritures et prendre une nouvelle copie cohérente, avec inventaire des tables et des lignes.
2. Créer une base PostgreSQL dédiée et un compte applicatif distinct du superutilisateur ; établir un schéma et un historique de migrations PostgreSQL adaptés aux 71 modèles.
3. Transférer les données existantes en conservant identifiants, liens, dates, JSON, comptes, Matrice, champs privés et historiques. Vérifier les lignes et relations avant bascule.
4. Recréer les protections d'historique immuable et les index spécifiques : les déclencheurs SQLite et les anciens scripts de maintenance ne sont pas directement réutilisables.
5. Adapter le module de sauvegarde/restauration, actuellement lié à la copie de `db/custom.db`, pour utiliser les outils PostgreSQL. Ne pas conserver une fausse sauvegarde de l'ancienne base alors que l'application utiliserait PostgreSQL.
6. Tester connexion, révocation des droits, isolation entre enseignes, héritage et personnalisation, exports et journal ; basculer ensuite la configuration locale. Conserver la copie SQLite comme point de retour à la date de bascule, en documentant que de nouvelles écritures PostgreSQL exigeraient une réconciliation avant un retour ultérieur.

## Prochain fichier terrain

Le propriétaire recense progressivement les stations avec coordonnées GPS exactes. Prévoir un import par vagues, avec aperçu, identifiant source stable, source/date, contrôle géographique et détection de rapprochements ; préserver les identifiants internes et les modifications privées. Ne jamais écraser des valeurs absentes du fichier par du vide et ne pas présenter les données synthétiques restantes comme vérifiées. La structuration et le perfectionnement visuel page par page suivront cette stabilisation, en commençant par Mes stations.

## Vérifications et disponibilité en fin de lot

Le serveur habituel est relancé sur `http://localhost:3001`, avec réponse HTTP 200. La recette navigateur finale `local-recovery/five-brands-browser.json` réussit : cinq enseignes et 1 860 stations, création sous l'ancienne catégorie refusée (403), une requête de catalogue, trois onglets, ouverture/fermeture de la fiche, navigation Stations → Concurrence → Matrice → Stations, échelle 0,85, aucune erreur JavaScript ni réponse API 5xx observée. Capture actuelle : `local-recovery/five-brands-stations.png`. L'affichage initial de ce passage, après compilation, a pris 6 578 ms ; cette observation isolée ne constitue pas une mesure comparative fiable de gain.

La première recette a détecté une erreur introduite dans les options de `next/dynamic` : Next.js exige un objet littéral dans chaque appel. Elle a été corrigée avant la recette finale. Un autre passage a été interrompu pour corriger des sélecteurs du test : les périmètres sont des onglets accessibles, pas des boutons. Seul le dernier rapport est une recette réussie.

Contrôle d'intégrité final : comparaison réussie avec la copie préalable (`independent-stations-integrity.json`). ESLint des sources modifiées et outils de maintenance réussi. Le premier contrôle TypeScript ciblé n'a signalé des erreurs que dans le générateur ancien : tableau de stations inféré `never[]` et tuples d'alertes déclarés avec quatre éléments au lieu de trois. Ces types sont corrigés ; le générateur repasse séparément avec zéro diagnostic. Une nouvelle exécution élargie sous Bun a échoué par manque de mémoire : elle ne valide pas le dépôt. Aucun build de production ni validation TypeScript globale n'est revendiqué.

PostgreSQL n'est pas migré. Le propriétaire a confirmé le compte `postgres` et le mot de passe ; le test de connexion reste refusé. Une vérification de nouvelle connexion dans pgAdmin lui a été demandée. Ne pas demander une nouvelle autorisation générale de migration quand la connexion sera résolue : poursuivre la migration préparée dans le périmètre accepté.
