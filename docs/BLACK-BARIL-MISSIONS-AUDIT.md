# BLACK BARIL — Missions : audit et décision d’architecture

Date : 26 octobre 2026. Audit statique du code, sans migration ni suppression de données. Les constats ci-dessous ne constituent pas un test de pénétration ni une validation de l’application agent en production.

## Décision

Refondre le cœur métier, conserver les briques utiles. Ne pas réécrire tout BLACK BARIL, ni empiler le nouveau cycle sur les anciens statuts. L’espace actuel reste historique/simulateur pendant la construction de la V2. Les contrats V2 ajoutés ne sont pas encore branchés aux API ou écrans.

## Ce qui existe et mérite d’être conservé

| Élément | Sources | Usage futur |
|---|---|---|
| Isolation serveur des données opérationnelles | src/lib/db.ts ; src/lib/tenant/prisma-scope.ts ; src/lib/tenant/models.ts | Garder le tenant issu de la session, vérifications des relations et filtrage des lectures |
| Contrôle Matrice et audit des requêtes | src/lib/tenant/matrix-route-guard.ts | Réutiliser, compléter par capacités métier et périmètres individuels |
| Liste, filtres, sélection des cibles, détail et avancement | src/components/portal/terrain-missions.tsx ; portal-terrain.tsx ; terrain-shared.tsx | Extraire les composants utiles, adapter aux nouvelles entités |
| Vues réseau propre / veille concurrentielle | terrain-own.tsx ; terrain-competitors.tsx | Réutiliser les intentions métier et éléments visuels |
| Simulateur mobile et navigation agent | src/components/mobile/mobile-app.tsx ; screens/agent-*.tsx | Garder comme référence UX, remplacer le contrat d’identité et de soumission |
| Registre d’agents | src/app/api/field-agents/route.ts ; modèles FieldAgent | Préserver les identifiants historiques ; relier les futurs intervenants à une identité authentifiée |
| Boîte de traitement des avis citoyens | src/components/portal/review-inbox.tsx ; src/lib/tenant/review-query.ts | Flux distinct, détail limité à l’enseigne concernée |

## Écarts bloquants pour notre cible

1. Mission.agentId affecte toute une mission à un seul agent. MissionTask n’a ni exécutant propre ni coordinateur. Cela ne représente pas une campagne nationale répartie.
2. POST /api/missions limite à 30 cibles ; les listes missions/rapports sont tronquées à 200/300, sans véritable pagination métier. Ne pas simplement augmenter ces limites pour simuler une capacité nationale.
3. Les cibles acceptent noms, codes et coordonnées du client ; la V2 devra résoudre une station autorisée par son identifiant et figer un snapshot au lancement.
4. POST /api/reports crée le rapport, marque la cible FAITE/ANOMALIE puis peut terminer la mission immédiatement. Aucun état « reçu », « à compléter » ou « validé par le responsable » dans le modèle.
5. Ces trois écritures ne sont pas regroupées dans une transaction métier ; absence de clé d’idempotence de soumission. Une reprise réseau peut créer plusieurs rapports.
6. Propreté 1–5, conformité 0–100, textes jusqu’à 1 000/2 000 caractères : incompatibles avec nos nouveaux modèles versionnés 1–10 / 300 caractères. Ne jamais multiplier silencieusement les anciennes notes par deux.
7. La connexion agent simule une identification par code affiché dans le tenant, persisté localement. Ce code n’est pas une session individuelle sécurisée ni une permission d’affectation. L’API reste protégée par la session web/Matrice, mais cela n’isole pas chaque enquêteur à ses visites.
8. Le filtre agentCode inconnu de GET /api/reports ne produit pas de filtre agentId : il peut renvoyer tous les rapports autorisés au tenant. La V2 doit échouer de manière fermée et déduire l’identité de la session, jamais du code fourni.
9. Aucune preuve GPS, précision/fraîcheur, dérogation, pièce jointe privée, compression ou file d’attente hors connexion n’est modélisée dans VisitReport. Ne pas présenter les textes de démonstration comme des fonctions opérationnelles.
10. Les anciennes routes permettent le pilotage direct des statuts ; DELETE peut effacer les missions sans rapport. Le futur cycle doit utiliser des commandes autorisées, historisées et des annulations conservant les traces.
11. /api/reports mélange visites terrain et rapports éditoriaux B2B. Un corps sans taskId/agentCode bascule vers la génération éditoriale. Séparer les routes pour éviter les ambiguïtés.
12. /api/stats/reputation renvoie une comparaison nominative par enseigne. Les routes de détail des avis utilisent déjà le tenant, mais le benchmark doit être remanié côté serveur, pas seulement masqué dans le navigateur. Le classement nominatif et les exports associés doivent aussi être revus.

## Ce qui a été ajouté dans cette étape

src/lib/missions-v2/contracts.ts : règles métier indépendantes des anciennes API, états distincts, contrat de brouillon avec affectation par station et coordinateur facultatif, réponses 1–10/choix prédéfinis, exceptions explicites, motifs de non-réalisation, contrôles de propriétaire tenant, d’exécutant et de capacité de transition.

tooling/check-missions-v2.cjs : cinq tests portant sur campagne de 800 stations, affectation directe/déléguée, refus du tenant fourni par le client, doublons, isolation du commanditaire, identité de l’exécutant, champs requis, notes, commentaires et séparation soumission/validation.

Ces tests de domaine ne prouvent pas encore l’isolation des futures API, la tenue en charge, le fonctionnement GPS ou mobile. Aucun écran V2, stockage V2 ou remplacement des anciennes routes n’est livré à ce stade.

## Plan de remplacement

1. Schéma V2 normalisé, migration additive et tests API tenant + affectation. Préserver l’historique, sans conversion automatique des rapports.
2. Préparation de campagne : sélection tableau/carte, liste paginée, affectation par visite, délégation facultative, formulaire choisi, contrôles avant lancement et snapshot.
3. Sessions terrain, brouillons locaux, preuves de présence et dérogations. Politique hors connexion explicite avant exploitation externe.
4. Réponses validées côté serveur, pièces privées, envoi idempotent et reprise réseau.
5. File de validation, compléments versionnés, notifications privées et contre-visites.
6. Synthèse et statistiques sur constats validés, puis bascule contrôlée de l’ancien écran.
7. Rapprochement avec la boîte citoyenne, sans mélange des populations ni divulgation des concurrents. Le benchmark citoyen devra être corrigé avant d’en présenter la nouvelle comparaison.

Mise à jour du 26 octobre 2026 : le sprint de fondation a depuis été implémenté. Voir la section « Sprint 1 — fondation livrée » de BLACK-BARIL-MISSIONS-V2.md pour les migrations appliquées, les API de brouillon et les limites exactes. L’audit ci-dessus décrit l’état initial ; l’ancien module reste inchangé.
