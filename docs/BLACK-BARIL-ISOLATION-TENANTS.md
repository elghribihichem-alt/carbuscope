> Mise à jour : répartition de 3 225 anciennes données métier et Matrice opérationnelle. Référence actuelle : [BLACK-BARIL-MATRICE.md](BLACK-BARIL-MATRICE.md). Les paragraphes historiques ci-dessous décrivent la première phase de quarantaine.

﻿# BLACK BARIL — isolation des espaces de travail

État du lot : 17 octobre 2026. Décision validée par l’utilisateur : les champs non personnalisés suivent le référentiel commun ; les modifications d’une enseigne restent privées.

## Modèle retenu

`User.tenantId` référence l’identifiant stable `Brand.id`. La session signée contient l’identité de l’utilisateur ; le serveur résout son tenant depuis la base. Un identifiant reçu dans une URL, un formulaire ou le stockage du navigateur ne peut pas remplacer ce contexte. `brandSlug` reste présent pour la compatibilité des écrans existants ; il ne constitue plus la frontière de partitionnement.

Il faut distinguer le tenant et la marque décrite : une station Shell conserve son `Station.brandId`, tandis qu’un tenant Total peut personnaliser sa propre vue de cette station. L’identité de la station reste commune ; ses champs privés sont attachés au tenant qui les a modifiés.

La lecture effective combine trois sources : le référentiel BLACK BARIL ; les champs personnalisés de l’enseigne ; ses créations privées. Une mise à jour du socle est visible pour les champs non personnalisés. Un champ explicitement personnalisé reste conservé, y compris une valeur vide ou nulle. Une remise au socle peut retirer un champ personnalisé sans toucher aux autres.

## Réalisation

- **Stations et faces publicitaires** : `TenantCatalogValue`, clé composée tenant/type/entité, valeurs JSON, version et distinction OVERRIDE/PRIVATE. Les éditions tenant ne modifient plus les tables communes. La création d’une station par un tenant reste privée. La création d’une nouvelle face du référentiel demeure une action plateforme ; les champs éditables d’une face peuvent être personnalisés selon les rôles existants.
- **Lectures cohérentes** : les requêtes Stations et MediaFace, leurs filtres, tris, compteurs et regroupements s’appliquent aux données fusionnées. Les simulations et exports qui utilisent ces lecteurs reçoivent la vue du tenant. Le lecteur implémente les formes de requêtes utilisées ici ; `cursor` et `having` sont refusés explicitement. Il ne remplace pas toutes les fonctions de Prisma.
- **Données opérationnelles** : 28 modèles reçoivent un `tenantId`, avec filtre Prisma commun sur les lectures et écritures : rapports, calculs, alertes personnelles, notifications, agents, missions/tâches/visites, recensements Shadow et alertes Radar, franchise, hubs/services/clients/interventions/conversions/paramètres, préférences média, simulations, partages et filtres sauvegardés. Les rattachements à un parent d’un autre tenant sont refusés ; les lectures relationnelles sont aussi filtrées.
- **Références privées** : codes d’agents, codes de hubs, codes de points Shadow et plaques de véhicules sont uniques dans leur tenant. Deux enseignes peuvent réutiliser la même référence sans collision. Les relations internes utilisent les identifiants des enregistrements.
- **Registre de modèles** : les 68 modèles du schéma sont classifiés. Les anciennes tables de réglages personnels/enseigne et de facturation gardent un filtre explicite sur leur clé historique. Un nouveau modèle non classifié est refusé côté client par défaut.
- **Plateforme** : les 33 routes `/api/super/*` exigent une session de super administrateur. Les lectures d’identités via le client applicatif sont limitées au tenant ; les fonctions d’authentification utilisent un accès explicite séparé. La maintenance du socle commun est réservée à la plateforme.
- **Journal** : les personnalisations et leur audit sont enregistrés dans une transaction. Les déclencheurs SQLite bloquent les UPDATE et DELETE de `TenantDataAudit`. Cela protège ce journal depuis l’application et le client SQL ordinaire ; ce n’est pas une preuve d’inviolabilité face à un administrateur capable de modifier le schéma. Les autres journaux historiques restent à uniformiser.
- **Caches et navigateur** : cache de catalogue limité à la requête ; cache Shadow séparé par tenant ; espace métier remonté lors d’un changement de compte.

Les exceptions au contexte connecté sont explicites : retour de candidature publique validée vers le tenant destinataire, statistiques publiques de réputation calculées par le serveur et rapport média partagé par un jeton de lecture seule. L’énumération des comptes de démonstration est désactivée en production. La configuration locale reste une démonstration, avec des identifiants publics ; elle ne constitue pas une configuration de production prête à publier.

