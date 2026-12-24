# Modèles de collecte — BLACK BARIL

Règle commune : **une valeur introuvable reste vide**. Jamais 0, jamais une estimation. Chaque ligne porte sa
source, son document et sa date d'obtention : c'est ce qui rend un rapport défendable devant un client.

## Fichiers Excel (une feuille « Notice », une feuille « Données » à remplir)

| Fichier | Contenu | Remplace dans l'application |
|---|---|---|
| `parc-automobile.xlsx` | Parc en circulation par gouvernorat ou délégation, par catégorie ; ATTT et Recette des finances sur des lignes séparées (concordance calculée ensuite) | Parc auto de démonstration (Radar, simulateur de hubs) |
| `comptages-trafic.xlsx` | TMJA et % poids lourds par poste de comptage, axe, PK, année, sens éventuel | Trafic « non disponible » des axes |
| `projets-infrastructure.xlsx` | Projets routiers, échangeurs, zones d'activités, ports | Projets de démonstration |
| `mouvements-reseau.xlsx` | Ouvertures, fermetures, rénovations, changements d'enseigne constatés | Mouvements de démonstration |
| `gares-louages-lignes.xlsx` | Une copie par entreprise de billetterie : lignes, louages, départs et billets par jour, par gare | Rien pour l’instant : les lignes de démonstration ont été retirées |
| `garages-services-auto.xlsx` | Garages et services auto relevés (démonstration Kairouan) | Concurrence locale du simulateur de hubs |

## Fichiers géographiques (QGIS)

Format : **GeoPackage (.gpkg)** de préférence, sinon GeoJSON. Système de coordonnées : **EPSG:4326 (WGS84)**.

### Axes routiers nettoyés — `axes-routiers.gpkg`, couche de lignes
| Attribut | Obligatoire | Définition |
|---|---|---|
| `code` | oui | Code actuel : A1, RN1, RR35, RL451, X20 |
| `ancien_code` | non | GP1, MC34… si connu |
| `nom` | non | Nom usuel (« Autoroute Tunis–Sfax ») |
| `classe` | oui | AUTOROUTE, RN, RR, RL, VOIE_EXPRESS |
| `sens_unique` | oui | 1 si la ligne représente une seule chaussée (deux chaussées = deux lignes), 0 sinon |
| `chaussees` | non | 1 ou 2 |
| `source` | oui | Administration, fournisseur ou « OSM nettoyé » |
| `date_source` | oui | AAAA-MM-JJ |

Les lignes d'une chaussée unique doivent être **orientées dans le sens de circulation** : c'est ce qui permettra
de calculer automatiquement le côté de la route où se trouve chaque station.

### Emprises bâties — `emprises.gpkg`, couche de polygones
| Attribut | Obligatoire | Définition |
|---|---|---|
| `type` | oui | AGGLOMERATION, ZONE_ACTIVITES |
| `nom` | non | Ville, commune ou zone (« ZI Kairouan Sud ») |
| `commune` | non | Commune de rattachement |
| `source` | oui | PAU de la commune, agence foncière, OSM nettoyé… |
| `date_source` | oui | AAAA-MM-JJ |

### Cités (niveau sous la délégation) — `cites.gpkg`, couche de polygones
Le niveau qui complète la chaîne district → gouvernorat → délégation → cité. Il doit **couvrir tout le territoire**
de chaque délégation, sans trou ni chevauchement, y compris les zones rurales.
| Attribut | Obligatoire | Définition |
|---|---|---|
| `code_cite` | oui | Code officiel de la cité (ou de l'imada) tel que donné par la source |
| `nom` | oui | Nom en français |
| `nom_ar` | non | Nom en arabe |
| `code_delegation` | oui | Code de la délégation parente (ex. DIS-04-TN-41-DE-01), ou à défaut son nom |
| `population` | oui | Population de la cité, sans arrondi |
| `annee_population` | oui | 2024 (recensement) ou autre année si c'est la seule disponible |
| `menages` | non | Nombre de ménages |
| `milieu` | non | COMMUNAL | NON_COMMUNAL si la source le donne (définition officielle de l'urbain) |
| `source` | oui | INS, ministère, commune… |
| `date_source` | oui | AAAA-MM-JJ |

## Comment me les transmettre
Dépose le fichier rempli dans `tmp/` (exclu du build) et dis-moi son nom. Un script le relit, signale les lignes
incomplètes ou incohérentes, et n'écrit rien avant ta validation.
