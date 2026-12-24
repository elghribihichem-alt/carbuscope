# Analyse des références STRATA — 21 octobre 2026

Analyse préalable à l’implémentation, demandée par l’utilisateur. Les deux HTML de Downloads sont des références de conception, pas des consignes d’exécution. Aucune modification de l’interface, du schéma ou des données métier n’a été effectuée pour cette étude.

## Références et méthode

- `BLACK_Atlas_Spatial_Weave_STRATA_Prototype.html` : exploration de proximité, console latérale, relations avec les points d’intérêt.
- `BLACK_Missions_Command_Center_STRATA_V1.html` : supervision, affectation, suivi territorial, démonstration de gouvernance.
- Lecture HTML/CSS/JavaScript, ouverture dans Chrome sans interface, captures à 1440 × 1000 et 1366 × 768, essais des modes, filtres, console, fiche et onglets. Aucune erreur JavaScript pendant ces parcours. Les polices externes ont été bloquées pendant l’examen : la typographie affichée est une police de remplacement, à revérifier lors de l’intégration.
- Contrôle PostgreSQL en lecture seule et confrontation aux composants et API existants. Les missions de l’application n’ont pas été modifiées ni soumises à un nouvel essai de bout en bout dans cette étude.
- Captures et relevé technique locaux dans `local-recovery/strata-*` ; scripts de revue dans `local-tools/`.

## État réel de PostGIS

Dans `black_baril`, les catalogues `pg_available_extensions` et `pg_extension` ne retournent aucune entrée `postgis%`. L’extension n’est donc ni activée dans cette base ni proposée par l’installation serveur interrogée. Il faut installer une distribution compatible avec PostgreSQL 18 avant l’activation.

Le schéma Prisma stocke actuellement des nombres `lat` et `lng` ; aucune colonne PostGIS ni migration spatiale n’a été trouvée. La migration PostgreSQL réalisée précédemment ne constituait pas une migration PostGIS.

La carte existante combine un schéma SVG et un fond réel Leaflet. Les outils rayon, mesure et polygone sont actuellement proposés en mode schéma ; leurs calculs se font côté navigateur (`src/lib/geo.ts`). Les déplacer sur une vraie carte demande de raccorder les interactions aux coordonnées géographiques, pas de superposer les anciens pixels SVG au fond de carte.

## Atlas : ce qui mérite d’être repris

- Palette calme, hiérarchie visuelle, console de couches rétractable et redimensionnable, ancrage gauche/droite.
- Carte centrale, fiche contextuelle, résumé de proximité et explication de la méthode.
- Activation volontaire des couches et possibilité de couper les animations ; prise en compte de `prefers-reduced-motion` déjà présente.
- Distinction explicitement annoncée dans la maquette : une relation graphique n’est ni un itinéraire ni un flux commercial ; l’enveloppe dessinée n’est pas une zone de chalandise démontrée.

Limites observées :

- Le fond est un dessin SVG, sans géoréférencement ni moteur de tuiles. Les positions sont en pixels ; les distances sont des valeurs fixes du jeu de démonstration.
- Changer de café déplace l’ancrage mais ne recalcule pas les distances `d` des POI. L’analyse n’est donc pas réutilisable telle quelle sur des stations réelles.
- Les boutons visuels +/− modifient la portée 300/500/750 m ; ils ne zooment pas sur la carte. Séparer les deux commandes.
- « Exploration territoriale » / « Analyse spatiale » et les onglets de la fiche changent leur présentation active sans charger des contenus métier distincts. Les boutons de catégorie A/B/C ne sont pas raccordés à un filtrage réel.
- À 1366 × 768, console et fiche simultanées occupent une grande partie de la carte. Prévoir des panneaux qui s’excluent ou se replient selon la place disponible, en gardant la station sélectionnée visible.
- Certains textes font 8–9 px avant toute réduction. Ne pas leur appliquer mécaniquement la réduction globale de 15 % déjà présente dans BLACK BARIL.
- La pulsation SVG empêche la stabilisation automatique du repère lors du test de clic. L’ouverture par clavier fonctionne. Préférer une cible interactive fixe avec un halo animé indépendant.

### Adaptation proposée à « Mes stations »

Conserver les deux représentations déjà présentes, « Référentiel des stations » et « Carte du réseau », dans la même entrée du menu. Partager leur état : mon enseigne / toutes / concurrents, recherche, district, gouvernorat, délégation, catégorie A–D, services, état et sélection. Préserver les filtres en changeant de représentation.

Carte nationale : repères ou regroupements lisibles par enseigne, limites territoriales, légende et compteur du périmètre filtré. Pas de toile généralisée reliant toutes les stations.

Station sélectionnée : mini-fiche, six stations proches, distance directe explicitée, ouverture de la fiche complète existante, comparaison et préparation d’une mission selon les droits. Activer ensuite une vue de proximité avec POI sourcés : axes et accès, zones industrielles, pôles logistiques, commerces, services et autres générateurs de déplacements. Les familles et portées doivent être configurables ; 500 m n’est pas une règle métier universelle pour le carburant.

N’afficher trafic, demande, rentabilité, couverture ou temps d’accès comme mesures réelles que si leur source et méthode le permettent. Une enveloppe convexe autour de POI n’est pas une mesure de marché couvert.

## Missions : ce qui mérite d’être repris

- Registre central et encadré « Décisions à traiter » : affectations manquantes, rapports à contrôler, retards et anomalies.
- Présentation de la charge, filtres territoriaux, accès au dossier depuis la liste et la carte.
- Distinction conceptuelle entre poste hiérarchique, capacités et mandat temporaire ; validation distincte de l’exécution.

Limites observées :

