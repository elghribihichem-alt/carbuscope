# BLACK BARIL — Répartition historique et Matrice du tenant

Décision du 17 octobre 2026 : répartir les anciennes données entre Agil, TotalEnergies, Shell, OLA et Staroil, puis faire de la Matrice le contrôle central des accès de chaque enseigne.

## Répartition des anciennes données

Le script `tooling/assign-legacy-tenants.mjs` produit un plan sans modification ; `--apply` applique ce plan après une sauvegarde SQLite cohérente. Il ne déplace que les enregistrements dont `tenantId` était vide. Les propriétaires déjà établis restent inchangés.

Les relations privées forment des groupes indivisibles : hub avec services, véhicules, interventions, conversions et réglages ; point Shadow avec ses mises à jour ; agent, missions et visites liées. Un propriétaire existant ou un indice d’enseigne est prioritaire ; sinon, la répartition autorisée équilibre les groupes d’un même métier entre les cinq enseignes. Cette affectation administrative ne certifie pas une appartenance historique réelle. Le journal distingue les motifs `PARENT_OWNER`, `EXISTING_BRAND_HINT` et `USER_AUTHORIZED_DISTRIBUTION`.

3 225 enregistrements sont affectés sur la base de travail. Les neuf hubs sont répartis 1 / 2 / 2 / 2 / 2, leurs dépendances restent avec leur propriétaire. Un ancien `MediaMemberSetting` sans utilisateur client rattachable est conservé côté plateforme : lui inventer un propriétaire ne créerait pas un compte valide. Les 2 985 stations et les faces du référentiel commun ne sont pas redistribuées.

Rapport précis, affectation par identifiant et sauvegarde : `local-recovery/legacy-allocation-applied.json`, `legacy-allocation-backup-*.db`. Chaque affectation est également inscrite dans `TenantDataAudit` avec son état avant/après. Ne pas réexécuter un seed pour repeupler les espaces.

## Fonctionnement de la Matrice

- 18 modules et six actions : consulter, créer, modifier, supprimer, exporter, administrer. Les actions correspondent aux fonctions disponibles de chaque module ; cocher une action ne crée pas une fonction métier absente.
- Neuf profils initiaux par enseigne : administrateur garant, direction générale, réseau, commerciale, marketing, expansion, veille, agent terrain et observateur. Les profils ordinaires peuvent être créés, dupliqués, renommés et modifiés ; un profil vide peut être supprimé.
- Les comptes existants sont affectés aux profils selon leur ancien rôle. La direction générale et l’observateur consultent largement ; l’observateur n’a pas de mutation ni d’export. Le rôle historique n’est pas modifié par une affectation Matrice.
- Affectation d’un profil et activation/suspension d’un accès tenant sur les comptes réels. La création de nouvelles identités reste du ressort de la plateforme. Un compte nouvellement créé sans affectation Matrice ne reçoit aucun accès tenant implicite.
- Interrupteurs de modules pour toute l’enseigne. La désactivation conserve les données et bloque les appels API. Elle ne modifie ni l’abonnement commercial ni les permissions d’une autre enseigne.
- Un compte garant et son profil protégé restent disponibles pour administrer la Matrice. Il n’est pas possible de les désactiver ou de modifier leur affectation depuis cet écran. La Matrice ne peut pas être désactivée globalement. Le transfert du garant relève pour l’instant d’une opération de plateforme, à tracer séparément.
- Contrôle de version pour éviter qu’un administrateur écrase silencieusement la modification d’un autre. Mutation et événement d’audit sont transactionnels.

L’interface est accessible sous **Administration → Matrice**, avec les volets **Profils et droits**, **Utilisateurs**, **Modules** et **Historique**. Le journal présente les 50 derniers événements, avec auteur, date et états avant/après. Les anciennes commandes fictives de gestion des utilisateurs des paramètres ne sont plus présentées comme une administration réelle.

## Frontières et périmètres

L’identité du tenant vient de la session signée, jamais du formulaire. Les requêtes de profils et affectations incluent le tenant ; la relation SQL entre membre et profil inclut également `tenantId`. Un profil étranger, un utilisateur étranger, une version périmée ou une tentative de verrouillage du garant sont refusés.

Les méthodes API métier passent par `withMatrix` et une classification explicite des routes. Les routes de plateforme gardent leur garde super administrateur. Les entrées publiques, la connexion et les partages par jeton ont des exceptions explicites et conservent leur validation propre. Les lectures publiques du catalogue de démonstration restent disponibles ; le périmètre d’une session ne rend donc pas confidentiel un renseignement déjà public.

