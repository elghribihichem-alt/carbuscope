# CAHIER DES CHARGES — CARBUSCOPE

**Plateforme SaaS d'intelligence des stations-service & planification média publicitaire (Tunisie)**

| | |
|---|---|
| **Produit** | CarbuScope — « Le Waze du carburant tunisien » |
| **Version du document** | 2.0 — édition consolidée post-T64 |
| **Statut** | ✅ Produit livré en version démonstration complète et fonctionnelle (65 itérations T1→T65) |
| **Référentiel** | https://github.com/elghribihichem-alt/carbuscope (branche `main`) |
| **Documents liés** | `worklog.md` (journal technique), `SYNTHESE-PROJET.md` (lecture complète), `docs/propositions-en-attente.md` (backlog détaillé), `docs/media-planner-proposition.md` (cadrage Média) |
| **Cahier d'origine** | `upload/Cahier de cahrges d'application stations.txt` (v2.0 — respecté et dépassé) |

---

## 1. PRÉSENTATION GÉNÉRALE

### 1.1 Vision

CarbuScope est **l'infrastructure de données de référence du secteur des stations-service en
Tunisie**, avec une projection Maghreb à 5 ans. Le positionnement assumé : *un Waze qui ne se
contente pas de guider — il certifie la donnée, analyse le marché et éclaire les décisions
stratégiques des enseignes*.

### 1.2 Les trois couches de données auto-alimentées

| Couche | Acteur | Apport | Bénéfice |
|---|---|---|---|
| 1 | Utilisateurs | Avis, signalements, photos | Utilité, reconnaissance |
| 2 | Enseignes | Données officielles de leurs stations | Visibilité, image, contrôle |
| 3 | Plateforme | Trafic, parc auto, démographie, projets d'infrastructure | Légitimité, autorité, valeur |

### 1.3 Périmètre produit

**Un seul produit visible (page unique `/`), sept espaces métier** partageant la même base de
données : Observatoire Web B2B, Portail Enseigne, Mobile B2C (aperçu), Agents terrain,
Back-office plateforme, Super Administration SaaS, Shadow Market (marché parallèle).
Le principe directeur du cahier d'origine — *trois produits, une seule base de données* —
est respecté de bout en bout et étendu aux espaces ajoutés par les phases successives.

---

## 2. ARCHITECTURE PRODUIT

### 2.1 Navigation & sessions

- **Page unique** `src/app/page.tsx` orchestrant tous les espaces (contrainte plateforme).
- **Sidebar verticale à accordéons** (`AppSidebar`) — la navigation interne de chaque espace ;
  multi-ouverture, auto-ouverture du groupe actif, badges de compteurs (modération, missions).
- **Deep-links hash** : `#mode=portail&espace=…&tab=……` — chaque volet est adressable,
  partageable, mémorisé (dernier volet visité conservé par le store).
- **Authentification démo** : écran de connexion + **8 connexions rapides** (Rania Feki
  SUPER_ADMIN · Tarek Mabrouk DG Agil · Sonia Beji ADMIN Agil · Nadia Haddad Agil ·
  Karim Trabelsi Shell · Mehdi Gharbi Ola Energy · Leila Mansour TotalEnergies · Anis Ferjani
  Staroil), 2FA, comptes agents par code de zone (ex. `AGIL-TUN-01`).
- **Rôles** : SUPER_ADMIN, DG enseigne, ADMIN enseigne, rôles observatoire (Direction Réseau,
  Commerciale, Expansion, Observateur), agents terrain — chaque module est *gated* par rôle.

### 2.2 Internationalisation & thèmes

- i18n maison 6 langues (FR, EN, AR avec **RTL réel**, ES, IT) — Mobile B2C intégralement traduit,
  outils pro en français ; thème clair/sombre via `next-themes`.

### 2.3 Temps réel & planification