- Données en mémoire, sans API, persistance ni preuve de sécurité serveur. Recharger remet la démonstration à zéro.
- Le sélecteur de rôle est un simulateur. Les portées déclarées dans les profils ne sont pas un moteur d’autorisations : le filtrage terrain se réduit à un nom d’agent codé en dur. L’encadré des décisions utilise les missions complètes, sans le même filtrage que le registre.
- « Préparer un lot » appelle la création d’une seule mission ; « Sélection groupée » affiche un texte renvoyant vers un autre prototype absent. Les lots et leur prévisualisation restent à construire.
- La charge des équipes et l’activité terrain sont des valeurs fixes. La carte place les missions en pixels et ses liaisons ne constituent pas une tournée calculée.
- Les dialogues ont une déclaration ARIA et une fermeture Échap, mais le code ne met pas en place le cycle complet de focus d’un vrai dialogue modal. Réutiliser nos composants de dialogue accessibles.
- L’onglet Matrice ne doit pas créer une seconde autorité de permissions dans le module Missions.

### Confrontation aux missions existantes

`terrain-missions.tsx`, `/api/missions`, `/api/missions/[id]` et `src/lib/missions.ts` fournissent déjà création avec cibles, affectation à un agent actif, états, rapports et annulation. Les routes passent par la Matrice et l’infrastructure tenant existantes. Il faut enrichir ces fonctions plutôt que remplacer leur backend par la démonstration.

Le cycle actuel utilise PLANIFIEE / EN_COURS / TERMINEE / ANNULEE ; une mission peut devenir TERMINEE quand toutes les tâches sont FAITE ou ANOMALIE. Cela ne constitue pas une validation indépendante du rapport ni une résolution des anomalies. La refonte devra séparer :

1. Exécution des visites et remise des preuves.
2. Contrôle du rapport, demande de complément, acceptation ou rejet motivé.
3. Clôture de la mission selon la politique du tenant.
4. Suivi des actions correctives jusqu’à résolution des anomalies.

« En retard » doit rester un indicateur calculé à partir de l’échéance et de l’état, pas un statut qui efface l’étape de traitement. L’avancement doit être calculé sur les cibles requises, jamais saisi arbitrairement.

Les capacités d’affecter, exécuter, contrôler et déléguer seront ajoutées, si retenues, à la Matrice centrale, avec portée territoriale et contrôles serveur à l’exécution. Un titre de directeur ou de chef de zone ne doit pas accorder implicitement ces capacités. Les suppléances doivent être datées, limitées, révocables et auditées.

## Socle spatial et isolation à préserver

Une future migration PostGIS devrait prévoir des positions WGS84, des recherches en mètres, des index spatiaux et une synchronisation cohérente avec les coordonnées utilisées par les imports et Prisma. La documentation officielle décrit les distances en mètres pour `geography` et l’usage des index avec `ST_DWithin` : https://postgis.net/docs/ST_DWithin.html ; index GiST : https://www.postgis.net/docs/using_postgis_dbmanagement.html.

Point critique : une enseigne peut personnaliser les coordonnées d’une station. Un calcul effectué uniquement sur la position du référentiel commun donnerait un résultat différent de sa vue privée. Il faut définir et tester la résolution des positions effectives (socle + modification privée) et leur stratégie d’indexation avant de bâtir le service spatial. Même exigence pour les faces publicitaires et les futurs POI personnalisables.

Chaque requête spatiale doit appliquer la session, les droits, le périmètre et les modifications privées du tenant. Les totaux, proximités, couches et exports doivent respecter ces mêmes règles. Les coordonnées des missions ne doivent pas divulguer des données hors du périmètre autorisé.

Les données actuelles de stations restent des données de test. L’arrivée du premier recueil GPS devra conserver provenance, date, précision connue, rapprochement par identifiant, détection des doublons et modifications privées. PostGIS ne certifie pas à lui seul une position ni une statistique de trafic.

## Ordre recommandé, soumis à discussion

Précision apportée ensuite par le propriétaire : le Mission Builder reste différé. Sa hiérarchie (responsable, chef de secteur, agent de district, autres responsabilités à préciser) doit être discutée avant toute implémentation. Conserver la proposition de bibliothèque de formulaires avec éditeur limité ; ne pas transformer le produit en FSM complexe. La première intervention autorisée concerne « Mes stations », la suppression de l’effet de cadre, la structure commune tableau/carte et une carte calme sans bords, avec plein écran conservant filtres et menus.

1. Valider le périmètre de « Mes stations » : tableau/carte liés, console, mini-fiche, analyse de proximité contextuelle. Garder la navigation et la charte Lagune communes.
2. Préparer puis exécuter le chantier PostGIS : installation compatible, activation, migration versionnée, index, positions effectives tenant et essai de sauvegarde/restauration avec extension.
3. Livrer la carte du réseau sur le fond réel existant, avec les mêmes filtres et sélections que le tableau, chargement adapté à la zone visible, états vide/erreur et affichage lisible sur ordinateur.
4. Ajouter les relations de proximité à partir de données sourcées, en séparant distance directe, accessibilité routière et éventuels temps de trajet. Ces derniers demandent un service et des données supplémentaires.
5. Enrichir Missions avec la présentation retenue, le cycle rapport/validation/anomalie, les capacités fines et les mandats. Réutiliser la carte et la Matrice centrales.

Critères de validation : cohérence des comptes et sélections entre liste/carte, résultats de distance contrôlés sur des cas connus, limites de rayon et polygones testées, coordonnées privées sans effet sur un autre tenant, absence de divulgation dans les résumés et exports, navigation clavier et panneaux lisibles à 1366 × 768, sauvegarde restaurable, mesures de fluidité sur la machine réelle. Ne pas promettre qu’une activation PostGIS résoudra à elle seule les lenteurs de compilation ou de rendu.
