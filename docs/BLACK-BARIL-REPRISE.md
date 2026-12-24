# BLACK BARIL — état de reprise

## Comparateur allégé — 24 octobre 2026

Comparateur repris pour deux à six stations, grand modal, trois vues (Synthèse, Services, Sources et qualité), services paginés et écarts Oui/Non documentés, actions fiche/carte/retrait, PDF complet paysage protégé par la Matrice et chargé depuis le périmètre serveur du tenant. Palette sombre propre au modal, conservation de l'échelle ordinateur. Les données manquantes restent explicites, sans classement artificiel. Voir [Comparateur](BLACK-BARIL-COMPARATEUR.md) pour le fonctionnement et les contrôles.

## Accueil allégé — 24 octobre 2026

Nouvel accueil opérationnel : huit comptes prédéfinis du serveur, logos, rôles, filtre par enseigne/administration et connexion en un clic ; formulaire classique dans un accès distinct. En-tête compact, panneau bleu pétrole et réseau SVG décoratif, palette sombre bleu nuit, adaptation mobile. Suppression du `LoginScreen` simulé inutilisé, conservation d'`AuthSplash`. Authentification réelle, session, Matrice et défi 2FA conservés. Chargement des comptes avec relance et bascule sur formulaire quand aucun compte n'est publié.

Chrome vérifié : ordinateur, mobile, sombre, filtrage et connexion express réelle ; cas d'erreur/relance et écran 2FA testés par réponses simulées sans modifier les comptes. TypeScript ciblé (3 sources) et ESLint réussis. Voir [Accueil et connexion](BLACK-BARIL-ACCUEIL.md), rapports et aperçus dans `local-recovery/entry-2026-10-24/`. Les sessions ouvertes restent ouvertes ; se déconnecter pour voir l'accueil.

## Catalogue harmonisé activé — 24 octobre 2026

À la demande explicite de l'utilisateur, **les 759 fiches du catalogue précédent ont été supprimées et remplacées par les 809 fiches retenues dans `stations_tunisie_harmonisees.xlsx`**. Ne pas relancer les anciens scripts de remplacement ni les seeds. Les identifiants du nouveau fichier sont conservés dans `Station.code` et préfixés `catalog-` pour la clé interne. Aucun rapprochement supplémentaire ni fusion des coordonnées partagées n'a été effectué.

Le fichier livré contient 813 lignes et 79 champs, feuille `Stations`, plage `A1:CA814`. Contrôle x=longitude / y=latitude : 3 coordonnées manquantes/incomplètes (AGIL_74, OLA_9, STAROIL_SITE_012) et 1 point hors contour terrestre tunisien (SHELL_10127461, SOUSSE ERRIADH, environ 11,8 km du contour). Ces quatre fiches sont exclues du catalogue actif et conservées dans le relevé de correction, sans position inventée. Aucune coordonnée de la version livrée ne pointe en Somalie/Éthiopie avec les axes correctement interprétés.

Contour de contrôle : geoBoundaries `TUN-ADM0-74400859`, ODbL 1.0, année représentée 2017, SHA-256 `558c96e0f5e42b8603d9e2a06b9d7ab2ed24ea202428988907658882011093a8`, métadonnées https://www.geoboundaries.org/api/current/gbOpen/TUN/ADM0/. Contrôle de cohérence cartographique, pas certification du terrain ou d'une frontière légale. Le GeoJSON complet est conservé dans le dossier de suivi.

Répartition active : Agil 207, OLA 174, Shell 167, StarOil 111, TotalEnergies 150. États déclarés : 428 ACTIVE et 381 UNKNOWN. Les 111 coordonnées marquées « Approximation ville » ou « Rapprochement cartographique » sont conservées avec leur qualité d'origine visible dans la fiche, sans certification GPS. Les 79 champs originaux, y compris téléphone, carburants et références amont, sont conservés dans la provenance `StationHistory.SOURCE_IMPORT`. Les champs compatibles sont intégrés aux fiches (identité, territoire, adresse, coordonnées, statut déclaré, horaires et services). Les localités ne sont pas assimilées à des délégations.

Services : les mentions Oui/Non sont distinguées des blancs via `source.serviceKnowledge`, utilisé dans les comparaisons. Ajout des libellés nécessaires aux filtres et fiches. Routes : conservation des références fournies (76 références distinctes), prise en charge MC/RC/N/P/C en plus de A/RN/GP, sans conversion arbitraire entre nomenclatures. Les références communes complètent la liste par défaut, les configurations privées existantes restent prioritaires. Aucun trafic, avis, catégorie ni date de vérification terrain n'est fabriqué.

Livraison enregistrée au 24/10/2026. Original intact et archive SHA-256 dans `local-recovery/deliveries/2026-10-24-harmonized-stations/`. Excel remis : `outputs/stations-2026-10-24/stations_a_corriger_2026-10-24.xlsx`, onglet de correction avec coordonnées corrigées à saisir et onglet contenant les 79 champs originaux des quatre fiches, vérifiés après export/réimport.

