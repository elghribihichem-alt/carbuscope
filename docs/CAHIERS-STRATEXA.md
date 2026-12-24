# Cahiers des charges repris de STRATEXA

Deux modules réalisés sur STRATEXA dont la mécanique sert de référence pour
BLACK BARIL. Les documents vivants restent la source ; ce fichier dit ce
qu'ils contiennent et ce qui se transpose.

**Avertissement de transposition.** Les deux décrivent une implémentation
STRATEXA : base SQLite `db/custom.db`, routes `/api/affichage`,
`/api/missions`, `/api/terrain`. BLACK BARIL tourne sur PostgreSQL + PostGIS
avec Prisma et une isolation multi-tenant. **La mécanique se reprend, la
couche de données ne se copie pas.** Chaque table citée doit être relue à
l'aune du socle partagé et de `TenantCatalogValue`.

---

## 1. Mission Builder — missions de contrôle terrain

<https://claude.ai/artifact/8nCJADsxUwvKdbp9BbVC3p>

Études terrain confiées à des enquêteurs internes (vivier) ou à un bureau
d'étude partenaire.

| Section | Contenu |
|---|---|
| Acteurs, profils | Droits croisés profil × rôle sur l'étude ; un profil en lecture seule |
| Cycle de vie | Diagramme d'états, vérifications bloquantes avant lancement, ordre de mission `OM-XXXXXXXX` |
| F1 Assistant | Récapitulatif en 5 étapes |
| F2 Formulaire | Composition du questionnaire |
| F3 Vivier | Enquêteurs internes |
| F4 Bureau d'étude | Partenaire externe |
| F5 Application enquêteur | `/terrain` — 10 points |
| F6 Suivi | Avancement |
| F7 Rapport | Export PDF |
| Règles | Cloisonnement, coordonnées, garde-fous, signalement, visites, faces, données personnelles |
| Journal | Code `ET-AAAA-NNNN`, **jamais réutilisé** |

**Ce qui nous sert directement.** Le journal en ajout seul, avec un code
jamais réutilisé, est exactement le patron du `StationEvent` validé pour
BLACK BARIL : un contrôleur qui constate une fermeture ou un changement
d'enseigne produit l'événement daté qui, accumulé, devient la seule série
temporelle du réseau carburant tunisien. Les règles sur les coordonnées, les
garde-fous et les données personnelles encadrent aussi la contrainte posée
pour le Shadow Market : **modéliser des points, pas des personnes.**

---

## 2. Simulateur publicitaire

<https://claude.ai/artifact/SjFmJpNotiaavfvGq8jNsD>

Composer une campagne sur les faces, proposer la meilleure combinaison,
demander la réservation à une régie.

| Section | Contenu |
|---|---|
| Acteurs | Annonceurs et régies ; droits « Voir les… » / « Prix et… » séparés |
| P1 à P5 | Parcourir, créer, composer, demander (diagramme), suivre |
| Moteur | Passage / exposition en **trois natures**, coefficients |
| Maillage | Comptage et présence dans le rayon |
| Score de contact | Table de critères, normalisé |
| Prix d'une face | Règles de calcul |
| Indicateurs | 11 lignes ; mention explicite de ce qui est **non construit** |
| Propositions | Algorithme en 5 étapes |
| Règles | Diffusion, prix retenu et rangs, occupation, confidentialité |
| Données fictives | **Badge visible** |
| Interfaces | Pages, `/api/affichage`, exports |
| Limites | Limites actuelles, reste à faire, liens |

**Ce qui nous sert directement.** Le découpage annonceur / régie correspond à
l'arbitrage pris pour l'Affichage urbain : la régie n'accède qu'à ce module
et peut contribuer aux campagnes simulées par l'enseigne. Le badge de données
fictives rejoint le vocabulaire `--nature-*` déjà porté dans les jetons.

---

## Écarts avec nos arbitrages

À relire au moment de construire, et non à exécuter tel quel :

- **Affichage urbain** : réduit aux panneaux urbains. Le ferroviaire sort du
  périmètre — les enseignes n'en veulent pas.
- **Calculateurs** : repliés dans Opportunity Radar comme étape de
  faisabilité, pas de module autonome.
- **Flux de louages** : le simulateur de navettes est abandonné ; on garde
  les corridors et les points de passage.
