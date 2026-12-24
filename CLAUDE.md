# BLACK BARIL — règles du dépôt

Observatoire des stations-service en Tunisie. Portail enseigne, espace agent terrain,
espace citoyen, super-administration. Next.js App Router, React, TypeScript, Tailwind,
shadcn/Radix, Zustand, Prisma, PostgreSQL 18 avec PostGIS, MapLibre et Leaflet.

Ce fichier porte les règles non négociables et les pièges déjà payés. Le détail est
dans `docs/`. Le journal est dans `worklog.md`.

## Démarrer

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tooling/windows.ps1 dev
```

Serveur de développement sur le port 3001. Les connexions réelles sont dans `.env.local`,
ignoré par Git. **`.env` est versionné et ne contient que des valeurs d'exemple.**

## Les cinq règles

### 1. L'isolation entre enseignes ne se contourne pas

`src/lib/tenant/prisma-scope.ts` filtre chaque lecture et chaque écriture sur les modèles
privés, y compris dans les `select` et `include` imbriqués. Un identifiant reçu dans une
URL, un formulaire ou le stockage du navigateur ne remplace jamais le contexte de session.

- `db` est le client à utiliser partout.
- `platformDb` est le client **non protégé**. Son import doit être justifié et limité
  à la maintenance plateforme ou à une capacité publique explicite.
- Toute requête SQL brute contourne la garde : elle porte son propre filtre `tenantId`.
- Un nouveau modèle doit être classé dans `src/lib/tenant/models.ts`, sinon il est refusé.

La garde est applicative. Il n'y a pas encore de Row-Level Security en base : c'est le
chantier de sécurité à venir, et d'ici là une seule erreur de code suffit à ouvrir une brèche.

### 2. Le socle commun et les données d'enseigne ne se mélangent pas

Le socle — stations, faces publicitaires, découpage administratif — est maintenu par la
plateforme et **lu seul** par les enseignes. Une enseigne ne modifie jamais une ligne du
socle : elle crée une personnalisation dans `TenantCatalogValue`, privée, superposée à la
lecture. Ses créations propres sont privées aussi.

`src/lib/tenant/socle-cache.ts` garde le socle en mémoire quelques dizaines de secondes.
**Ne jamais y placer une donnée d'enseigne** : ce cache est partagé entre tous les espaces.
Après une écriture plateforme sur une station, appeler `invalidateSocle()`.

### 3. Les stations ne se créent et ne se déplacent que par la plateforme

Les stations ne bougent pas dans la réalité : elles ouvrent, ferment, se rénovent ou
changent d'enseigne. Une correction de position est une action plateforme, tracée dans
`StationHistory` avec son auteur et sa source.

Toute donnée importée porte sa provenance et son niveau de confiance. Une position
non vérifiée sur le terrain ne doit pas peser dans un calcul géographique présenté
comme fiable.

### 4. On joint par les codes, jamais par les noms

« Le Kef » et « Kef », « Beja » et « Béja », « Kebili » et « Kébili » désignent le même
territoire et ont déjà produit de fausses jointures. Le découpage officiel fait foi :
**six districts, vingt-quatre gouvernorats, deux cent soixante-dix-neuf délégations**
(`src/lib/tenant/districts.ts` et la table `AdministrativeArea`).

Le rattachement d'une station à son territoire se fait par `ST_Contains`, pas par son
champ texte. Une station qui ne tombe dans aucune délégation signale une coordonnée fausse.

### 5. Rien n'est supprimé sans trace

Pas de suppression physique d'une station. Un statut, un archivage, une file de
vérification — jamais un `DELETE`. Les scripts de données écrivent une sauvegarde
avant d'appliquer et produisent un rapport.

## Pièges déjà payés

**Le chargement de l'environnement.** Dans un fichier `.mjs`, les `import` sont évalués
avant le corps du module : importer `@prisma/client` statiquement lui fait charger le
`.env` versionné et ses valeurs d'exemple. Charger `.env.local` **puis** importer
Prisma dynamiquement. Voir `tooling/rattachement-spatial.mjs`.

**La fusion du socle en mémoire.** `src/lib/db.ts` charge le catalogue entier puis filtre,
trie et pagine en JavaScript. Le cache rend la chose supportable ; la vraie correction
est une vue SQL. Ne pas ajouter de nouveau chemin de lecture sur ce modèle.

**Les contrôles sont désactivés.** `next.config.ts` porte `ignoreBuildErrors: true` et
ESLint est permissif : **un build qui passe ne prouve rien.** Lancer `typecheck`
explicitement avant d'annoncer qu'une tâche est finie.

**Des routes anciennes visent des modèles absents** du schéma (`Promotion`, `AdCampaign`,
`AdPanel`, `OpportunityZone`). Elles ne sont pas un modèle à suivre.

## Outils de données

| Script | Rôle |
|---|---|
| `tooling/create-postgresql-backup.ts` | Sauvegarde horodatée dans `db/backups`. À lancer avant toute écriture de masse. |
| `tooling/rattachement-spatial.mjs` | Rattache les stations à leur gouvernorat et délégation par PostGIS. Signale les positions hors découpage et les écarts avec le texte saisi. `--csv`, `--apply`. |
| `tooling/replace-staroil.mjs` | Réalignement du référentiel Staroil sur la liste officielle. Propose, une personne valide, puis applique. `--plan`, `--verifier`, `--apply`. |
| `tooling/restore-postgresql.mjs` | Restauration dans une base neuve, suivie d'une bascule explicite. |

Un script de données propose d'abord et n'écrit qu'ensuite. Il ne devine pas au moment
d'écrire : il applique ce qu'une personne a validé.

## Conventions

- Le code, les commentaires et l'interface sont en français.
- Les commentaires expliquent **pourquoi**, pas ce que le code fait déjà lire.
- `local-tools/` contient des scripts à usage unique d'anciennes sessions. Ne pas s'en
  inspirer, ne pas en ajouter.
- Avant d'annoncer qu'une tâche est finie : `typecheck`, puis vérifier que l'isolation
  tient encore si le chemin des données a été touché.

## Documents de référence

- `docs/BLACK-BARIL-ISOLATION-TENANTS.md` — frontière entre espaces
- `docs/BLACK-BARIL-MATRICE.md` — modules, actions et périmètres
- `docs/BLACK-BARIL-PRESSION-ET-EQUIPEMENT.md` — analyse territoriale et concurrentielle
- `docs/BLACK-BARIL-ARBORESCENCE.md` — écrans et menu
- `docs/BLACK-BARIL-POSTGRESQL.md` — base de données

## Cahiers des charges repris de STRATEXA

`docs/CAHIERS-STRATEXA.md` indexe deux modules realises sur STRATEXA dont la
mecanique sert de reference : le Mission Builder (controle terrain) et le
simulateur publicitaire. Ils decrivent une implementation SQLite : la
mecanique se reprend, la couche de donnees ne se copie pas. Le fichier liste
aussi les ecarts avec nos arbitrages, a relire avant de construire.

## Couleurs et jetons — UN SEUL THÈME

`src/styles/black-baril-jetons.css` est l'unique endroit où une couleur est
définie : un seul bloc `:root`, sans mode sombre, sans classe de thème, sans
sélecteur `[data-theme]`. Ne jamais en réintroduire : le projet en a empilé
cinq, et leurs variables se redéfinissaient en boucle (fonds transparents,
bordures sans couleur), d'anciens thèmes se réactivant quand une classe
portait leur nom.

- Un composant n'écrit jamais une couleur : il utilise un jeton.
- On ne redéfinit pas un `--c-*` ailleurs que dans ce fichier, même localement.
- Les variantes Tailwind `dark:` ne s'activent jamais (aucune classe `dark`).
- Les couleurs d'enseigne se résolvent par `src/lib/enseigne-couleurs.ts` ;
  elles sont fixes pour tous les tenants (une couleur suit l'entité).
- Avant de livrer une modification de feuille de style : vérifier qu'aucune
  variable ne se référence en boucle.