Sauvegarde complète et restauration testées sur `black_baril_restore_harmonized_20261024_v1`, puis remplacement transactionnel sur `black_baril`. Comptes, enseignes, Matrice, audit immuable et autres entrées de catalogue privé vérifiés inchangés pendant l'opération. Les anciennes personnalisations station/évaluations sont retirées du catalogue remplacé ; aucune réattribution automatique à une nouvelle fiche. Dossier de suivi : `local-recovery/harmonized-2026-10-24/`, notamment `baseline.json`, `geography-report.json`, `prepared.json`, `rejected.json`, `applied-qa.json`, `applied-live.json` et `live-check.json`. Scripts : `tooling/prepare-harmonized-stations.mjs`, `tooling/replace-harmonized-catalog.mjs`, `tooling/check-harmonized-catalog.cjs`.

Validation : 5 tests du nouveau catalogue et 15 tests statistiques/PDF réussis ; TypeScript ciblé sur 10 sources modifiées sans diagnostic, ESLint ciblé réussi. API du site contrôlée pour Agil et StarOil : 809 fiches, identifiants et source exclusivement nouveaux, proximités PostGIS et profils Matrice conservés. Recette Chrome Tableau/Carte/Statistiques réussie sans erreur JavaScript, avec captures dans le dossier de suivi (`browser-check.json`, `live-map.png`). Excel rendu visuellement sur les deux onglets et valeurs originales vérifiées après réimport. Les contrôles globaux de tout le projet ne sont pas couverts par ce bloc.

## Réseau réel activé — 23 octobre 2026

Le remplacement autorisé est appliqué à `black_baril` : **1 860 stations fictives retirées et 759 fiches réelles géolocalisées intégrées**. Ne plus exécuter les anciens seeds stations : ils recréeraient les données de démonstration. Les avis, services, historiques de fiche et trois personnalisations/évaluations attachés aux anciennes stations ont été retirés ; les comptes, enseignes, droits de la Matrice, configurations et audits immuables sont conservés. Les rapports figés sur les anciens identifiants ne sont pas réattribués aux nouvelles stations.

Sources : 654 lignes OSM (`ss pilote.xlsx`), 208 Agil (`agilstations2025.csv`), 167 Shell (`shell.txt`). Les deux derniers fichiers sont déclarés par l'utilisateur issus de `catalog.data.gov.tn`, datés du 11/03/2025 ; la ressource précise n'a pas été vérifiée indépendamment. Livraison le 23/10/2026. Consolidation de 269 correspondances réciproques et uniques de même enseigne à moins de 50 m, avec conservation des deux sources. Une ligne Agil aux coordonnées 0,0 est conservée en quarantaine, hors catalogue cartographique. 63 paires proches restantes sont signalées pour contrôle, sans fusion arbitraire ; 759 représente un nombre de fiches provisoires, pas un total national validé.

Répartition : Agil 245, Shell 198, OLA 134, TotalEnergies 133, StarOil 49. Les localités sources ne sont pas assimilées à des délégations. Les gouvernorats non reconnus restent vides, leur valeur brute est conservée. Les seules mentions positives « Oui » de services/24h du fichier Agil sont intégrées ; les blancs ne prouvent pas une absence. Aucun trafic, note client, catégorie ou état d'exploitation n'est inventé.

Provenance conservée en `StationHistory.field=SOURCE_IMPORT`, exploitée par le DTO et les vues : état `UNKNOWN`, champs inconnus explicites dans `source.unknownFields`, dates de vérification non renseignées. Le schéma historique conserve ses sentinelles techniques (trafic 0, horaires false, date epoch) : ces valeurs ne constituent pas des observations et ne doivent jamais être interprétées sans les métadonnées. Les personnalisations tenant retirent uniquement les indicateurs inconnus des champs qu'elles renseignent. Les exports comprennent fichier/ligne/dates de livraison et de source. La comparaison des réseaux suspend les taux non documentés ; le comparateur ne désigne pas de meilleur profil sur une base incomplète. La mesure de service exprime les mentions documentées, pas une absence vérifiée.