## Migration et conservation

Le script `tooling/migrate-tenant-isolation.mjs --apply` crée une sauvegarde SQLite cohérente avec `VACUUM INTO` avant toute évolution. Il ajoute les champs, relations et index, crée les tables de personnalisation et d’audit, puis rattache uniquement les données dont l’appartenance peut être déduite d’une enseigne ou d’un parent connu. Les rattachements parent/enfant incohérents sont écartés de l’espace client.

Les anciennes données non rattachables restent conservées, avec `tenantId = NULL`, visibles à la plateforme. Elles ne sont pas copiées arbitrairement chez les clients. C’est notamment le cas des neuf hubs de démonstration et de leurs clients/interventions, des anciens relevés Shadow et de plusieurs rapports. Un travail de qualification et d’affectation reste nécessaire avant leur diffusion aux enseignes.

Les sauvegardes et rapports de migration sont dans `local-recovery/tenant-backup-*.db` et `tenant-migration-*.json`. Ne pas remplacer cette procédure par une réinitialisation, un seed ou un `db push` aveugle.

## Interface

La barre supérieure permanente est retirée. Le logo BLACK BARIL figure en haut de la sidebar ; sa répétition en bas est supprimée. Compte et langue restent accessibles dans la sidebar ; le panneau **Mon espace** rassemble espaces produit, notifications et paramètres de session. Sur mobile, les commandes flottantes ouvrent le menu et ce panneau. Les rubriques existantes sont conservées en attendant la palette CSS et la future réorganisation demandée.

## Contrôles

Les tests de mutations sont exécutés sur une copie SQLite isolée, pas sur les données de travail. Les rapports détaillés sont dans `local-recovery/tenant-isolation-qa.json`, `tenant-browser-qa.json`, `tenant-types-targeted.log` et `tenant-lint.log`.

Le test `tooling/check-tenant-isolation.ts` vérifie : deux tenants sur une même station ; héritage des champs du socle ; filtre/compteur/regroupement ; remise au socle ciblée ; création privée ; face publicitaire privée ; rapports privés et forçage tenantId ; réutilisation de codes/plaques ; parent étranger ; refus anonyme/observateur ; protection de l’audit. Une recette API distincte vérifie la détection et l’acquittement des alertes Radar pour deux tenants, avec refus des acquittements étrangers. Les quatre tests de rôles de `tooling/check-station-permissions.mjs` sont également conservés.

## Limites et suite

La Matrice initiale des modules/actions et du périmètre stations est maintenant réalisée : voir [BLACK-BARIL-MATRICE.md](BLACK-BARIL-MATRICE.md). Ce lot ne certifie pas l’ensemble des API historiques ni toute la dette TypeScript. Plusieurs anciennes routes utilisent des modèles absents du schéma actuel (`Promotion`, `AdCampaign`, `AdPanel`, `OpportunityZone`, etc.) ; elles nécessitent un lot distinct. Tous les référentiels ne disposent pas encore d’un éditeur de personnalisation tenant. L’API de remise au socle est disponible ; son intégration graphique complète reste à prévoir.

Les anciennes données métier sans propriétaire ont été réparties entre les cinq enseignes sur instruction explicite de l’utilisateur ; voir le rapport de répartition et ses motifs dans le document Matrice. Un paramètre personnel non rattachable reste conservé côté plateforme. Il faut ensuite formaliser publication du socle, validation des propositions, archivage des références, rôles et conservation des journaux. Enfin, les éléments CSS de l’utilisateur permettront de reprendre l’organisation visuelle et les menus sans modifier la frontière entre les tenants.

### Clôture de la vérification locale — 17 octobre 2026

Recette en lecture sur la base de travail réussie : 2 985 stations, connexion normale, liste média disponible, accès plateforme refusé au tenant, interface desktop/mobile et absence de top bar vérifiées ; aucune erreur JavaScript dans ce parcours. Aucun enregistrement métier lors de cette recette (connexion et audit d’authentification uniquement). Rapport : local-recovery/tenant-live-smoke.json ; captures black-baril-live-1440.png et black-baril-live-390.png.

Dernier contrôle TypeScript ciblé : 11 fichiers, zéro diagnostic ; contrôle précédent : 46 fichiers, zéro diagnostic. ESLint des derniers fichiers modifiés et git diff --check réussis. Ces résultats ne valent pas validation TypeScript globale ni certification de toutes les anciennes routes. Application relancée sur la base de travail : http://localhost:3001.
