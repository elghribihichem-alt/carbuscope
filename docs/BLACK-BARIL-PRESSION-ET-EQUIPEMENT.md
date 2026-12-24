# BLACK BARIL — pression concurrentielle et équipement territorial

Spécification du 11 décembre 2026. Module d'analyse croisant le maillage des stations,
le découpage administratif et la population. Objectif : produire en un clic ce qu'une
agence facture en mois d'étude, et le reproduire automatiquement à échéance régulière.

## Principe

Trois couches déjà présentes dans la base, jamais croisées jusqu'ici :

1. `Station` avec sa géométrie `geography(Point,4326)` et son enseigne.
2. `AdministrativeArea` : district, gouvernorat, délégation, en `geometry(MultiPolygon,4326)`.
3. La population et la superficie par délégation, portées par `properties` du découpage.

Le module n'invente aucune donnée. Il mesure des distances, compte des points et
rapporte ces comptes à une population. Chaque indicateur est calculable, vérifiable
et traçable jusqu'à sa source.

## Indicateurs par station

| Indicateur | Définition | Usage |
|---|---|---|
| `concurrents_300m` / `_500m` / `_1000m` | Stations d'une autre enseigne dans le rayon | Pression immédiate |
| `distance_concurrent_m` | Distance au concurrent le plus proche, avec son code et son enseigne | Plus parlant qu'un compteur |
| `rayon_exclusivite_m` | Distance au premier point de vente concurrent, quel qu'il soit | « Jusqu'où suis-je seul » |
| `confreres_500m` | Stations de la **même** enseigne dans 500 m | Cannibalisation interne |
| `indice_pression` | 0 à 100, croissant avec le nombre de concurrents proches et décroissant avec la distance au plus proche | Tri et filtre dans la liste |

## Indicateurs par territoire

Calculés aux trois niveaux : district, gouvernorat, délégation.

| Indicateur | Définition |
|---|---|
| `stations` | Total, et répartition par enseigne |
| `part_enseigne` | Part de l'enseigne en points de vente |
| `habitants_par_station` | Population / stations, toutes enseignes |
| `habitants_par_station_enseigne` | Population / stations de l'enseigne |
| `km2_par_station` | Couverture spatiale |
| `croissance_population` | Évolution entre les deux derniers recensements |
| `taux_recouvrement` | Part des stations ayant un concurrent à moins de 500 m |
| `indice_equipement` | Base 100 = moyenne nationale. Sous 100 : sous-équipé |

## Le croisement qui fait la valeur

`indice_opportunite` = sous-équipement × croissance démographique × faiblesse de l'enseigne.

Il désigne les territoires où la demande croît plus vite que le réseau, et où
l'enseigne est en retard sur ses concurrents. C'est la lecture qu'aucun rapport de
volumes ne donne, parce qu'elle demande trois sources que personne ne réunit.

Mesures au 11 décembre 2026, sur 809 stations et la population 2024 :

- Moyenne nationale : **14 799 habitants par station**, 192 km² par station.
- Les plus sous-équipés : Manouba (32 181 habitants par station), Ariana (29 067), Gafsa (24 298), Kasserine (23 464).
- Les plus denses : Siliana (9 829), Zaghouan (10 582), Sfax (11 639), Nabeul (11 664).
- 187 stations ont une voisine à moins de 300 m, 284 à moins de 500 m, 435 sur 724 à moins d'un kilomètre.
- Concurrent direct à moins de 500 m : Ola Energy 44 %, Shell 38 %, Staroil 38 %, TotalEnergies 33 %, Agil 30 %.

## Requêtes

Pression par station, pour une enseigne donnée :

```sql
SELECT s."code", s."name",
       COUNT(c.*) FILTER (WHERE ST_DWithin(s."location", c."location", 300))  AS concurrents_300m,
       COUNT(c.*) FILTER (WHERE ST_DWithin(s."location", c."location", 500))  AS concurrents_500m,
       COUNT(c.*) FILTER (WHERE ST_DWithin(s."location", c."location", 1000)) AS concurrents_1000m,
       MIN(ST_Distance(s."location", c."location"))::int                      AS distance_concurrent_m
FROM "Station" s
LEFT JOIN "Station" c
  ON c."id" <> s."id"
 AND c."brandId" IS DISTINCT FROM s."brandId"
 AND ST_DWithin(s."location", c."location", 5000)
WHERE s."brandId" = $1 AND s."status" <> 'CLOSED'
GROUP BY s."id";
```