Les profils peuvent limiter **le référentiel stations** à toute la Tunisie, au réseau de leur enseigne, ou à une sélection de gouvernorats. Le filtre s’applique après fusion du socle et des personnalisations, avant listes, détails, cartes et calculs basés sur ces stations. Les créations, déplacements et remises au socle hors périmètre sont refusés. Les faces publicitaires conservent leurs règles propres de visibilité et de périmètre ; les missions affectées personnellement et un périmètre géographique universel pour tous les modules ne sont pas encore implémentés. Le profil Agent ne doit pas être présenté comme limité à ses seules missions.

Les menus suivent les capacités serveur. Un rafraîchissement des capacités à l’ouverture, au retour de focus, après modification locale et toutes les 30 secondes actualise l’interface. Les API relisent la Matrice sur chaque requête : la révocation ne dépend pas de ce délai d’affichage. La vue métier est remontée quand sa révision change pour éliminer les listes privées obsolètes.

Les exports de stations passent par une route serveur qui vérifie le droit d’export et le périmètre des identifiants demandés. Les autres routes d’export existantes sont soumises à l’action export. Un droit d’export ne peut pas empêcher un utilisateur de recopier des données qu’il peut légitimement consulter. L’export `.xls` historique reste un CSV portant cette extension ; un véritable XLSX reste un chantier distinct.

## Stockage et migration

Trois tables : `TenantAccessProfile`, `TenantMemberAccess`, `TenantAccessConfig`. La migration additive `tooling/migrate-tenant-matrix.ts --apply` sauvegarde la base, crée les tables/index et initialise uniquement les affectations absentes. Elle ne réécrit pas les profils personnalisés lors d’une relance. Les index des mois Shadow et références de contrats deviennent uniques par tenant, afin d’éviter les collisions entre enseignes.

Les accès explicites à `platformDb` restent réservés aux dépôts contrôlés de la Matrice et à la maintenance. L’isolation repose sur les contrôles applicatifs et les relations SQL ; ce n’est pas une politique RLS de base de données. Le journal `TenantDataAudit` reste protégé en ajout uniquement par les déclencheurs SQLite ; un administrateur capable de modifier le schéma conserve un pouvoir supérieur. Les anciens autres journaux ne sont pas tous immuables.

## Vérification et limites

Les essais de mutation ont lieu sur une copie SQLite isolée. `tooling/check-tenant-matrix.ts` vérifie les profils, affectations, périmètres stations, refus étrangers, garant, conflits, révocation, audit et classification des routes. La recette Chrome/API contrôle les droits directs d’un compte réellement connecté, y compris création distincte de modification et accès à un module désactivé. Les tests de permissions stations utilisent aussi la politique Matrice.

Ce lot ne corrige pas tous les anciens modules incompatibles avec le schéma ni toute la dette TypeScript du projet. Il ne constitue pas une validation de production de l’ensemble du SaaS. Les quotas d’abonnement, la gestion complète des identités/invitations, l’affectation personnelle des missions et la généralisation des périmètres restent des lots suivants.

### Résultats du lot

- Migration réelle : 3 225 affectations historiques, 45 profils et 16 affectations utilisateur, dans cinq enseignes. Rapport `matrix-real-integrity.json` : 2 985 stations, aucun parent privé d’un autre tenant, aucune violation de clé étrangère.
- Recette intégration réussie ; classification et garde sur 278 méthodes API. Registre Prisma : 71 modèles, aucun non classifié.
- Recette Chrome/API sur copie réussie : droits directs, périmètre Tunis, création sans modification, module désactivé, révocation d’une session ouverte, profil étranger refusé ; interface ordinateur/mobile sans débordement ni erreur JavaScript dans le parcours testé. Rapport `matrix-browser-qa.json`.
- TypeScript ciblé : 36 fichiers sans diagnostic, puis deux fichiers d’authentification vérifiés après ajout des capacités dans les réponses de connexion/2FA. ESLint ciblé et `git diff --check` réussis. Ce n’est pas une validation TypeScript globale.
- Sauvegardes réelles de ce lot : `legacy-allocation-backup-1792276617064.db`, puis `matrix-backup-1792276822405.db`, dans `local-recovery/`. Les essais d’écriture restent dans une copie séparée. Aucun commit/push.

Vérification finale sur la base de travail : Matrice réelle affichée sur ordinateur et mobile, neuf profils et neuf comptes Agil, aucun profil de recette, aucune erreur JavaScript dans ce parcours (`matrix-live-ui.json`). Export de station autorisé : HTTP 200 ; même appel anonyme : HTTP 401 (`matrix-export-qa.json`). Les lectures publiques B2C utilisent explicitement le socle, sans personnalisation privée d’une session connectée. Le copilote mobile conserve par ailleurs ses anciennes dépendances de configuration à réparer ; aucun appel IA externe n’a été réalisé pour ce contrôle.

L’application de travail est redémarrée sur http://localhost:3001. Le lien direct Matrice s’ouvre au chargement : http://localhost:3001/#mode=portail&espace=portail&portail=matrix. La navigation interne utilise le menu ; la restauration des fragments d’URL est faite au chargement.
