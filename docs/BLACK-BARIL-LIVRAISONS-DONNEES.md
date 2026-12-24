# BLACK BARIL — registre de livraison des données

## Livraison du 24 octobre 2026 — stations harmonisées

Fichier : `stations_tunisie_harmonisees.xlsx`, feuille `Stations`, 813 lignes de données / 79 colonnes. Date de livraison **24/10/2026**, distincte des dates de collecte ou de vérification terrain. Original conservé intact, copie et empreinte SHA-256 dans `local-recovery/deliveries/2026-10-24-harmonized-stations/`.

Remplacement demandé et appliqué : suppression des 759 anciennes fiches, intégration de 809 fiches du nouveau fichier. Trois lignes aux coordonnées manquantes/incomplètes et une position hors du contour terrestre tunisien sont écartées. Relevé de correction Excel : `outputs/stations-2026-10-24/stations_a_corriger_2026-10-24.xlsx`. Toutes les valeurs originales de ces quatre lignes sont conservées dans le relevé ; les champs sources des fiches importées sont conservés en base. Voir l'[état de reprise](BLACK-BARIL-REPRISE.md).

## Livraison du 23 octobre 2026 — Agil et Shell

Originaux : `agilstations2025.csv` (208 lignes) et `shell.txt` (CSV, 167 lignes). Provenance déclarée par l'utilisateur : portail gouvernemental `https://catalog.data.gov.tn/`, date de source déclarée **11/03/2025**, distincte de la livraison **23/10/2026** et d'une vérification terrain. La ressource précise n'a pas été confirmée en ligne. Copies inchangées et manifestes SHA-256 : `local-recovery/deliveries/2026-10-23-government-stations/`.

Intégration autorisée effectuée avec le pilote OSM : 759 fiches géolocalisées, après 269 rapprochements intersources uniques/réciproques de même enseigne dans 50 m et mise en quarantaine d'une ligne Agil à 0,0. Les données brutes et provenances sont conservées. Aucun des attributs fictifs des 1 860 stations remplacées n'est transféré. Voir l'[état de reprise](BLACK-BARIL-REPRISE.md).

## Livraison du 23 octobre 2026 — pilote stations OSM

Fichier reçu : `ss pilote.xlsx`, extraction OSM déclarée par l'utilisateur. Date de livraison : **23/10/2026**. Original conservé intact ; copie et manifeste SHA-256 sous `local-recovery/deliveries/2026-10-23-stations-osm/`.

Lecture réalisée : 654 lignes, 15 colonnes, cinq enseignes. Aucun import en base et aucune modification du classeur. Dates de collecte et de vérification terrain non documentées. Revue détaillée : [Pilote stations OSM](BLACK-BARIL-STATIONS-PILOTE-OSM.md).

## Livraison du 23 octobre 2026 — points de vente de la distribution

Date de livraison déclarée dans cette conversation : **23/10/2026** (`2026-10-23`, fuseau de référence Africa/Lagos).

| Enseigne | Fichier livré | Date de livraison |
| --- | --- | --- |
| Aziza | `final.aziza.tn.xlsx` | 23/10/2026 |
| Carrefour | `final.carrefour.tn.xlsx` | 23/10/2026 |
| MG | `final.mg.tn.xlsx` | 23/10/2026 |
| Monoprix | `final.monoprix.tn.xlsx` | 23/10/2026 |

Les originaux du Bureau sont conservés intacts. Une copie de chaque fichier et un manifeste sont archivés sous `local-recovery/deliveries/2026-10-23-retail/`. Les copies ont été comparées aux originaux par empreinte SHA-256. Le manifeste conserve le nom, la taille, l’empreinte et la date de livraison de chaque fichier.

Cette date indique la **réception des fichiers**, pas leur date de collecte, de mise à jour par l’enseigne ou de vérification terrain. Ces dernières restent non renseignées tant qu’elles ne sont pas documentées. Aucun contenu de classeur n’a été modifié et aucun import en base n’a été réalisé pour cet enregistrement.

Lors de la future normalisation, les enregistrements issus de ces fichiers reprendront cette date dans un champ distinct `date_livraison_source`, avec la référence au fichier source ; la date de livraison ne devra pas remplacer les autres dates métier.