Sauvegarde complète avant opération, restauration et remplacement vérifiés sur `black_baril_restore_real_20261023_v1`, puis transaction en base principale. PostGIS : 759 positions générées. Résultats et chemin de sauvegarde dans `local-recovery/real-stations-2026-10-23/` (`baseline.json`, `applied-qa.json`, `applied-live.json`, `preparation-report.json`, `quarantine.json`). Ne pas supprimer la sauvegarde avant validation métier. Préparation et remplacement : `tooling/prepare-real-stations.mjs`, `tooling/replace-demo-stations.mjs` (refus d'une seconde exécution sur un catalogue réel).

Validation code : 15 tests statistiques/PDF et 3 tests liés aux données réelles réussis ; TypeScript ciblé sur 20 fichiers modifiés sans diagnostic et ESLint ciblé réussi. Le contrôle TypeScript global a été interrompu pour limiter sa charge : ne pas le présenter comme réussi. Recette API sur le site principal réussie pour Agil et StarOil : 759 fiches, métadonnées de source, aucune fausse vérification ou ancien avis, détail et six proximités PostGIS, Matrice et export CSV avec dates/provenance. Recette Chrome réussie pour Tableau et Statistiques/comparaison des cinq marques, sans erreur JavaScript ; captures et rapports `live-check.json` / `browser-check.json` dans le même dossier de suivi. L'activité inconnue doit apparaître non calculable, jamais comme un taux réel de 0 %.

## Livraison de données — 23 octobre 2026

Quatre fichiers Excel de points de vente reçus : Aziza, Carrefour, MG et Monoprix. Date de livraison enregistrée au **23/10/2026**, distincte des dates de collecte et de vérification terrain. Originaux intacts ; copies archivées et vérifiées par SHA-256 dans `local-recovery/deliveries/2026-10-23-retail/`, avec manifeste. Aucun import ni modification de classeur. Voir [Registre des livraisons](BLACK-BARIL-LIVRAISONS-DONNEES.md).

## Dernière évolution — comparaisons d’enseignes et filtres en accordéons

Comparaison du tenant aux concurrents réunis, des cinq enseignes, ou de deux à cinq enseignes choisies dans le référentiel existant. Choix de la référence, effectifs, taux descriptifs d’activité et de mention de services, fiches classées et axes renseignés ; écarts en points de pourcentage. Les taux des concurrents réunis utilisent leurs stations, sans moyenne non pondérée des marques. Les lignes vides portent des taux non calculables. Aucun classement de performance ni estimation de parts de marché des ventes.

Les filtres de Statistiques sont regroupés dans quatre accordéons du panneau rétractable, partagés avec les vues Tableau/Carte. Les critères actifs restent visibles et effaçables. Comparaisons enregistrées dans les analyses et rapports, page comparative dans le PDF, anciens documents compatibles. Les captures restent contrôlées par la Matrice, figées à finalisation et personnelles au tenant/utilisateur. Voir [Statistiques](BLACK-BARIL-STATISTIQUES.md).

Quinze tests du moteur/PDF réussis ; TypeScript ciblé sur douze sources sans diagnostic et ESLint. Recette API sur copie réussie : sélection de deux enseignes, calculs et écarts concordants, enseigne inconnue refusée, PDF comparatif. Recette Chrome réussie : trois modes, référence, sélection libre, filtre Sfax partagé, accordéons et étiquettes persistantes, rechargement d’analyse, rapport comparatif/PDF, autres graphiques et plein écran commun. Aucun plantage JavaScript ni API 500 pendant ce parcours. Rapports locaux `statistics-api.json` et `statistics-comparison-browser.json` dans `local-recovery`.

Site normal relancé sur 3001 ; contrôle final réussi sur `black_baril` : quatre accordéons, cinq enseignes comparées, hauteur du champ de recherche corrigée et aucune erreur JavaScript. Le socle contient toujours 1 860 stations ; ce contrôle final n’écrit pas dans le catalogue. Rapport `local-recovery/statistics-live.json`. La copie de recette sur 3002 est arrêtée. Le propriétaire indique avoir lui-même corrigé ses JSON de magasins : aucun audit, import ou déplacement de ces points n’a été effectué dans ce bloc.

## Dernier point — 22 octobre 2026, module Statistiques développé

L’onglet n’est plus un emplacement vide : panneau d’analyse rétractable, huit dimensions, croisements guidés, comptage/parts/couverture, barres/empilés/anneau/matrice, indicateurs et tableau associé. Les filtres sont communs aux trois vues et l’analyse porte sur tout le périmètre autorisé. Les analyses enregistrées se rejouent ; les rapports suivent Initial → Brouillon → Finalisé → Archivé, avec captures serveur, contrôle de version, historique et révisions liées. Bibliothèque personnelle isolée par tenant/utilisateur ; PDF paysage contrôlé par la Matrice. Aucun envoi email ou WhatsApp. Voir [Statistiques](BLACK-BARIL-STATISTIQUES.md).

Le plein écran est maintenant commun à Tableau, Carte et Statistiques et reste actif lors du passage entre ces vues. Les filtres et menus restent accessibles ; la sortie restaure le menu latéral. La carte conserve ses autres fonctions et ajuste sa hauteur. Aucune migration ni modification du catalogue de travail par les essais. Les données actuelles restent des données de démonstration.

Dix tests du moteur et du PDF, TypeScript ciblé et ESLint réussis. Recettes API et Chrome sur la copie PostgreSQL distincte réussies, comprenant isolation, droits, concurrence, gel des rapports, PDF, représentations et plein écran à 1440 et 1366 pixels. Rapports locaux : `local-recovery/statistics-api.json` et `statistics-browser.json`, captures `statistics-*`. PDF de recette rendus avec Windows et contrôlés aussi dans Chrome. Ces contrôles ciblés ne valent pas qualification globale du SaaS en production.

Serveur normal relancé sur `http://localhost:3001`. Contrôle final réel réussi : base `black_baril`, 1 860 stations de socle, onglet Statistiques affiché sans erreur JavaScript, aucune écriture de catalogue pendant ce dernier contrôle. Rapport `local-recovery/statistics-live.json` et capture `statistics-live-1440.png`. Le serveur de recette sur 3002 est arrêté.

## Point antérieur — 22 octobre 2026, identité et onglet Statistiques

Titre navigateur et métadonnées remplacés par « BLACK BARIL — Intelligence réseau & terrain », identité Open Graph, favicon monogramme et écrans de connexion/chargement actualisés ; message de déconnexion et libellé QR alignés. Les identifiants techniques et les comptes existants sont conservés. Dans Mes stations, troisième onglet Statistiques ajouté avec un état « Module en préparation », thèmes prévus et deux actions fonctionnelles vers Tableau et Carte. Aucune analyse ni série chiffrée fictive ajoutée. Filtres et sélection conservés entre les vues ; navigation clavier à trois onglets et sortie du plein écran vers Statistiques vérifiées.

ESLint réussi. Recette Chrome réussie : `local-recovery/identity-statistics-browser.json`, capture `black-baril-statistics-placeholder.png`. Nouveau titre et identité de connexion vérifiés, sans erreur JavaScript pendant le parcours. Serveur local relancé sur 3001. L'onglet Statistiques est un point d'entrée visuel en attente du futur module analytique.

## Point antérieur — 22 octobre 2026, bloc cartographique

Bloc validé par le propriétaire et réalisé : repères en goutte avec identité de chaque enseigne, console accolée rétractable, plein écran avec navigation repliée en rail et restauration de l'état initial, liaisons bleues/rouges en pointillés animés autour du point choisi, titre compact et tableau à en-tête pétrole/blanc. Les voisins reliés sont dégroupés et les autres stations restent regroupées selon le zoom. Au maximum 80 liaisons les plus proches, limite explicitée ; sélection par rayon sur l'ensemble des résultats filtrés. Animation désactivable et préférence de réduction des mouvements respectée. Aucun import ni modification de fiche. Voir [Cartographie](BLACK-BARIL-CARTOGRAPHIE.md), qui conserve aussi les décisions différées.

TypeScript ciblé et ESLint réussis. Recette finale Chrome à 1440 et 1366 pixels : les cinq marques décodées, console et commandes, filtres utilisables en plein écran, hauteur restante occupée, restauration après sortie et changement d'onglet. Aucun plantage JavaScript ni API 500 sur ce dernier parcours. Rapport `local-recovery/cartography-browser.json`, captures `cartography-*`. Serveur local lancé sur 3001. Une précédente recette a relevé un P1001 temporaire sur les notifications ; non reproduit au dernier passage, sans prétendre avoir corrigé l'instabilité du poste ou de PostgreSQL. Première compilation encore lente. Les coordonnées de démonstration attendent toujours le fichier terrain.

## Point antérieur — 21 octobre 2026, thème Riviera

À la demande du propriétaire, nouvelle palette plus vive intégrée comme thème `riviera` dans next-themes, avec bouton de sélection directement dans la top bar. Nouveau défaut uniquement pour un navigateur sans préférence ; les choix déjà enregistrés sont préservés. L'ancien thème reste sélectionnable. Voir [Palette Riviera](BLACK-BARIL-RIVIERA.md). La variante couvre la navigation, les surfaces, le registre, les cartes, les fenêtres et les jetons communs, sans changement métier ou de dimensions. Recette navigateur réussie sur 3001 : sélection, persistance, fenêtres, tableau/fiches/carte et quatre couples de contraste supérieurs à 4,5:1. Rapport `local-recovery/riviera-browser.json` et captures `riviera-*`. Planche SVG servie sous `/images/brands/black-baril-riviera-palette.svg`. Le serveur local est relancé ; mémoire du poste très contrainte pendant les contrôles, ne pas présenter la variante comme une correction de performances.

## Point antérieur — 21 octobre 2026, STRATA et PostGIS livrés

La nouvelle référence est [Mes stations STRATA](BLACK-BARIL-STATIONS-STRATA.md). Les onglets Tableau / Carte sont désormais sous le titre, avec dix filtres partagés sur deux lignes. Tableau dépliable, fiches sans photos par quatre, fenêtre de consultation commune, éditeur unifié et référentiel routier privé sont intégrés. PostGIS 3.6.2 est activé, migration appliquée et restauration vérifiée sur une copie distincte. Les anciennes mentions ci-dessous indiquant PostGIS absent décrivent l'état antérieur.

Recette navigateur réussie sur la copie : filtres, plein écran, édition des horaires et du formulaire, quatre cartes par ligne, consultation et droits de lecture seule ; aucune erreur JavaScript ou API 500. Le contrôle a corrigé les contraintes HTML empêchant de conserver un trafic exact, un GPS précis ou une ancienne photo locale, ainsi que le dimensionnement des logos dans Leaflet. TypeScript ciblé : 22 sources sans diagnostic ; ESLint réussi. Le serveur de recette est arrêté et l'application réelle fonctionne sur `http://localhost:3001`. Contrôle final sans sauvegarde de données métier : 1 860 stations, PostGIS 3.6.2, absence de fixtures de recette, rendu des filtres et fenêtres, formulaire nativement valide et étoile Staroil effectivement décodée. Rapports `station-evolution-browser.json` et `station-main-runtime.json` dans `local-recovery`. La compilation de développement reste lente ; aucun gain global de performance ni validation de production n'est revendiqué.

## Point antérieur — 21 octobre 2026, Mes stations et carte du réseau

Première refonte de structure réalisée et vérifiée sur `http://localhost:3001` : suppression des onglets supérieurs et du cadre arrondi autour du tableau, surface continue sur toute la largeur, synthèse repliable, périmètre et commande Tableau / Carte dans la barre de travail. Le même composant `StationsTab` conserve désormais le catalogue, les filtres (recherche, périmètre, statut, gouvernorat, catégorie et service) et la sélection entre les deux représentations. Les présentations Liste / Fiches / Par gouvernorat restent disponibles côté tableau. Les données, droits serveur et exports existants sont conservés.

La carte utilise le fond réel existant, sans bordure, avec un fond clair automatique en mode jour et des couches supplémentaires désactivées au départ mais accessibles. Logos d’enseigne, regroupements chiffrés adaptés au zoom, rendu limité aux repères visibles, fiche contextuelle compacte et console rétractable. Rayon géographique de 500 m à 20 km autour d’une station ; sélection multiple des stations du résultat filtré comprises dans le rayon et jusqu’à six voisins affichés. Le plein écran porte sur la racine de l’application pour garder navigation, filtres et menus. Il ne s’agit pas encore d’isochrones routières.

Ancien cache global des couches routes/projets/territoires/services retiré : rechargement à chaque montage de la carte pour ne pas réutiliser les couches d’un précédent espace tenant, avec annulation logique du résultat au démontage. Aucune migration ni modification de données métier n’a été effectuée pendant cette refonte.

Validation : TypeScript ciblé sur sept sources sans diagnostic ; ESLint des sources modifiées réussi ; recette Chrome à 1440 × 1000 et 1366 × 768, dont plein écran et menus, sélection de onze stations dans le rayon d’essai, conservation des filtres et de la sélection, état vide, un seul chargement du catalogue et deux chargements des couches de projets lors de deux ouvertures. Aucune erreur JavaScript ni réponse API 500 pendant ce parcours. Rapport `local-recovery/network-workspace-browser.json`, captures `network-table-*`, `network-map-*` et `network-map-fullscreen.png`. Scripts locaux de vérification dans `local-tools/`. Le dernier blocage d’approbation lié au quota a été dépassé lors de la reprise ; les contrôles navigateur ont effectivement été exécutés.

Périmètre restant explicite : PostGIS n’est ni activé dans `black_baril` ni disponible dans les extensions proposées par l’installation serveur vérifiée. Son installation et intégration, les temps de trajet et les POI externes sourcés restent à réaliser. Le Mission Builder est différé à la demande du propriétaire : discuter responsable / chef de secteur / agent de district et autres responsabilités avant développement. Conserver le principe d’une bibliothèque de formulaires avec éditeur simple, sans construire un FSM complexe. Voir aussi [Analyse STRATA](BLACK-BARIL-STRATA-ANALYSE.md).

## Dernier point — 21 octobre 2026, PostgreSQL

La référence actuelle est [Migration PostgreSQL](BLACK-BARIL-POSTGRESQL.md). La base active est `black_baril` sur PostgreSQL 18.6. Les 71 tables et leurs empreintes ont été conservées ; les 1 860 stations, les identifiants, comptes, Matrice, personnalisations et historiques sont préservés. L'ancienne copie SQLite reste archivée. La restauration complète dans une nouvelle base et les tests de Matrice, d'isolation, d'héritage, d'exports, de médias, de journal et de sauvegarde HTTP ont réussi sur la copie distincte. La base réelle a été contrôlée sans données de recette.

Les URL locales utilisent des comptes applicatif et propriétaire séparés, jamais le superutilisateur dans l'application. Les sauvegardes et la supervision ciblent PostgreSQL. Le port de développement par défaut et la tâche VS Code sont maintenant fixés à 3001. L'attente d'authentification mentionnée dans les entrées précédentes est résolue ; ne pas reprendre une migration à zéro ni demander à nouveau les identifiants.

Les vraies connexions sont uniquement dans `.env.local`, ignoré par Git. `.env` étant déjà versionné, il ne contient que des URL d'exemple avec `CHANGE_ME`. Le lanceur `tooling/run-local.mjs` utilise Node et charge ces paramètres privés pour Next et Prisma sans remplacer une connexion de recette explicitement fournie. Génération Prisma et état des migrations vérifiés, y compris la priorité de la base de recette. TypeScript ciblé : quatre sources sans diagnostic ; ESLint rejoué avec succès sous Node ; recette navigateur PostgreSQL réussie. La compilation initiale est encore lente sur ce poste ; ne pas annoncer un gain de performance global ni une validation de production.

Remise en service finale vérifiée après ce dernier lanceur : HTTP 200 sur `http://localhost:3001`, connexion Agil, 1 860 stations, cinq enseignes, profils comparés par identifiants à la sauvegarde (huit profils Agil actuels, à préserver). Le serveur de recette 3002 est arrêté. Rapports `postgresql-runtime.json` et `postgresql-browser.json` dans `local-recovery`. Prochaine étape : revue métier puis perfectionnement visuel de Mes stations avec le propriétaire ; ne pas relancer les imports ou les migrations de transfert déjà accomplis.

## Dernier point — 20 octobre 2026, données et performances

Référence actuelle : [Données et performances](BLACK-BARIL-DONNEES-PERFORMANCES.md). Les 1 125 stations indépendantes de démonstration sont retirées après sauvegarde ; les 1 860 stations des cinq enseignes, les personnalisations, comptes, Matrice et historiques tenant sont conservés et comparés à la copie préalable. L'espace enseigne charge ses modules à la demande et le tableau actuel utilise une requête de catalogue. Recette navigateur finale réussie et serveur local relancé sur le port 3001. La lourdeur n'est pas déclarée intégralement résolue : compilation en développement et forte pression mémoire du poste sont constatées.

PostgreSQL 18 est disponible sur 5432, mais refuse la connexion du compte confirmé. Aucun changement de fournisseur Prisma, de configuration de connexion, de mot de passe ou de règle d'authentification n'a été appliqué. Test pgAdmin demandé au propriétaire ; migration puis revue métier et perfectionnement visuel de Mes stations à suivre. Un contrôle TypeScript élargi a épuisé la mémoire : ne pas prétendre à une validation globale du dépôt.

Dernière mise à jour : 17 octobre 2026.

## Décisions du propriétaire du produit

- Nouveau nom : **BLACK BARIL**.
- Produit : intelligence territoriale et opérationnelle des réseaux de carburant en Tunisie.
- Chaque enseigne dispose d'un espace tenant ; les directions et leurs collaborateurs doivent avoir des périmètres explicites.
- La future **Matrice** gérera modules, actions et périmètres de données. Les rôles et le cycle de validation des informations restent à formaliser avec le propriétaire du produit.
- Le module Média couvre les faces urbaines documentées. Prix et périodes sont des hypothèses libres de simulation ; aucune disponibilité commerciale ne doit être prétendue.
- Collaboration : décisions métier discutées ensemble, hypothèses identifiables, vérifications réelles avant de déclarer une fonction terminée. Un seul pilote technique ; aucune délégation à d'autres agents.
- Direction graphique retenue : **Lagune cuivrée**, inspirée de `design-reference/` et de `prototype.mp4`.
- Écran pilote approuvé : **Mes stations du groupe Réseau**, correspondant à `src/components/stations/stations-tab.tsx`. Il existe aussi un ancien écran de fiches dans le Portail ; il ne fait pas partie de cette tranche.

## Tranche graphique en cours

- Tokens, typographie et composants visuels dans `src/styles/black-baril-lagune.css`.
- CSS importé explicitement dans `src/app/layout.tsx`. L'import imbriqué dans globals.css n'avait pas produit les règles attendues dans la première capture ; cette capture n'était pas un résultat validé.
- Le thème est limité au pilote via `.bb-lagune`. La navigation existante reste utilisée. Les portails Radix reprennent les tokens seulement quand le pilote est monté.
- Typographie Manrope intégrée localement, avec licence SIL OFL dans `public/fonts/`.
- Présentation séparée dans `station-register-view.tsx` : synthèse du réseau, onglets soulignés, tableau carbone, filtres, sélection multiple, pagination et fiches compactes sur mobile.
- Fiche station existante présentée en drawer depuis le pilote ; les autres usages conservent le dialog standard.
- Sélection multiple pour export CSV ; comparaison selon la limite existante du comparateur (deux à quatre stations).
- Le chargement suit la pagination de l'API existante au lieu de tronquer le réseau aux 400 premières stations.
- Aucune modification d'endpoint, de politique d'autorisation, de schéma ou de migration dans cette tranche. Les autorisations historiques des API restent un chantier séparé.

## Démarrage sur ce poste

Le port 3000 appartient à une autre application. Depuis le dossier du projet :

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tooling/windows.ps1 dev -Port 3001
```

Accès au pilote après connexion :
`http://localhost:3001/#mode=portail&espace=observatoire&tab=stations`.

## Vérifications et artefacts

- ESLint ciblé : neuf fichiers TS/TSX du pilote contrôlés après les corrections finales, zéro erreur (code de sortie 0).
- TypeScript ciblé : contrôles syntaxiques et sémantiques des neuf fichiers du pilote, zéro diagnostic. Journal : `local-recovery/lagune-types-targeted.log`. Ce résultat ne valide pas les autres fichiers du dépôt.
- Contrôle TypeScript global : interrompu ; un journal vide ne signifie pas un contrôle réussi. La dette initiale est documentée dans le journal de reprise précédent.
- Test navigateur : script local `local-tools/visual-qa/check-lagune.cjs`, lancé avec Chrome installé et un compte de démonstration via la route normale de connexion. Aucun enregistrement de fiche station dans ce test. Les connexions peuvent ajouter des événements d'audit d'authentification.
- Recette finale : `local-recovery/lagune-qa-results.json` contient `ok: true`. Connexion, chargement de tout le réseau (1 230 stations Agil dans cette base), recherche, état vide, tri, filtres, sélection, comparaison, export CSV de sélection, pagination, ouverture du formulaire sans enregistrement, drawer et retour du focus vérifiés. Erreur réseau simulée puis récupération via Réessayer vérifiées. Zéro erreur JavaScript détectée dans ce parcours.
- Captures inspectées à 1440 px et 390 px : `black-baril-stations-1440.png`, `black-baril-stations-390.png`, `black-baril-stations-mobile-liste.png`, `black-baril-fiche-1440.png`, `black-baril-fiche-390.png`. Aucun débordement de page détecté à 390, 768, 1366 et 1600 px ; mouvement réduit vérifié.
- Export Excel et impression/PDF historiques conservés ; pas de recette complète de ces deux commandes dans cette tranche. L'export Excel historique produit un contenu CSV nommé `.xls`, annoncé par son message existant ; un vrai export XLSX reste à traiter.
- Build de production, autres modules, changements de permissions et enregistrement des fiches non validés par cette recette.
- `local-tools/` et `local-recovery/` sont ignorés par Git. Aucun commit ni push réalisé pour cette tranche à ce stade.

## Après validation du pilote

Une proposition détaillée de rationalisation et de fusion est disponible dans `docs/BLACK-BARIL-ARBORESCENCE.md` : six groupes thématiques et premier lot consacré aux deux écrans Mes stations. Elle distingue les fonctions à récupérer des comportements trompeurs ou incomplets repérés dans l'ancien écran. Le menu n'a pas encore été modifié pour appliquer cette proposition.

1. Revue visuelle avec le propriétaire du produit avant propagation.
2. Formalisation des profils, de la Matrice et du cycle de vie des informations.
3. Vérification de l'isolation des tenants et des autorisations côté serveur.
4. Extension graphique contrôlée au tableau de bord de direction et aux modules suivants.

## Mise à jour du 17 octobre 2026 — isolation et espace de travail

La règle produit actuelle est décrite dans [BLACK-BARIL-ISOLATION-TENANTS.md](BLACK-BARIL-ISOLATION-TENANTS.md). Elle remplace les anciennes restrictions de modification fondées sur la marque commerciale d’une station : un tenant autorisé personnalise sa propre vue de toute station ; il ne modifie pas le socle ni les données d’une autre enseigne. Les champs non personnalisés héritent des mises à jour du socle.

28 modèles opérationnels sont cloisonnés par tenantId, les 68 modèles Prisma sont classifiés et les routes super administrateur sont protégées. Les données historiques sans propriétaire fiable sont conservées côté plateforme. La Matrice complète et la correction des anciennes routes incompatibles avec le schéma restent à réaliser.

La barre supérieure permanente a été retirée ; logo en haut de sidebar, commandes personnelles et panneau Mon espace. Les six groupes existants sont conservés en attendant la palette CSS. Les recettes d’écriture utilisent une copie SQLite distincte ; voir le document de référence pour les limites et la reprise.

## 17 octobre 2026 — répartition et Matrice opérationnelle

La demande suivante autorise la répartition des anciennes données entre les cinq enseignes. 3 225 lignes sont maintenant affectées, avec préservation des relations et audit individuel. Un réglage personnel sans compte rattachable reste conservé côté plateforme. Les 2 985 stations du socle ne sont pas redistribuées.

La référence de reprise est [BLACK-BARIL-MATRICE.md](BLACK-BARIL-MATRICE.md) : neuf profils par enseigne, utilisateurs réels, 18 modules, six actions, administrateur garant protégé, périmètre stations, coupure/révocation serveur, versionnement et journal. Trois tables supplémentaires portent le schéma à 71 modèles classifiés. Les rôles historiques ne constituent plus à eux seuls les accès tenant.

Les tests d’écriture utilisent une copie SQLite. Ne pas confondre ses nouveaux profils/affectations de recette avec les droits de la base de travail. Les invitations, l’affectation personnelle des missions et un périmètre territorial universel restent des lots distincts. Les menus conservent les six groupes ; seule l’entrée Administration → Matrice est ajoutée.

## 18 octobre 2026 — cockpit, menu et districts

La décision la plus récente figure dans [BLACK-BARIL-COCKPIT-STATIONS.md](BLACK-BARIL-COCKPIT-STATIONS.md). Elle remplace les sections visibles du menu par des séparateurs, réintroduit une top bar compacte avec logo tenant et initiales, et réorganise la fiche station avec mini-carte et six voisins.

Le découpage métier des six districts et 24 gouvernorats fourni par le propriétaire est configurable dans Données et intégrations → Districts, privé par tenant, versionné et historisé. Prix et marge rejoint cet espace de données. L'affichage urbain et les campagnes restent un module distinct.

Les avis détaillés sont réservés à l'enseigne concernée avec le droit de lecture, et au super administrateur ; les autres enseignes ne lisent que les agrégats. Le consentement de partage reste à développer. L'entrée Historiques expose le journal existant sans prétendre couvrir toutes les actions : couverture exhaustive et exports restent un prochain lot.

La recette navigateur ordinateur et mobile est passée sans erreur JavaScript sur le parcours testé (`workspace-browser-qa.json`). Le chargement du fond de carte externe est confirmé. Les tests d'écriture, de conflit de version et d'isolation ont été exécutés sur une copie SQLite (`workspace-api-qa.json`), sans enregistrement de données métier de recette dans la base de travail.

## 18 octobre 2026 — Administration et exécution des trois chantiers

La demande suivante regroupe les cinq entrées finales sous un accordéon Administration, également réduit à une icône dans le rail. Cette décision amende le menu entièrement plat précédent.

La référence de cette tranche est [BLACK-BARIL-ADMINISTRATION-JOURNAL-CLASSEMENT-AVIS.md](BLACK-BARIL-ADMINISTRATION-JOURNAL-CLASSEMENT-AVIS.md) : historique filtré/paginé, exports CSV/XML/JSON/XLSX/Markdown contrôlés par la Matrice, traçabilité centrale des requêtes tenant, authentification attribuable et navigation principale ; évaluations privées A/B/C/D avec grille paramétrable et justificatif ; boîte de traitement complète des avis, réponses signées côté serveur et compteurs atomiques.

Le journal reste protégé en ajout uniquement. Sa couverture n'est pas une reconstitution des actions locales, tâches externes ou événements passés non enregistrés. Le partage des verbatims entre enseignes reste fermé. Les notes et comptes de recette ne doivent pas être recopiés sur la base de travail.

## 20 octobre 2026 — contrôles Mes stations avant réduction sur ordinateur

La référence actuelle est [BLACK-BARIL-REVUE-MES-STATIONS.md](BLACK-BARIL-REVUE-MES-STATIONS.md). L'échelle de l'espace enseigne est réduite à 85 % sur ordinateur (largeur ≥ 1 024 px), y compris les fenêtres et menus. Mobile/petites fenêtres et impression restent à leur échelle précédente. Le réglage est réversible par une variable CSS ; les panneaux gardent toute la hauteur de l'écran.

Les contrôles ont conduit à remplacer le CSV nommé XLS par un véritable XLSX protégé, à enrichir les exports avec enseigne/classement, à neutraliser les formules textuelles, à charger le tableau d'impression uniquement à la demande et à ajouter le filtre Fermées. Les écritures, l'isolation et l'héritage du socle ont été contrôlés sur une copie SQLite distincte au port 3002.

Point métier majeur : ne pas confondre le socle de 2 985 stations avec un référentiel terrain certifié. `prisma/seed.ts` génère les stations et leurs indicateurs ; il ne matérialise que trois avis maximum par fiche. Les 2 139 divergences entre compteurs et avis enregistrés, les 559 groupes de noms identiques et les 2 784 photos absentes sont documentés, sans fusion ni correction massive automatique. La revue métier doit commencer par la provenance des données et les règles de validation, avant l'application des futurs modèles HTML.
