# Fonds de carte et référentiel administratif — 13 novembre 2026

Le composant partagé `BasemapLayers` propose OpenStreetMap, Esri World Topographic Map, Esri Canvas Light et Esri Canvas Dark. Le plan routier Esri existant reste proposé lorsqu’il constitue le fond initial. Canvas inclut une couche de libellés de référence. Le contrôle est placé directement sur la carte et reste disponible en plein écran. Changer de fond remplace seulement les couches de tuiles : les marqueurs, filtres et cadrage restent conservés. Les fonds Canvas utilisent un surzoom au-delà du niveau natif retenu pour éviter les tuiles manquantes à fort grossissement. Un échec de tuiles affiche un message et laisse le choix d’un autre fond.

Intégration : carte partagée du tableau de bord et de Mes stations, cartes de préparation/suivi Missions et espace agents, carte du parc d’affichage urbain. Les mini-cartes et les anciennes cartes spécialisées ne sont pas modifiées par cette livraison. Le contrôle de la carte partagée est synchronisé avec le sélecteur de son conteneur, dont la préférence existante reste gérée par ce dernier.

Contrôles navigateur : passage Canvas Dark → Esri topographique → OSM → Canvas Light, tuiles chargées et cadrage DOM identique. Libellés Canvas chargés. Capture `local-recovery/fond-carte-selecteur-2026-11-13.png`. Lint ciblé et vérification TypeScript ciblée sur cinq fichiers. Aucun test applicatif global ni build de production pour cette modification.

## Copies administratives normalisées

`tooling/normalize-administrative-data.mjs <source.geojson>` génère dans `data/administrative/` deux couches séparées de 24 gouvernorats et 279 délégations. Il conserve les géométries, corrige les attributs et produit un rapport de normalisation. Les sources livrées sur le Bureau et dans Téléchargements sont conservées intactes. L’intégration PostGIS décrite ci-dessous utilise ces copies.

Corrections confirmées par le propriétaire : sept préfixes de Kébili passent de TN-72 à TN-73 ; Médenine Sud devient DIS-05-TN-82-DE-02 ; La Marsa remplace Al Marsa. Les sept libellés Centre Est/Centre Ouest du niveau gouvernorat sont alignés sur les codes de districts et sur les délégations, cohérents avec l’Excel. Les anciens codes et noms corrigés restent dans des attributs source ou dans le rapport. Les populations deviennent des entiers. Les champs de délégation mal nommés du niveau gouvernorat sont renommés ; chaque couche possède un attribut de niveau explicite.

Contrôles : 279 codes de délégations uniques, préfixes cohérents avec les parents, populations des délégations réconciliées avec chaque gouvernorat, empreintes SHA-256 des 303 géométries identiques aux sources. Les codes restent des identifiants source, sans certification de leur caractère officiel. Les écarts topologiques mineurs entre couches relevés dans l’audit précédent sont conservés, sans réparation silencieuse. Les secteurs opérationnels paramétrables des tenants restent indépendants de ces fichiers.

## Intégration PostGIS

La migration `20261113_administrative_reference` crée `AdministrativeDataset` et `AdministrativeArea`. Chaque version conserve la source, la date de livraison, la date d’import et le rapport de normalisation. Son identifiant SHA-256 couvre les deux fichiers et le rapport. Une seule version peut être active. Les polygones possèdent un index GiST et les délégations référencent leur gouvernorat dans la même version.

Exécuter `node tooling/import-administrative-reference.cjs` avec les connexions locales configurées. Le script utilise la connexion propriétaire, prend un verrou transactionnel et applique la migration avec son empreinte enregistrée. Un nouvel essai réutilise la version existante. La transaction regroupe migration, import, contrôles et activation. Le compte applicatif reçoit la lecture de ces tables communes.

Les routes GET `/api/geography/boundaries?level=governorate` et `?level=delegation&governorate=TN-73` fournissent des contours simplifiés avec leur provenance. Les géométries originales servent au calcul de rattachement via `/api/geography/locate?lat=…&lng=…`. Un point couvert par une seule délégation et son gouvernorat, à plus de 50 mètres des frontières, reçoit une proposition. Une proximité de frontière, une ambiguïté ou un écart entre couches entraîne le statut `REVIEW`. Cette marge de 50 mètres est un choix de mise en œuvre à ajuster après retour terrain.

Les accès nécessitent une session et le droit de lecture d’au moins un module cartographique autorisé dans la Matrice. Les réponses sont privées et sans cache. Les routes servent exclusivement le référentiel commun. Les données privées d’enseigne restent gérées par leurs modules.

Le contrôle « Limites administratives » est partagé par les cartes utilisant `BasemapLayers`. Les contours sont masqués au départ et chargés à la demande. Les fiches station proposent « Vérifier le rattachement géographique » dans le drawer et dans la ligne développée. La proposition utilise les coordonnées effectives de la fiche. L’utilisateur confirme ensuite les attributs dans l’éditeur existant, avec ses droits et son historique habituels.

La simplification d’affichage emploie une tolérance de 0,0002 degré. Elle peut produire de légers écarts visuels entre polygones adjacents. Les mesures et propositions de rattachement utilisent les polygones originaux conservés en base.

Les contrôles reproductibles sont dans `tooling/check-administrative-reference.cjs`. Ils vérifient les corrections, les géométries, les points de frontière et hors périmètre, les paramètres et les règles de lecture Matrice.
