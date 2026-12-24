# Simulateurs d'implantation : hub de services et station-service

*Mise à jour : 15 décembre 2026*

## À quoi ils servent

Les deux simulateurs évaluent **un emplacement précis**, ou **une liste d'emplacements relevés sur le terrain**, avant d'engager une étude. Pour chaque point, ils mesurent tout depuis ce point : population, accès, stations de l'enseigne, stations concurrentes et hubs. Ils en tirent une fiche et un score expliqué critère par critère.

Les deux simulateurs partagent le même moteur de mesure. Ils ne lisent pas les mêmes choses de la même façon, parce qu'un hub et une station ne vivent pas des mêmes clients.

| | Implanter un hub | Simuler une station |
|---|---|---|
| **Où** | Mobility Hubs › Implanter un hub › Évaluer un point | Opportunity Radar › Simuler une station |
| **Question posée** | Un centre de services (pneumatiques, vidange, diagnostic) est-il justifié ici ? | Une nouvelle station est-elle justifiée ici ? |
| **Stations de l'enseigne proches** | **Synergie** : elles orientent leurs clients vers le hub | **Cannibalisation** : elles partageraient la même clientèle |
| **Stations concurrentes** | Comptées et affichées | **Pression concurrentielle**, rapportée à la population |
| **Hubs réels de l'enseigne** | **Éloignement** : deux hubs trop proches se partagent la clientèle | **Attraction** : un hub proche amène des clients à la pompe |
| **Garages et centres auto** | Concurrence des services (dès qu'ils sont relevés) | — |
| **Point seul, lot importé, comparaison, export Excel, PDF** | Oui | Oui |
| **Créer un dossier de hub depuis un point** | Oui | — |
| **Droit nécessaire** | Module Mobility Hubs | Module Opportunity Radar |

Un même emplacement peut obtenir deux réponses opposées. **Exemple** : au bord de la RN1 à Bir El Bey, deux stations de l'enseigne à moins de 3 km font un bon hub (synergie) et une station risquée (cannibalisation). C'est voulu.

## Comment s'en servir

### Évaluer un point

1. Cliquez sur la carte, ou saisissez « latitude, longitude » (par exemple `36.713018, 10.370261`) puis « Évaluer ce point ».
2. La carte trace des cercles de 1, 3 et 5 km autour du point.
   - **Stations :** colorées par enseigne ; celles de votre enseigne sont cerclées de noir.
   - **Axes numérotés :** l'autoroute en violet, la route nationale en orange, la régionale en gris-bleu. Survolez un tracé pour lire son code.
3. La fiche s'affiche à droite : territoire, population, accès, stations autour du point, hubs, puis le score détaillé.

### Évaluer un lot de points (veille terrain)

1. Téléchargez le **modèle vierge** : un classeur avec les feuilles Notice, Données et Exemple.
2. Remplissez une ligne par emplacement : Nom, Latitude, Longitude, **Source** (qui a relevé le point), **Date du relevé**, Remarque.
   - 100 points au plus par lot.
   - À la place de Latitude et Longitude, une seule colonne « GPS » au format « latitude, longitude » est acceptée, telle que copiée depuis une carte.
3. Cliquez sur « Importer un lot ». Chaque point est évalué, puis le tableau est classé par score.
4. Cliquez une ligne, ou une pastille numérotée sur la carte, pour ouvrir sa fiche.
5. Cochez 2 ou 3 lignes puis cliquez sur **Comparer** : les points s'affichent côte à côte, mesure par mesure.
6. **Exporter les résultats** produit un classeur Excel avec chaque note, les alertes et une feuille Méthode.

### PDF

- **PDF de la fiche**, sous la fiche d'un point. Il contient le score, une carte vectorielle (délégations, axes, cercles, stations), la population et les stations par cercle, les critères notés, les points d'attention et une page Méthode.
- **PDF du lot**, dans les outils du tableau. Il commence par une page de classement, puis donne une fiche par point, pour les 25 premiers du classement. L'export Excel, lui, contient tous les points.
- Chaque page porte un filigrane avec les initiales de l'auteur, la date et l'heure.

### Créer un dossier de hub (Mobility Hubs seulement)

Sous la fiche d'un point, « Créer un dossier de hub » ouvre un court formulaire : nom, gouvernorat, adresse ou repère, source, date d'observation. Il est pré-rempli à partir du point et du relevé importé. À la validation :

1. le point est enregistré dans **Sites & ateliers** comme site « Création de hub », avec le programme vidange, pneumatiques et diagnostic, et le score du simulateur dans ses notes ;
2. un dossier s'ouvre dans **Dossiers de hub**, avec ce site pour candidat.

Il faut le droit de création du module Mobility Hubs.

Le travail en cours (point, lot, comparaison) reste en place quand vous changez d'onglet. Il est effacé quand la page est rechargée.

### Contrôles faits sur un lot importé

Rien n'est corrigé en silence ; chaque contrôle est affiché.

- **Point hors de la Tunisie, ou coordonnées illisibles :** la ligne est rejetée, avec son numéro.
- **Latitude et longitude inversées :** elles sont redressées, et le redressement est signalé.
- **Deux points à moins de 50 m :** « doublon probable ».
- **Deux candidats à moins de 3 km :** signalé, car ils se prendraient des clients entre eux.

## D'où viennent les chiffres

Chaque mesure porte sa **qualité** :

- **réel** : la donnée vient d'une source identifiée ;
- **estimé** : elle est calculée à partir d'une source réelle, par une méthode indiquée ;
- **démonstration** : elle est affichée pour illustrer, et **jamais notée** ;
- **indisponible** : la donnée n'existe pas encore. Le critère est **exclu du score**.

| Mesure | Source | Qualité aujourd'hui |
|---|---|---|
| Population à 1, 3 et 5 km | Population 2024 des délégations, répartie selon la surface couverte par chaque cercle | Estimée |
| Milieu (agglomération, périurbain, liaison) | Densité de la délégation et stations voisines | Approchée |
| Axes routiers | Tracés OpenStreetMap, repris dans le référentiel des axes | Réel (tracés OSM) |
| Stations de l'enseigne et concurrentes | Référentiel des stations, positions fiables seulement, en service ou état non établi | Réel |
| Hubs de l'enseigne | Sites enregistrés comme « hub existant » dans Sites & ateliers ; les hubs de démonstration sont écartés | Réel dès qu'ils sont saisis |
| Garages et centres auto | Relevé terrain à venir | Indisponible |
| Parc automobile | Jeu de démonstration | Démonstration |

## Comment le score est calculé

Chaque critère reçoit une note de 0 à 100, puis un poids. Les critères **démonstration** ou **indisponibles** sont exclus, et les poids restants sont rééchelonnés sur 100. La fiche indique combien de points de poids reposent sur des données réelles. En dessous de 60, le score est signalé comme indicatif.

### Hub de services

| Critère | Poids | Règle |
|---|---|---|
| Population à 3 km | 30 | 0 habitant donne 0 ; 80 000 habitants ou plus donnent 100 |
| Accès routier | 20 | Note de départ selon l'axe le plus proche : autoroute 70 (peu accessible pour un hub), route nationale 100, régionale 80, autre axe numéroté 60. Elle est conservée entière sur l'axe (moins de 60 m), réduite de 20 % jusqu'à 300 m et de 40 % jusqu'à 600 m. Sans axe à 600 m : 25 |
| Synergie avec le réseau | 20 | Stations de l'enseigne à 3 km : aucune 20, une 60, deux 80, trois ou plus 100 |
| Concurrence des services | 20 | Garages relevés. Indisponible aujourd'hui, donc exclu |
| Éloignement des autres hubs | 10 | Moins de 3 km : 0 ; de 3 à 10 km : 50 ; plus de 10 km ou aucun hub : 100 |

### Station-service

| Critère | Poids | Règle |
|---|---|---|
| Population à 3 km | 25 | Même règle que pour le hub |
| Accès routier | 25 | Même départ par axe, sauf l'autoroute qui part de 100. Même réduction selon la distance |
| Cannibalisation du réseau | 20 | Stations de l'enseigne à 3 km : aucune 100, une 50, deux ou plus 10 |
| Pression concurrentielle | 20 | Concurrentes à 3 km pour 10 000 habitants : 100 moins 20 points par station |
| Hub de services de l'enseigne | 10 | Hub à 3 km ou moins : 100 ; jusqu'à 10 km : 60 ; au-delà : 30. Sans aucun hub réel enregistré : exclu |

### Verdict

| Verdict | Condition |
|---|---|
| Favorable | Score de 70 ou plus |
| À étudier | Score de 45 à 69 |
| Défavorable | Score sous 45 |
| Données insuffisantes | Moins de 40 points de poids sur données réelles |

Ces poids sont ceux par défaut. Ils deviendront réglables par l'administrateur de la plateforme.

## Limites connues

- **Population des villes posées dans une grande délégation.** Kairouan, Gafsa, Kasserine et Sidi Bouzid en sont des exemples. La répartition à la surface dilue la ville dans la campagne et sous-estime nettement la population ; la fiche l'indique par un avertissement. La couche des cités, avec la distinction urbain/rural, corrigera ce point.
- **Tracés des axes.** Un tracé OSM peut s'écarter de la route réelle, porter le mauvais numéro ou avoir des trous. Un point situé au bord de la route peut alors apparaître « à proximité » au lieu de « sur l'axe ». Les axes nettoyés et vérifiés sur le terrain remplaceront ces tracés.
- **Lecture le long de l'axe.** Le décompte des stations sur 10 km le long de l'axe ne s'applique qu'aux points hors agglomération.
- **Coordonnées copiées depuis une carte en ligne.** Vérifiez que le point est bien sur la route visée. Quelques dizaines de mètres suffisent à changer de route.
- **Périmètre restreint.** Si votre compte est limité à certains gouvernorats, les stations hors de votre périmètre ne sont pas comptées ; la fiche le signale.

## Questions fréquentes

**Pourquoi le même point a-t-il deux scores différents ?**
Parce que le hub et la station ne lisent pas les stations de l'enseigne de la même façon : synergie pour le hub, cannibalisation pour la station.

**Pourquoi un critère est-il marqué « non noté » ?**
Sa donnée est de démonstration ou indisponible. On l'affiche pour information, mais il ne pèse pas dans le score.

**Mon lot a des lignes rejetées : que faire ?**
Corrigez les coordonnées indiquées (numéro de ligne) dans votre fichier, puis réimportez-le.

**Les résultats sont-ils enregistrés ?**
Non. Les simulateurs ne modifient aucune donnée. Pour garder un résultat, exportez-le en Excel ou en PDF. Pour un hub, « Créer un dossier de hub » enregistre le point comme site et ouvre son dossier.
