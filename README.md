# BLACK BARIL

Application de gestion et d'observation des stations-service : portail enseigne,
interface mobile et super-administration. Le projet utilise le **Next.js App Router**,
React, TypeScript, Tailwind CSS, les composants shadcn/Radix, Zustand, Leaflet et
Prisma avec PostgreSQL. L'ancien fichier SQLite est conservé comme archive de migration.

## Reprise locale sous Windows

Exécuter ces commandes dans PowerShell, depuis le dossier du projet :

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tooling/windows.ps1 install
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tooling/windows.ps1 setup:local
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tooling/windows.ps1 db:generate
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tooling/windows.ps1 dev
```

Le lanceur utilise Node.js pour les tâches et Bun pour l'installation des dépendances.
Il privilégie les outils portables de `local-tools/` lorsqu'ils sont présents,
sinon les exécutables Node.js et Bun du PATH. Les outils préparés sur ce poste sont
Node.js 22.23.3, Bun 1.3.6 (variante baseline) et Git 2.56.0.2. Ils ne sont pas versionnés.
Sur un autre poste, installer Node.js 22 et Bun 1.3.6 avant ces commandes.

L'installation conserve les versions de `bun.lock` avec `--frozen-lockfile`.
Le serveur de développement utilise le port 3001 : <http://localhost:3001>.
Dans VS Code, la tâche **BLACK BARIL : développement local** lance la même commande.

Pour une instance de recette distincte, choisir explicitement un autre port et une autre base :

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tooling/start-postgresql-qa.ps1 -Port 3002
```

Ce dernier lanceur requiert une copie de restauration préparée ; ne pas lancer deux serveurs Next.js de ce même dossier simultanément.

`setup:local` crée `.env` à partir de `.env.example` s'il est absent, puis crée un
secret de session aléatoire dans `.env.local` si aucun secret n'est configuré.
Cette préparation est également exécutée avant `dev`. `.env.local` est ignoré par Git.
Conserver sa valeur entre les démarrages pour conserver la validité des sessions.

## Base existante

`prisma/schema.prisma` définit 71 modèles. Le service PostgreSQL local doit être démarré.
Le fichier `.env.local`, ignoré par Git, contient les URL de connexion réelles.
Le fichier `.env` de cet ancien clone est versionné et conserve uniquement des valeurs d'exemple.
Exemple à adapter sur un nouveau poste :

```dotenv
DATABASE_URL="postgresql://black_baril_app:CHANGE_ME@127.0.0.1:5432/black_baril?schema=public&connection_limit=5&pool_timeout=30"
DIRECT_DATABASE_URL="postgresql://black_baril_owner:CHANGE_ME@127.0.0.1:5432/black_baril?schema=public"
```

`DATABASE_URL` utilise le compte applicatif ; `DIRECT_DATABASE_URL` utilise le propriétaire du schéma
pour les migrations. Ne pas utiliser le compte administrateur PostgreSQL comme compte applicatif.
La base existante est `black_baril` ; ne pas la recréer pour démarrer le projet.
`db/custom.db` et sa copie cohérente dans `local-recovery/postgresql-*/source.db` restent des archives,
et ne reçoivent plus les écritures de l'application. Les anciens scripts de maintenance SQLite
ne constituent plus une procédure de reprise de la base active.
`db:generate` génère le client Prisma sans modifier les données.
Les commandes `db:push`, `db:migrate` et `db:reset` ne font pas partie de la procédure
de reprise : elles modifient le schéma ou les données et nécessitent un travail séparé.

`tooling/run-local.mjs` charge les connexions privées pour les tâches Node et Prisma,
sans remplacer les variables d'un processus de recette explicite. Pour vérifier l'état
des migrations avec cette configuration :

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tooling/windows.ps1 db:status
```

Une sauvegarde préalable de ce poste se trouve dans
`local-recovery/baseline-20261016-082038.zip`. Ce dossier est ignoré par Git.

La migration PostgreSQL conserve les identifiants et les personnalisations. Son historique est
dans `prisma/migrations/20261020_postgresql_baseline` ; ne pas relancer l'outil de transfert sur une base existante.
Les nouvelles sauvegardes sont des archives PostgreSQL dans `db/backups` ; leur restauration
se fait dans une nouvelle base avec `tooling/restore-postgresql.mjs`, puis nécessite une vérification
et une bascule explicite. Aucune sauvegarde automatique n'est encore planifiée.

## Vérifications et compilation

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tooling/windows.ps1 typecheck
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tooling/windows.ps1 lint
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tooling/windows.ps1 build
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tooling/windows.ps1 start
```

