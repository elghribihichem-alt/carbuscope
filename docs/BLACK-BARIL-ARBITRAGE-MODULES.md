# BLACK BARIL — arbitrage des modules

11 décembre 2026. Revue des 19 entrées de l'espace enseigne, des 20 écrans de
super-administration et du code qui les sert. Horizon de jugement : la plateforme à
deux ans, pas le pilote de Kairouan.

Méthode : lecture du code (952 fichiers, 162 294 lignes), confrontation des 264 routes
API aux 84 modèles du schéma, mesure des références entre composants, puis parcours de
chaque écran avec un compte super-administrateur et un compte directeur général.

Deux notes sur cinq. **Valeur** : qui paie pour ce module, et que ne peut-il obtenir
autrement. **Structure** : l'écran vit-il, ses routes répondent-elles, son code
est-il relié au reste.

---

## Verdict d'ensemble

| Verdict | Modules |
|---|---|
| **Garder** | 13 |
| **Refaire** | 3 |
| **Mettre en sommeil** | 2 |
| **Supprimer** | 4 ensembles de code mort |

Le dépôt est en bien meilleur état que son volume ne le laisse craindre. Sur 19 entrées
de menu, **toutes répondent sans erreur** pour un compte enseigne. Les défaillances que
j'ai d'abord relevées venaient du compte super-administrateur, qui n'a pas d'enseigne et
pour lequel les modules métier ne se dégradent pas proprement.

Le vrai problème n'est pas la qualité, c'est la **répartition de l'effort** : les deux
modules les plus volumineux du dépôt sont aussi les moins alimentés en données.

---

## Espace enseigne

### À garder sans réserve

| Module | Valeur | Structure | Pourquoi |
|---|---|---|---|
| **Mes stations** | 5/5 | 4/5 | Le cœur. 809 stations, 240 délégations couvertes. Tout le reste en dépend. |
| **Opportunity Radar** | 5/5 | 4/5 | Répond exactement à la plainte du contact Total : maillage, trous, couverture. 9 092 lignes, carte opérationnelle, 11 routes saines. Le module `implantation` y a déjà été absorbé. |
| **Qualité des données** | 5/5 | 4/5 | 8 éléments en file de modération. C'est ce module qui tient la promesse « pas de chiffres au hasard ». Sans lui, rien n'est défendable devant un client. |
| **Matrice** | 5/5 | 5/5 | La frontière entre enseignes. Testée : forger un identifiant de tenant ne donne rien. Non négociable. |
| **Missions terrain** | 5/5 | 4/5 | Le pipeline qui produit la donnée. 24 routes, génération v2 propre. |
| **Application agents terrain** | 5/5 | 4/5 | 7 affectations actives, carte, formulaires. Fonctionne. |
| **Calculateurs** | 4/5 | 5/5 | Le module le plus abouti du dépôt : 33 000 caractères de contenu, quatre onglets, hypothèses datées. Sa valeur double une fois croisé avec Radar. |
| **Concurrence** | 4/5 | 4/5 | À fusionner avec la pression concurrentielle décrite dans `BLACK-BARIL-PRESSION-ET-EQUIPEMENT.md`. |
| **Veille & réputation** | 4/5 | 4/5 | Deux sources distinguées, avis et terrain. Le module `veille` y a été absorbé. |
| **Données et intégrations** | 4/5 | 4/5 | Prix, districts, réseau routier, classement. Porte d'entrée des imports. |
| **Historiques** | 4/5 | 5/5 | Journal en ajout seul. C'est la traçabilité qui rend la donnée opposable. |
| **Tableau de bord** | 3/5 | 4/5 | Utile, mais se dégrade mal pour un compte sans enseigne. |
| **Paramètres** | 3/5 | 5/5 | Minimal et suffisant. |

### À refaire

| Module | Valeur | Structure | Décision |
|---|---|---|---|
| **Rapports** | 5/5 | 2/5 | **Valeur maximale, réalisation la plus faible.** Un rapport en bibliothèque, zéro finalisé. Or le PDF en un clic est ce qui justifie l'abonnement : ce qu'une agence facture en mois d'étude. Le moteur existe (`report-pdf.ts`, `report-programming.ts`, planificateur avec échéances et courriel). Il manque le contenu. **Priorité la plus haute du dépôt.** |
| **Flux de louages** | 4/5 | 2/5 | L'écran s'annonce lui-même « MOBILITÉS / MAQUETTE ». Décision déjà prise ensemble : abandonner le simulateur de trajets, garder les gares de louage comme couche de points et le nombre de départs par ligne. Un louage consomme ce que vingt voitures consomment ; c'est le client le plus prévisible du réseau. |
| **Trafic routier** | 4/5 | 2/5 | `/api/traffic` renvoie **500** pour un super-administrateur et l'écran affiche « Unexpected end of JSON input ». Absent du menu d'un directeur général. Module mal défini : à reprendre ou à fondre dans Concurrence. |

### À mettre en sommeil