Rattachement d'une station à son territoire, et contrôle d'import :

```sql
SELECT a."level", a."code", a."name"
FROM "AdministrativeArea" a
JOIN "AdministrativeDataset" d ON d."id" = a."datasetId" AND d."active"
WHERE ST_Contains(a."geometry", ST_SetSRID(ST_MakePoint($lng, $lat), 4326));
```

Une station qui ne tombe dans aucune délégation signale une coordonnée fausse.
C'est le contrôle qui aurait détecté seul le désalignement Staroil.

Équipement par territoire :

```sql
SELECT a."code", a."name",
       (a."properties"->>'population')::int AS habitants,
       COUNT(s.*)                           AS stations,
       COUNT(s.*) FILTER (WHERE s."brandId" = $1) AS stations_enseigne,
       ((a."properties"->>'population')::numeric / NULLIF(COUNT(s.*), 0))::int AS habitants_par_station
FROM "AdministrativeArea" a
JOIN "AdministrativeDataset" d ON d."id" = a."datasetId" AND d."active"
LEFT JOIN "Station" s ON ST_Contains(a."geometry", s."location"::geometry)
WHERE a."level" = 'GOUVERNORAT'
GROUP BY a."code", a."name", a."properties";
```

## Interface

Dans la fiche station : l'indice de pression, la distance au concurrent le plus proche
avec son nom, et la liste des voisins à moins d'un kilomètre.

Dans la liste : une colonne `pression` triable, et un filtre par tranche.

Dans un onglet dédié : sélection d'un périmètre (district, gouvernorat, délégations),
d'une enseigne et d'un rayon ; carte des territoires colorés par indice d'équipement,
points de vente superposés, et tableau trié. Un bouton produit le rapport.

## Rapport et programmation

Le module réutilise l'existant plutôt que d'ajouter une mécanique : `report-pdf.ts`
pour la mise en page, `report-programming.ts` pour les échéances, le planificateur
`tooling/run-report-worker.mjs` pour l'exécution. Une programmation semestrielle est
une échéance de plus, pas un développement.

Le rapport porte, sur chaque page, la date d'extraction, la source de chaque chiffre
et le nombre de stations écartées du calcul. Un rapport qui ne dit pas ce qu'il a
ignoré n'est pas défendable devant un client.

## Limites à afficher dans le produit

1. **La population n'est pas la demande.** Le taux de motorisation varie fortement
   d'un gouvernorat à l'autre. Les données du parc automobile par gouvernorat, une
   fois obtenues, remplaceront la population comme dénominateur de référence.
2. **La distance à vol d'oiseau n'est pas l'accessibilité.** Deux stations séparées
   par une voie rapide sans demi-tour ne se concurrencent pas. Le calculateur
   d'itinéraire fournira le temps de trajet réel et les zones d'accès.
3. **Le rattachement territorial doit précéder le calcul.** Au 11 décembre 2026,
   809 stations sur 809 sont sans délégation et 174 sans gouvernorat ; les chiffres
   par gouvernorat ci-dessus reposent sur une estimation par plus proche voisin.
4. **Les coordonnées fabriquées faussent tout.** 85 stations partagent 25 points.
   Elles sont écartées des calculs de voisinage tant qu'une mission terrain ne les a
   pas vérifiées. Le niveau de confiance de la position conditionne l'inclusion.

## Ordre de réalisation

1. Rattachement spatial des 809 stations aux trois niveaux, et contrôle d'import.
2. Niveau de confiance de la position, et exclusion des positions estimées.
3. Indicateurs par station, calculés en base, exposés dans la fiche et la liste.
4. Indicateurs par territoire et indice d'équipement.
5. Onglet d'analyse avec carte, sélection et tableau.
6. Rapport PDF, puis programmation semestrielle.
