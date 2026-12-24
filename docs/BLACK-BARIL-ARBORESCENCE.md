# BLACK BARIL — rationalisation des écrans et du menu

Version de travail du 17 octobre 2026, préparée après la demande de nettoyage et de fusion des écrans similaires. Cette proposition ne vaut pas décision de supprimer une fonction ou de modifier les autorisations.

## Principe

Un objet métier possède un référentiel et une fiche de référence. Tableau, cartes, regroupement et cartographie en sont des représentations. Les commandes et les données disponibles dépendent des permissions ; les fonctions propres à la plateforme et celles du tenant gardent leurs périmètres.

Fusionner les capacités utiles avant de retirer un écran. Un libellé similaire ou un nom de fichier ne prouve pas un doublon fonctionnel. L'absence d'un lien dans le menu ne prouve pas non plus qu'un composant ou une API peut être supprimé.

## Constats confirmés dans le code

### Deux écrans Mes stations : premier lot recommandé

Sources : `src/components/stations/stations-tab.tsx`, `station-register-view.tsx`, `station-detail-dialog.tsx`, `station-form-dialog.tsx` et `src/components/portal/portal-stations.tsx`.

Les deux écrans lisent `/api/stations?brand=…` et modifient les mêmes stations via `/api/stations/[id]`.

| Capacité | Pilote Lagune / StationsTab | Ancien PortalStations | Destination proposée |
|---|---|---|---|
| Liste, recherche, gouvernorat | Oui | Oui | Un seul état de recherche et de filtres |
| Lecture de tout le réseau | Pagination de l'API suivie | Limite de 400 stations | Conserver le chargement intégral du pilote |
| Tri, pagination, sélection et exports | Oui | DataViews pour une partie des vues | Une logique commune, indépendante du mode d'affichage |
| Comparateur de stations | Oui | Pas de comparateur équivalent dans ce composant | Conserver le comparateur du pilote |
| Fiche détaillée, avis, historique, voisinage | Oui | Éditeur de gestion principalement | Conserver la fiche détaillée et un éditeur commun |
| Tableau / cartes / regroupement par gouvernorat | Tableau bureau, fiches mobile | Trois représentations explicites via DataViews | Ajouter des vues bureau à la même liste filtrée |
| Complétude | Pas de colonne dédiée | Quatre critères, poids de 25 % | Récupérer le calcul avec ses critères visibles, sans le présenter comme un score de fiabilité |
| Création, coordonnées GPS, trafic | Éditeur commun existant | Édition plus limitée | Conserver les champs utiles du pilote |
| Horaires et services | Oui | Oui | Un seul formulaire |
| Photo | Lecture dans la fiche | URL modifiable et choix parmi quatre images | Reprendre l'édition de photo avec source explicite ; ne pas qualifier une image générique d'officielle |
| Fermeture | Statut disponible dans l'éditeur | Action dédiée avec confirmation et PATCH | Conserver une commande de fermeture explicite et tracée ; aucune suppression physique |

Points à corriger pendant cette fusion :

- Le bouton « Photo officielle » de l'ancien éditeur fait simplement défiler `PHOTO_POOL`, une liste de quatre images. Il ne prouve ni la provenance ni l'authenticité d'une photo.
- L'ancien éditeur annonce une soumission suivie d'une validation avant publication. Le PATCH inspecté met directement la station à jour et écrit l'historique ; aucun état d'attente ou arbitrage n'est visible dans ce chemin. La future validation doit être spécifiée puis implémentée, et les messages doivent décrire le comportement effectif.
- La règle de complétude (photo, trois services, adresse, vérification de moins de douze mois) est une règle existante à présenter et à discuter ; elle ne certifie pas l'exactitude des données.

### Autres recouvrements à traiter

| Ensemble | Sources principales | Décision proposée |
|---|---|---|
| Deux tableaux de bord du tenant | `dashboard/dashboard-tab.tsx`, `portal/portal-dashboard.tsx` | Une entrée Tableau de bord ; conserver la lecture territoriale et la qualité/activité des données dans des vues adaptées aux responsabilités |
| Veille, concurrence et missions | `veille/veille-tab.tsx`, `competition/competition-tab.tsx`, `portal/portal-terrain.tsx` | Clarifier les frontières : événements du marché, analyse concurrentielle, exécution des visites. Relier leurs dossiers plutôt que confondre les fonctions |
| Implantation et Radar | `implantation/implantation-tab.tsx`, `radar/radar-module.tsx` | Poursuivre la consolidation déjà annoncée dans le code ; vérifier les outils et anciens liens avant retrait |
| Promotions et intégrations réunies | `portal/portal-view.tsx`, `portal/portal-promotions.tsx`, `portal/portal-api.tsx` | Séparer Marketing et Administration. Les promotions actuelles utilisent un état local ; la persistance n'est pas acquise |
| Rapports et exports | `reports/reports-tab.tsx` et rapports internes des modules | Un accès transversal aux rapports ; conserver les exports contextualisés et réutiliser leurs moteurs lorsqu'ils sont réellement communs |
| Média / Hubs / Radar du tenant et du super-admin | Entrées de `app-sidebar.tsx`, composants de chaque domaine | Préserver les vues d'administration et d'exploitation distinctes ; mutualiser les composants et services pertinents |
| Anciens composants non reliés au menu | Notamment anciens inventaires/simulations Média, répertoires historiques | Audit de références, imports dynamiques, API et liens avant suppression ; pas de purge sur la seule base du nom |