| Module | Valeur | Structure | Décision |
|---|---|---|---|
| **Shadow Market** | 5/5 à terme | 4/5 | **15 722 lignes et 25 routes pour zéro point recensé.** C'est le plus gros investissement du dépôt dans le module le moins alimenté — et tu as toi-même décidé de traiter le shadow en dernier. Le code est sain : ne rien supprimer, ne rien ajouter, le réveiller quand les relevés terrain existeront. |
| **Mobility Hub Operations** | 2/5 | 4/5 | 9 561 lignes et 16 routes. Conversion d'ateliers et hubs de mobilité : honnêtement éloigné du cœur carburant, et je ne vois pas qui paie pour ça dans les deux ans. Le code est propre, donc il ne coûte rien à garder en l'état — mais il ne mérite aucun développement avant qu'un client l'ait demandé. |

### Cas à part

| Module | Valeur | Structure | Décision |
|---|---|---|---|
| **Affichage urbain** | 5/5 (stratégie) | 4/5 | 9 344 lignes, **32 routes** — le plus gros parc après la super-administration. L'écran se présente comme « Démonstration fictive », ce qui est honnête. C'est un **second produit**, avec ses propres clients et sa propre logique commerciale. À isoler clairement plutôt qu'à mélanger à l'observatoire. |
| **Application grand public** | 3/5 | 4/5 | L'écran est riche et soigné. Mais la question d'adoption reste entière : pourquoi un automobiliste l'ouvrirait-il plutôt que Google Maps ? **À conditionner à la carte de fidélité.** Sans elle, des installations et pas d'usage — et donc pas d'avis. |

---

## Code mort à supprimer

Quatre ensembles sans aucune référence depuis le reste de l'application, confirmés
par deux méthodes indépendantes : aucun import externe, et des routes qui visent des
modèles Prisma absents du schéma.

| Ensemble | Composants | Routes API | Modèles absents invoqués |
|---|---|---|---|
| `components/opportunity` | **4 929 lignes** | 6 routes `/api/opportunity/*` | `opportunityZone`, `opportunityAlert`, `opportunitySetting`, `feasibilityStudy`, `rentabilitySimulation` |
| `components/mobility` | **4 275 lignes** | 6 routes `/api/mobility/*` | `hubServiceRecord` |
| `components/pub` | **3 463 lignes** | 3 routes `/api/pub/*` | — |
| `portal/portal-panels.tsx` | jamais monté | 2 routes `/api/panels/*` | `adPanel` |

**12 667 lignes de composants et 17 routes.** Ce sont les générations précédentes
d'Opportunity Radar, de Mobility Hub et d'Affichage urbain : le remplaçant vit, l'ancêtre
est resté.

S'y ajoutent **6 routes** qui invoquent l'ancien schéma de facturation, supprimé depuis :

`super/ai`, `portal/ai`, `mobile/ai`, `super/analytics`, `super/devis`, `super/permissions`
— elles appellent `contrat`, `facture`, `devis`, `abonnementStation`, `ticketSupport`,
`saasRole`, `saasPermission`, `parametrePlateforme`. Toutes échouent à l'exécution.

L'écran **Agent IA** de la super-administration figure au menu et repose sur ces routes :
c'est le seul écran du produit qui soit cassé par construction. **À retirer du menu**
en même temps que son code.

---

## Super-administration

Vingt écrans, tous rendus sans erreur, presque tous vides de données.

**Gestion du SaaS** (vue d'ensemble, contrats, plans, facturation, utilisateurs) :
une comptabilité complète — MRR contractuel de 7 920 DT, 4 contrats actifs, 5 factures
en retard — pour un produit qui n'a pas encore de client payant. Ce n'est pas nuisible,
c'est prématuré. À geler.

**Exploitation et sécurité** (supervision, journal d'audit) : à garder, c'est
l'infrastructure de confiance.

**Référentiels et modules** (13 écrans) : la maintenance du socle. À garder, c'est la
contrepartie de la règle « les stations ne se modifient que par la plateforme ».

Une anomalie relevée : la vue d'ensemble annonce **635 stations gérées** alors que le
référentiel en compte 809. Le compteur mesure autre chose que ce que son libellé annonce.

---

## Ce que je recommande, dans l'ordre

1. **Supprimer le code mort** — 12 667 lignes, 23 routes, l'écran Agent IA. Sans risque,
   et le dépôt devient lisible pour la suite.
2. **Refaire Rapports** — le moteur existe, le contenu manque, et c'est ce que le client achète.
3. **Réparer Trafic routier** — une erreur 500 visible est pire qu'un module absent.
4. **Réduire Flux de louages** à la couche corridors et flux.
5. **Geler Shadow Market et Mobility Hub** — ne rien supprimer, ne rien ajouter.
6. **Isoler Affichage urbain** comme second produit.
7. **Réactiver les contrôles bloquants** — sans `typecheck` obligatoire, ces nettoyages
   se referont tout seuls à la prochaine génération.

---

*Analyse fondée sur la lecture du code, le schéma Prisma, la confrontation des routes
aux modèles et un parcours applicatif complet. Les modules en sommeil n'ont pas été
jugés sur leur qualité de code, qui est bonne, mais sur l'absence de client identifiable
à deux ans.*