- **Mini-services** : `veil-scheduler` (port 3035 — passe quotidienne du moteur de veille à
  08:00 Tunis + **dev-keeper** qui relance le serveur dev s'il tombe) et `notif-relay`
  (ports 3036 WebSocket / 3037 contrôle — notifications enseigne temps réel : veille + décrets).
- **Cron de supervision** : round webDevReview toutes les 15 min (QA navigateur autonome).

---

## 3. SPÉCIFICATIONS FONCTIONNELLES LIVRÉES

> Contenu décrit **page par page** : `cards` = cartes KPI, `carte` = cartographie,
> `table` = tableau de données, `onglets` = tabs in-page, etc.

### 3.1 ESPACE — Portail Enseigne (vue ADMIN enseigne, ex. Sonia Beji / Agil)

La sidebar de l'administrateur d'enseigne comporte **8 groupes** :

#### Groupe PILOTAGE
| Menu | Contenu de la page |
|---|---|
| **Tableau de bord** (observatoire) | 5 cards KPI cliquables (stations de l'enseigne · part de marché · stations sous tension · trafic captif moyen · alertes actives) + `carte` « Empreinte territoriale » (mes stations vs concurrents, sélecteur gouvernorat, fiche complète) + fil des 5 dernières alertes (badges criticité, dates relatives) + 4 graphiques (gouvernorats empilés, évolution services 5 ans, part de marché doughnut, mouvements 12 mois) |
| **Carte interactive** | `carte` OSM Leaflet ~2 200 marqueurs (grappes au dézoom) + 6 couches commutables (stations, axes routiers A1-A4/RN/GP, heatmap trafic, zones admin, projets d'infrastructure, parc auto) + panneau filtres (enseigne multi, services, statut, horaires, gouvernorat, recherche) + outils : mesure de distance, rayon de chalandise à slider, sélection polygone, export CSV/GeoJSON + popup fiche station (détails + concurrents proches + historique) + légende enseignes |

#### Groupe RÉSEAU
| Menu | Contenu de la page |
|---|---|
| **Mes stations** (observatoire) | `table` filtrable + cards compteurs + vues Tableau/Cartes/Arborescence + dialog de création/édition (traçage historique) + comparateur 2-3 stations (dialog riche) + chips de services |
| **Prix & marges** | 28 décrets officiels 2021-2026 (essence/gasoil/marges) + `graphique` historique en marches + simulateur d'impact sur marge (sliders prix officiels) + export PDF |
| **Veille & alertes** | 3 cards KPI par sévérité (critique/moyen/info) + timeline verticale filtrable (chips types, sévérité, recherche — badges impact, « Nouveau » < 7 j) + `graphique` mouvements 12 mois (aires empilées ouvertures/rénovations/fermetures + courbe rebrandings) + `table` historique 50 mouvements (filtre type, recherche, export CSV) + relances J+7 |

#### Groupe ENSEIGNE
| Menu | Contenu de la page |
|---|---|
| **Tableau de bord enseigne** | État du réseau enseigne : cards complétude des fiches, synchronisation, qualité ; actions rapides |
| **Mes stations** (portail) | Workflow de publication enseigne : liste + édition guidée (champs complétés = score de complétude), validation traçée |
| **Avis & réputation** | `table` avis clients (notes, badges traduits, IVE — indice volume exponentiel) + réponses officielles de l'enseigne + watchlist programmable (alertes à la carte) + centre de notifications |
| **API & promotions** | Clé API enseigne + quotas + documentation + gestion des promotions en cours |
| **Opportunity Radar** *(rôles autorisés)* | `onglets` in-page : **Zones blanches** (cannibalisation, isochrones 5/10/15 min, comparateur gouvernorats, zones sous-desservies) · **Scoring** (100+ communes scorées) · **Faisabilité** (RH, réglementaire, foncier, rapport PDF) · **Formats** (matching, moteur, plan d'implantation SVG, ROI, aperçu) · **Franchise** (candidats, suivi, kit, contrat) · **Simulations** (scénarios, marketing, plan, seuil de rentabilité, moteur d'estimation) · bandeau d'alertes d'expansion |
| **Mobility Hub Operations** *(rôles autorisés)* | `onglets` in-page : **Carte** (hubs + véhicules en temps réel) · **Clients & véhicules** (flotte, historique, fidélité, alertes) · **Services** (catalogue, registre, conversions) · **Analytics** (KPI, revenus, taux) · **Paramètres** (tarifs, maintenance, templates) |
| **Média & Panneaux urbains** *(rôles autorisés)* | `onglets` in-page : **Tableau de bord** (cards KPI faces/budget/couverture, graphiques) · **Explorateur de faces** (carte OSM Leaflet + tableau imbriqué gouvernorat→panneau→face + filtres cumulables Gouvernorat/Délégation/Format/Technologie/Support + compteurs temps réel + édition en ligne + masse + comparateur 2-8 faces + photos) · **Simulations** (assistant 5 étapes autosave, moteur serveur ODV/portée dédupliquée/fréquence/CPM/GRP/SOV, rapport graphique recharts, partage PDF filigrané/XLSX/liens signés 30 j, comparateur) · **Membres & périmètres** · **Préférences** (pondérations, branding) — **permissions 3 couches** (publique/granulaire/exclusive : une face exclusive d'un concurrent est masquée, une granulaire est vue agrégée ±500 m/fourchette ±30 %, zéro donnée sensible) |

#### Groupe VEILLE TERRAIN
| Menu | Contenu de la page |
|---|---|
| **Missions terrain** | `onglets` in-page (T62) : **Mes missions** (cards tableau/cartes/arborescence, demande de mission) · **Fiche propriétaire** (conformité de MES stations : prix affichés vs décret, file d'attente, propreté, conformité) · **Fiches concurrents** (intelligence concurrentielle terrain) — pattern T57 : entrée sidebar directe + TabsList |
| **Application agents terrain** | Aperçu téléphone pro : connexion par code, missions de contrôle, rapport de visite riche (prix pré-remplis au décret + détection d'écart coloré, photos, anomalies), écran Shadow Market de recensement |

#### Groupe ANALYSE
| Menu | Contenu de la page |
|---|---|
| **Concurrence** | Cards saturation (jauge), zones sous-desservies, concurrents proches + `graphique` IVE + `table` concurrents avec distance |
| **Calculateurs** | 6 sous-onglets : trafic captif (TMJ, % PL, distance, saisonnalité JICA/OMMP), couverture (rayon, niches <30 %), parc auto, rentabilité (investissement, seuil), multi-sites, veille — scénarios sauvegardés (rechargement, import croisé) |
| **Démographie** *(si accès accordé par la Super Admin)* | Gouvernorats/délégations INS 2024 : population, parc 5 catégories, modélisateur camembert/histogramme |

#### Groupe SHADOW MARKET *(rôles autorisés — marché parallèle)*
| Sous-menu | Contenu |
|---|---|
| **Vue d'ensemble** | KPIs (847 points actifs, ~1,24 M DT/mois de pertes, 52 stations menacées) · Alertes critiques · Top 10 menaces (podium 🥇🥈🥉) · Calendrier |
| **Cartographie** | 5 volets : nationale (heatmap) · district · station · axe routier · zones rouges — fond OSM |
| **Recensement** | 6 volets : nouveau point (GPS auto, typologies illustrées, slider volume, prix millimes ± écart officiel, station la plus proche < 500 m → alerte auto) · liste · mises à jour · audit · validation · galerie photos |
| **Analyse d'impact** | 5 volets : perte par station · perte par région · cannibalisation · tendance 12 mois · simulation (déclencheur ON/OFF) |
| **Rapports** | Mensuel · par enseigne · personnalisé · export/partage (PDF authentiques jsPDF) |
| **Paramètres** | Accès · rayons · typologies · notifications |

#### Groupe BACK-OFFICE PLATEFORME *(rôles plateforme)*
Modération (badge compteur, validation 3 signalements concordants) · Données souveraines ·
Fraîcheur (indicateurs §3.2 du cahier d'origine) · Agents terrain · Veille (moteur, passes,
planificateur) · Stats plateforme · Prix & décrets (publication/purge) · Missions (badge).

#### Groupe GESTION
| Menu | Contenu |
|---|---|
| **Rapports** | 4 types × formats, **vrais PDF jsPDF** (8 générateurs), CSV enrichis, programmations récurrentes |
| **Paramètres** | Profil · Utilisateurs & rôles · Notifications · API · Langue |

### 3.2 ESPACE — Super Administration SaaS (Rania Feki)

Pilotage commercial complet **catalogue → contrat (essai 30 j) → facturation → encaissement →
relances → audit** :

| Menu | Contenu de la page |
|---|---|
| **Vue d'ensemble** | Santé SaaS : MRR 7 920 DT + courbe 6 mois, churn, comptes actifs, échéances, alertes 30 j, vue « santé plateforme » |
| **Contrats** | Cycle de vie contrat (essai → actif → résilié), clauses, renouvellements |
| **Abonnements** | Catalogue de plans, grilles, montées de gamme |
| **Factures** | Facturation, encaissements, retards, relance globale, aperçus e-mail, quittances |
| **Utilisateurs** | Tous comptes : suspension, impersonation journalisée, reset 2FA |
| **Démographie** | 3 volets (gouvernorats/délégations/cités), import/export 6 formats, conditionnement d'accès par enseigne |
| **Radar / Hubs / Média** | Lentilles nationales multi-enseignes des 3 modules (+ console média : 7 volets — TDB alertes, panneaux & faces CRUD + import CSV + photos, propriétaires, matrice permissions + aperçu direct, trafic & audience, journal audit inaltérable, paramétrage moteur/saisonnalité) |
| **Agent IA** | Vrais appels LLM (`z-ai-web-dev-sdk`, backend uniquement) : tâches exécutées/relancées, réglages |
| **Cartographie** | Délimitation éditable des zones |
| **Audit** | Journal filtrable (qui/quoi/quand), export |

### 3.3 ESPACE — Mobile B2C (aperçu produit dans PhoneFrame)

| Écran | Contenu |
|---|---|
| **Carte** | Stations autour de moi, prix, badges services |
| **Recherche** | Filtres (carburant, services, enseigne, distance) |
| **Promotions** | Promos actives par enseigne, scan QR |
| **Fidélité** | Points, paliers, récompenses |
| **Alertes** | Alertes intelligentes personnalisables (hausse de prix, rupture, nouveauté) |
| **Comparateur** | 2-3 stations côte à côte |
| **Profil** | Favoris, historique, avis/signalements (photos), assistant IA |
| *(+)* | Écrans fiche station, avis, signalement, assistant — i18n 5 langues avec RTL arabe réel |

### 3.4 ESPACE — Agents terrain (mobile pro)

Connexion par code de zone · missions de contrôle/veille · rapport de visite riche
(prix pré-remplis au décret avec détection d'écart coloré, file d'attente, propreté,
conformité, anomalies, photos) · écran de recensement Shadow Market · panneau succès.

---

## 4. SPÉCIFICATIONS TECHNIQUES

### 4.1 Stack (imposée plateforme)

| Couche | Technologie |
|---|---|
| Framework | **Next.js 16.1.3** (App Router, Turbopack) + **React 19** + **TypeScript 5** strict |
| UI | Tailwind CSS 4 + **shadcn/ui** (46 composants) + lucide-react + framer-motion |
| Graphiques | Recharts (+ socle `ui/chart.tsx`, palette sans bleu) |
| Cartes | Leaflet + react-leaflet + **garde-fou Canvas** (`leaflet-canvas-guard.ts` : neutralise le crash `clearRect` post-démontage) |
| État | Zustand persisté (`app-store`) — mode/espace/onglet/enseigne/rôle/nav ; fetch directs (pas de middleware) |
| Données | **Prisma 6 + SQLite** (`db/custom.db`) — **66 modèles**, 20 seeds (1 814 stations, 6 enseignes, 4588 avis, 9 axes routiers, 24 gouvernorats, panneaux/faces média, missions, shadow…) |
| API | **165 routes** sous `/api/*` (stations, stats, alerts, prices, radar, hubs, media 25 routes, shadow, franchise, mobility, super/*, pub, missions, watchlist-alerts…) — z-ai-web-dev-sdk backend uniquement |
| Auth | bcryptjs + sessions maison + 2FA (qrcode) + comptes démo |
| Exports | jsPDF + autotable (8 générateurs authentiques), XLSX, CSV UTF-8 BOM, export PNG |
| Temps réel | socket.io-client (notifications) — mini-services bun (veil-scheduler 3035, notif-relay 3036/3037) |
| Divers | next-themes, next-intl + i18n maison 6 langues, sonner (toasts), uuid, zod |

### 4.2 Architecture

- **Une seule route visible** : `/` (contrainte absolue) — tous les espaces sont des modes du store.
- Frontend composants par domaine (`src/components/<espace>/…`, 321 composants), shell partagé
  (header sticky, sidebar accordéon, footer sticky `mt-auto`), KpiCard/badges/loading réutilisables.
- **Contrats DTO** : `src/lib/types.ts` (source de vérité des API).
- **Moteurs serveur** : alert-engine (veille), radar-scoring, faisabilité, formats, média
  (simulation, permissions), shadow (impact), watchlist (watch programmable).
- Charte : rayon `0.625rem`, cards `p-4/p-6`, listes `max-h-96 overflow-y-auto` scrollbar fine,
  **palette sans bleu/indigo** (émeraude primaire, ambre, terracotta, prune, ardoise), UI 100 % française.

### 4.3 Sécurité & permissions

- Rôles par espace + `TAB_ACCESS` par onglet observatoire + modules gated (RADAR/HUBS/MEDIA/SHADOW/PLATFORM_ROLES).
- **Permissions média 3 couches serveur** : PUBLIQUE / GRANULAIRE (agrégat ±500 m, fourchette ±30 %) /
  EXCLUSIVE (masquée) — résolution rôle + visibilité + périmètre géographique.
- Contributions : validation 3 signalements concordants ; audit SA inaltérable paginé.

### 4.4 Hygiène du dépôt (T64)

- 623 fichiers trackés, plus aucune capture QA versionnée (1 089 supprimées), 62 composants
  orphelins purgés, `skills/`+`.zscripts/` non versionnés (infra locale), `.gitignore` blindé.
- Protocole : commit local descriptif + `git push origin main` à chaque fin de round ;
  **jamais d'amend ni de reset --hard** (leçon T65 — voir worklog).

---

## 5. COMPTES DE DÉMONSTRATION

| Compte | Rôle | Usage |
|---|---|---|
| rania.feki@carbuscope.tn | SUPER_ADMIN | Console SaaS complète |
| sonia.beiji@agil.tn | ADMIN enseigne Agil | Portail enseigne complet (mot de passe démo : `carbuscope`) |
| tarek.mabrouk@agil.tn | DG Agil | Vision direction + validations |
| Comptes Shell / Ola / TotalEnergies / Staroil | DG/ADMIN | Multi-enseignes |
| Agents | code de zone | Application terrain |
| Quick-login | 8 boutons | Page de connexion |

---

## 6. GOUVERNANCE — LES 5 RÈGLES D'OR (contrat utilisateur)

1. **Ne jamais casser** le code et le design qui fonctionnent.
2. **Ne rien inventer sans permission** — toute évolution est d'abord proposée.
3. **Ne jamais repartir de zéro** — le travail existant est la base.
4. Questions, critiques et propositions toujours permises.
5. Les propositions non exécutées sont **consignées** (rubrique 7 ci-dessous + docs/).

---

## 7. RUBRIQUE INDÉPENDANTE — PROPOSITIONS NON RÉALISÉES (BACKLOG)

> Cette section recense **tout ce qui a été proposé et discuté mais n'est pas encore livré**,
> dans l'attente d'un arbitrage. Références complètes : `docs/propositions-en-attente.md`
> et `docs/media-planner-proposition.md`.

### 7.1 Priorités proposées (classées)

| # | Proposition | Détail | Statut |
|---|---|---|---|
| 🥇 1 | **Calendrier d'occupation & réservation des faces** (Média V1.1) | Gantt semaines × supports, détection de conflits (face déjà réservée), blocage de disponibilité, validation en flux, lien direct avec les promotions du portail | Cadré (Media Planner P3) — en attente de feu vert |
| 🥈 2 | **Promotions → Prisma** | Persistance réelle des promotions du portail enseigne (modèle + routes + UI existants à relier) | **Approuvé autrefois** — jamais exécuté |
| 🥉 3 | **Correctif `/api/super/annonces`** | Route en 500 (modèle Prisma `Annonce` absent du schéma) + composant SA annonces à rebrancher | Correction technique identifiée |
| 🥉 3bis | **Langue par défaut FR** | La démo démarre en EN — forcer FR par défaut | Correction rapide |
| 4 | **README GitHub** | Présentation du repo : produit, stack, comptes démo, démarrage | Documentation |
| 5 | **QA complémentaire Média** | Vérif dark mode + 390 px sur les 5 volets média | Qualité |
| 6 | **Panneaux mobiles/ferroviaires** | Étendre le référentiel média aux réseaux de transport (métro, rail, gares) | Extension référentiel |

### 7.2 Suites cadrées des modules média (prêtes à développer)

- **Media Planner P2 restant** : optimiseur glouton (« maximiser les contacts sous budget » —
  tri CPM croissant, équilibre de zones, plafond de doublons, **recommandation jamais imposée**) ;
  scénarios A/B/C côte à côte (propriétaire d'abord / mix affichage / premium DOOH) ; comparateur d'arbitrage.
- **Media Planner P3** = 🥇 n°1 (calendrier & réservations).
- **Media Planner P4** : export PDF « plan média », lentille SA multi-enseignes, lignes de plan
  radio/presse/digital (hors référentiel carto), croisement Shadow Market (contre-communication
  des zones grignotées par le marché parallèle).
- **Module Publicité (T58)** : le code existe (6 composants `pub-*` + 3 routes `/api/pub/*`,
  listing régies par mode Cartographie/RFR/Métro/Urbain + simulateur + rapports, 130 supports
  seedés) mais **n'est plus monté** dans l'app (son point d'entrée est devenu orphelin — constat
  T65). À faire : remonter l'entrée sidebar `pTab("publicite")` ou fusionner dans « Média &
  Panneaux urbains » ; suites P2+ : export PDF des rapports, cycle de vie des campagnes
  (BROUILLON→VALIDÉE→LIVRÉE), vue supervision SA, remplacement progressif des données fictives
  par un référentiel régi importé (CSV/API).

### 7.3 Améliorations UX en suspens (émises antérieurement)

- **PDF génératif IA V2** — mise en page générée (variables) avec secours déterministe.
- **Budget en paliers** — formulaire franchise public : < 300 k / 300-800 k / > 800 k DT.
- **Accordéon exclusif sidebar** — un seul groupe ouvert à la fois (choix actuel : multi-ouverture).
- **Sous-onglets in-page pour les 4 volets enseigne** (Tableau de bord/Mes stations/Avis/API) —
  harmonisation T57/T62 appliquée à Radar, Hubs, Média, Veille terrain mais pas encore au groupe enseigne.
- **Chips drag & drop généralisées** — réordonnancement des typologies OSM étendu aux colonnes
  de tableaux (persistance par utilisateur).

### 7.4 Corrections techniques identifiées

- **Dette TypeScript préexistante** (~140 erreurs historiques tolérées, ex. `shadow-map-leaflet:552`).
- **Historique git lourd** (244 Mo — blobs des captures d'avant T64) : option `git filter-repo`
  non demandée et risquée ; les commits futurs sont légers.
- **i18n** : outils pro partiellement EN au premier chargement (cf. 7.1 n°3bis).

### 7.5 Questions ouvertes (arbitrages utilisateur attendus)

- Budget média : planification annuelle glissante ? Multi-enseignes (lentille SA) ?
- Référentiel supports : intégration de régies externes (API/file) ou saisie interne ?
- KPI de réussite média : contacts/GRP ou drive-to-store (attributions CA) ?
- Lien automatique promotion → campagne écran/totem ?
- Validation des campagnes : hiérarchique (DG) ou libre (ADMIN) ?

---

## 8. HISTORIQUE DE RÉALISATION (résumé)

| Phases | Contenu |
|---|---|
| T1-T4 | Fondations : schéma Prisma, seed 1 814 stations, design system, shell, carte Tunisie, 22 routes API |
| T5 | Modules A.2/A.4/A.5/A.6/A.7/A.8 : dashboard, stations, concurrence, calculateurs, veille, rapports PDF |
| T7-T20 | i18n, mobile B2C, portail enseigne, back-office, auth 2FA, agents terrain, missions, veille terrain |
| T21-T36 | QA systématique, dark mode, 390 px, notifications temps réel, veil-scheduler + dev-keeper, publications prix |
| T37-T45 | Démographie INS (SA + observatoire), exports PDF/XLSX/CSV, watchlist programmable |
| T46-T53 | Espace enseigne fusionné (sidebar groupes), Shadow Market complet (carto, recensement, impact, rapports, paramètres), back-office enrichi |
| T54-T58 | Opportunity Radar (zones blanches, scoring, faisabilité RH/réglement/foncier, formats, franchise, simulations), Mobility Hubs, Media Planner P1, module Publicité |
| T59-T60 | Audit forensique, transfert GitHub complet (T61), **Module Média & Panneaux urbains V1** (schéma 10 modèles, permissions 3 couches, moteur de simulation, 25 routes, UI 5 volets + console SA 7 volets) |
| T61-T63 | Transfert GitHub (force push T1→T60), Veille terrain en 3 onglets (T62), correctif crash Leaflet Canvas (T63) |
| T64-T65 | **Hygiène du dépôt** (purge 1 935 artefacts/orphelins, miroir GitHub réparé +129 fichiers, .gitignore blindé) ; **récupération post-restauration d'environnement** (reset sur l'état propre, forensique reflog) ; **présent cahier des charges consolidé** |

---

*Document établi à la demande de l'utilisateur (T65). Il fait foi sur le périmètre livré et le
backlog restant ; le journal d'exécution détaillé reste `worklog.md`.*