Le bandeau Shadow Market contient aussi une valeur de 40 % écrite en dur. Elle n'a pas été vérifiée et ne doit pas être traitée comme un indicateur calculé ou une donnée validée. Sa source et son statut devront être clarifiés dans le chantier de qualité des informations.

## Arborescence cible proposée

Six groupes thématiques, avec un niveau d'entrées de modules dans la sidebar. Les sous-sections d'un module vivent dans sa page, sous forme d'onglets ou de filtres. Les éléments indiqués « à construire » ne doivent pas apparaître comme des commandes fonctionnelles avant leur réalisation.

```text
ESPACE ENSEIGNE
│
├── Pilotage
│   ├── Tableau de bord
│   ├── Alertes et suivi [actions à construire]
│   ├── Rapports
│   ├── Calculateurs
│   └── Démographie [selon accès]
│
├── Réseau et expérience client
│   ├── Mes stations [tableau, cartes, gouvernorats et carte dans la page]
│   ├── Concurrence
│   ├── Prix et marges
│   └── Avis et qualité
│
├── Territoires et développement
│   ├── Opportunity Radar [opportunité → étude → décision]
│   ├── Shadow Market [sections internes au module]
│   └── Mobility Hub Operations
│
├── Opérations terrain
│   ├── Missions et visites
│   └── Espace agent
│
├── Marketing et communication
│   ├── Média urbain et campagnes
│   └── Promotions [persistance à finaliser]
│
└── Administration du tenant
    ├── Matrice et accès [à spécifier / construire]
    ├── Utilisateurs et équipes [fonctions à inventorier / raccorder]
    ├── Données et intégrations API
    ├── Journal d'activité [à consolider]
    └── Paramètres de l'enseigne
```

Les calculateurs propres à l'implantation pourront rejoindre Radar après vérification de leurs fonctions. Les outils transversaux conservent un accès explicite ; le nettoyage ne doit pas les faire disparaître.

La **Super-administration BLACK BARIL** reste un espace distinct : tenants, contrats, offres, factures, référentiels nationaux, administration de l'inventaire Média et supervision plateforme. L'application automobiliste constitue aussi une interface distincte.

Attention : les groupes et verrous actuels de la sidebar ne constituent pas une preuve d'isolation des données. Le placement d'une entrée dans ce plan ne définit pas encore les droits. La Matrice et les vérifications côté serveur doivent fixer les accès effectifs ; aucun privilège ne sera élargi par un simple déplacement de menu.

## Ordre de travail

1. **Fusion Stations.** Inventaire de champs et commandes, enrichissement du pilote, remplacement de l'ancien point d'entrée par la vue commune, conservation des anciens chemins de navigation. Retrait du composant ancien seulement après recette et contrôle des références.
2. **Menu et navigation.** Appliquer les groupes approuvés, éliminer les doubles entrées et transférer les sous-sections vers les pages avant de retirer leurs liens. Conserver les anciens liens via correspondances. Préserver les restrictions existantes en attendant leur audit.
3. **Profils, Matrice et cycle de vie.** Définir modules/actions/périmètres et étapes de collecte, vérification, validation, publication et correction. Confronter ces règles aux API et à l'historique effectif.
4. **Pilotage unique.** Composer la synthèse de direction et les vues opérationnelles à partir des données et capacités qualifiées. Étendre Lagune sur cette structure stabilisée.
5. **Nettoyage technique progressif.** Retirer les doublons effectivement remplacés, réduire la dette TypeScript et exécuter les recettes pertinentes à chaque lot.

## Critères du lot Fusion Stations

- Une seule entrée Mes stations dans le menu cible et une seule logique de lecture/édition des fiches.
- Aucune capacité utile abandonnée ; chaque fonction de l'ancien écran a une destination ou un statut explicite.
- Les changements de vue conservent la recherche, les filtres et la sélection.
- Complétude explicable, provenance des photos explicite, messages de sauvegarde conformes au serveur.
- Fermeture confirmée et historique conservé ; aucun effacement de station.
- Rôle, tenant et périmètre vérifiés ; absence d'accès élargi involontairement.
- Recette du réseau complet, des vues, du comparateur, des exports et des formulaires ; contrôles ciblés et revue bureau/mobile.
- Les droits et fonctions qui ne sont pas encore réalisés restent documentés comme tels.

## Portée de ce document

Inspection de code et proposition d'organisation. Aucune fusion, suppression de fichier applicatif, modification de menu, d'API ou de permissions n'a été effectuée pour préparer ce document. Les comportements décrits comme présents dans le code ne sont pas tous validés par un nouveau test navigateur ; la recette précédente du pilote Lagune reste distincte.

## Mise en œuvre du 17 octobre 2026

L’utilisateur a validé cette arborescence, les groupes en accordéon et les volets internes en onglets. La navigation et la fusion Stations sont appliquées. Les trois périmètres (enseigne, national, concurrents) utilisent le référentiel commun. Voir [la note de réalisation et de recette](BLACK-BARIL-NAVIGATION-RECETTE.md) pour le détail des capacités conservées, les contrôles, les limites et le prochain lot Matrice.