`build` prépare la sortie standalone et y copie les ressources statiques ; `start`
utilise cette sortie et requiert donc un build préalable. Ces commandes ne constituent
pas une procédure de déploiement validée.

Le dépôt présente encore une dette TypeScript et des routes qui utilisent des modèles
Prisma absents. `next.config.ts` conserve actuellement `ignoreBuildErrors: true` :
un build réussi ne garantit donc pas un contrôle TypeScript réussi.
Les règles ESLint existantes sont également permissives.

## Repères dans le code

- `src/app/page.tsx` : point d'entrée de l'interface et sélection des espaces.
- `src/app/api/` : routes HTTP du serveur.
- `src/components/` : écrans et composants métier.
- `src/lib/` : services partagés, dont l'authentification.
- `prisma/schema.prisma` : modèle de données.
- `mini-services/` : services auxiliaires de veille et de notifications.

Le démarrage ci-dessus ne lance pas les mini-services. Leur configuration, qui contient
encore des chemins propres à l'ancien environnement, reste à adapter.

## Ordre de reprise

1. Valider le démarrage local et le parcours connexion → portail → liste des stations.
2. Corriger les erreurs TypeScript du parcours actif et les routes incompatibles avec
   le schéma Prisma ; identifier explicitement les anciennes fonctionnalités à retirer.
3. Vérifier les autorisations des API et la configuration d'authentification.
4. Relier les promotions et les autres formulaires simulés à une persistance réelle.
5. Finaliser les réservations Média, puis vérifier les parcours mobile et super-admin.
6. Réactiver les contrôles de compilation bloquants et préparer le déploiement.

Le journal historique est dans `worklog.md`. Ses anciens résultats de tests concernent
l'environnement de l'époque ; ils ne remplacent pas une validation sur ce poste.

## Programmation des rapports

L’onglet **Rapports → Programmations** accepte des comptes de l’enseigne sélectionnés individuellement et des adresses externes. Une configuration est enregistrée en pause. **Tester sur mon adresse** génère un rapport et capture un courriel dans le journal privé de l’enseigne. Ce test se fait uniquement dans BLACK BARIL.

Pour tester les échéances du planificateur, configurer `REPORT_EMAIL_MODE=capture` et `REPORT_WORKER_SECRET` (au moins 32 caractères) dans `.env.local`, puis redémarrer l’application. Activer une programmation en recette et laisser tourner `node tooling/run-report-worker.mjs` depuis la racine du dépôt. L’option `--once` traite les échéances dues et quitte.

Pour les envois réels, vérifier le domaine expéditeur dans Resend et définir `REPORT_EMAIL_MODE=resend`, `REPORT_EMAIL_FROM`, `REPORT_EMAIL_API_KEY`, `REPORT_EMAIL_PUBLIC_URL` (HTTPS), `REPORT_LINK_SECRET` et `REPORT_WORKER_SECRET`. Les deux secrets doivent être distincts et comporter au moins 32 caractères. Faire tourner le planificateur sous supervision et activer les programmations voulues depuis le module. Une programmation activée en recette doit être réactivée en mode réel.

L’heure des programmations est celle de Tunis. Une échéance mensuelle réglée aux 29–31 tombe le dernier jour des mois plus courts. La veille hebdomadaire couvre les sept jours précédents. La veille mensuelle couvre le mois civil précédent. Les rapports Réseau et Concurrence capturent l’état du référentiel à l’exécution.

Le journal distingue la capture, l’acceptation par le fournisseur, l’échec et le retrait d’un destinataire. L’acceptation du fournisseur indique que le message a été pris en charge. Les liens externes sont individuels, signés et valables sept jours. Le retrait d’une adresse de sa programmation révoque son lien. Les liens internes exigent le compte destinataire et le périmètre du rapport.
