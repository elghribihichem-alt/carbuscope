# BLACK BARIL — revue du pilote stations OSM

Livraison : **23 octobre 2026**, fuseau Africa/Lagos. Source déclarée : extraction OSM par un script de l'utilisateur. Fichier : `ss pilote.xlsx`, feuille `ss21102026 (2)`, plage `A1:O655`.

Original conservé intact. Copie archivée avec manifeste et empreinte SHA-256 dans `local-recovery/deliveries/2026-10-23-stations-osm/`. Aucun import en base, aucune correction de coordonnées et aucune classification appliqués. La date de livraison ne vaut pas date de collecte ou de vérification terrain.

## Contenu constaté

654 lignes de données et 15 colonnes. Ces lignes ne constituent pas encore un décompte de stations distinctes validées.

| Enseigne | Lignes avant dédoublonnage |
| --- | ---: |
| Agil | 198 |
| Shell | 140 |
| Ola | 134 |
| TotalEnergies | 133 |
| StarOil | 49 |

Les 654 paires de coordonnées sont numériques, sans doublon exact. Étendue : longitude apparente 7,8881739 à 11,2173282 ; latitude apparente 32,3199182 à 37,2728151. Aucun point hors de l'enveloppe indicative longitude 7–12,5 / latitude 30–38. Cette vérification ne remplace ni un contrôle des frontières tunisiennes, ni un contrôle terre/mer, ni la validation de l'emplacement réel. Le système de coordonnées n'est pas documenté dans le classeur.

Les huit colonnes `District`, `Gouvernorat`, `Delegation`, `Cite`, `Code Postal`, `Milieu`, `RX Routier` et `addr:city` sont entièrement vides. Les désignations françaises sont remplies, mais 528 sont des intitulés génériques d'enseigne. La désignation arabe est renseignée sur 506 lignes, dont 445 contiennent des caractères arabes ; 48 valeurs sont identiques à la désignation française.

## Points à examiner

Le rapprochement géographique par distance de Haversine repère **26 paires à 50 mètres ou moins**, concernant 51 lignes : 20 paires de même enseigne et 6 de marques différentes. Ce sont des candidats à examiner, pas des doublons confirmés : deux sens de circulation ou plusieurs objets OSM peuvent expliquer une proximité.

Exemples (numéros de lignes Excel, distances arrondies) :

| Lignes | Enseignes | Distance |
| --- | --- | ---: |
| 352 / 472 | Shell / Shell | 1,0 m |
| 32 / 125 | Agil / Agil | 2,5 m |
| 532 / 589 | Ola / Ola | 1,8 m |
| 219 / 483 | TotalEnergies / Ola | 5,4 m |
| 371 / 474 | Shell / Ola | 3,7 m |

`BW_Data` n'est pas un identifiant unique de station : seulement sept valeurs distinctes, zéro inclus. Dix-neuf lignes StarOil portent zéro. Trois lignes StarOil portent `Q7081491`, également utilisé par les 134 lignes Ola. La signification de cette référence doit être confirmée ; ne pas modifier l'enseigne à partir de ce seul champ. Aucun identifiant d'objet OSM ni type node/way/relation n'est fourni.

## Correspondance proposée, non appliquée

| Source | Destination / traitement |
| --- | --- |
| Enseigne FR | Enseigne canonique, rapprochée du référentiel des cinq marques |
| Designation FR | Nom français ; conserver la valeur source et signaler les noms génériques |
| Enseigne AR / Designation AR | Libellés arabes séparés ; contrôle de qualité linguistique |
| xcoord / ycoord | Longitude / latitude après confirmation du système de coordonnées |
| Champs territoriaux | Valeurs inconnues ; enrichissement par intersection avec des limites administratives validées |
| District | Déduction depuis le gouvernorat selon le paramétrage métier du tenant |
| RX Routier | Enrichissement contrôlé ; un axe proche ne prouve pas un accès à cet axe |
| BW_Data | Référence externe brute de sens à confirmer, jamais clé primaire |

## Suite recommandée

1. Conserver les lignes source et obtenir si possible `osm_type`, `osm_id`, les tags bruts et la date d'extraction depuis le script.
2. Examiner les proximités, sans fusion automatique fondée sur la distance ou le nom.
3. Confirmer le système de coordonnées puis enrichir gouvernorat et délégation depuis les couches géographiques validées ; conserver la provenance des enrichissements.
4. Contrôler les axes routiers et l'accès réel ; ne pas fabriquer de trafic depuis la seule classe de route.
5. Préparer un import avec aperçu, bilan des anomalies et identifiants stables avant toute publication dans le référentiel partagé.

Le fichier ne contient pas de trafic, de fréquentation de station, de volumes ou de chiffre d'affaires documentés. La catégorie reste **À classer** tant que les éléments métier nécessaires ne sont pas disponibles. Les données commerciales privées resteront dans le périmètre du tenant ; les inconnues ne doivent pas devenir des valeurs nulles assimilées à zéro ou à une absence confirmée.

Les résultats détaillés, les lignes source et les scripts de lecture sont conservés dans `local-recovery/osm-pilot-review/`.
