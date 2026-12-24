# BLACK BARIL — Navigation et fusion Stations

État du lot au 17 octobre 2026. L’arborescence proposée a été approuvée par l’utilisateur et appliquée.

## Navigation livrée

Six groupes : Pilotage ; Réseau et expérience client ; Territoires et développement ; Opérations terrain ; Marketing et communication ; Administration. Les groupes s’ouvrent et se ferment avec animation, respectent la préférence de mouvement réduit et utilisent des boutons accessibles au clavier. Les icônes restent visibles dans le rail replié ; le mobile dispose du même menu dans un panneau coulissant.

Une entrée par module. Le tableau de bord rassemble la vue territoriale et la qualité/activité. Les six calculateurs, les six sections et 28 volets de Shadow Market, ainsi que les huit outils du back-office sont accessibles par des onglets dans leurs pages. Les restrictions de rôles existantes des modules sont conservées. Aucun écran factice « Matrice » ou « Journal immuable » n’a été ajouté.

La carte nationale reste accessible depuis Mes stations. Les promotions ont leur propre entrée ; les données et intégrations conservent l’espace API existant. Les anciennes destinations portail/dashboard et portail/stations sont dirigées vers les vues communes.

## Référentiel Stations commun

Trois périmètres : Mon enseigne ; Toutes les enseignes ; Concurrents uniquement. Cette dernière vue comprend les autres enseignes et les indépendants, y compris les stations sans enseigne. Les compteurs proviennent du référentiel local et non de chiffres commerciaux supposés : Agil 1 230 ; national 2 985 ; autres réseaux/indépendants 1 755 lors de la recette.

Le chargement paginé récupère toute la liste, sans troncature à 400. Recherche (y compris l’enseigne), statut, gouvernorat, tri, pagination, exports, sélection et comparaison sont communs aux trois périmètres. Changer de périmètre vide la sélection pour éviter une action sur des lignes invisibles ; les filtres sont conservés lorsqu’ils sont applicables.

Les présentations Tableau, Cartes et Par gouvernorat partagent les mêmes données, filtres et sélection. Le regroupement porte sur les stations de la page courante, avec une mention explicite. L’ancien composant PortalStations est désormais une passerelle vers StationsTab : plus de seconde logique de chargement ou d’édition.

Les photos sont éditables par URL ; le carrousel de quatre images génériques prétendument officielles n’est pas repris. L’indicateur de complétude conserve quatre critères de 25 % : photo, au moins trois services, adresse de plus de cinq caractères, vérification de moins de 12 mois. Il mesure les champs renseignés, pas la fiabilité des informations. Une fermeture exige une confirmation dans le formulaire ; aucune suppression de station n’est proposée. Les messages de sauvegarde décrivent un enregistrement direct avec historique, sans promettre un circuit de validation absent.

## Droits traités dans ce lot

Le tenant provient de la session signée. Le sélecteur d’enseigne est réservé au super administrateur ; les autres comptes voient leur enseigne. Les rôles ADMIN, NETWORK et DG peuvent créer/modifier leurs stations. Le super administrateur conserve la gestion nationale. Les autres rôles autorisés à lire le réseau disposent du référentiel en consultation. Le serveur refuse les écritures sans session (401) ou hors périmètre (403). Auteur et provenance de l’historique sont déterminés côté serveur. L’historique interne d’une fiche n’est renvoyé qu’à son tenant et à la plateforme.

Cette protection porte sur POST /api/stations et PATCH /api/stations/[id]. Elle ne constitue pas un audit de toutes les API, ni une Matrice complète. Le référentiel de lecture reste public comme auparavant. L’historique existant n’est pas encore un journal techniquement immuable et les mutations/historiques ne sont pas encore regroupés dans une transaction unique : points à traiter dans le lot Matrice et cycle de vie.

## Vérifications

- Recette navigateur : trois périmètres et compteurs, refus concurrent 403 et anonyme 401, historique concurrent masqué, recherche, tri/statuts/gouvernorat, comparaison, export CSV et pagination.
- Fiche latérale : fermeture clavier et retour du focus ; formulaire ouvert puis annulé sans modification de station.
- Largeurs 390, 768, 1 366 et 1 600 px ; fiche mobile et mouvement réduit ; erreur réseau simulée puis reprise.
- Vues Cartes/Gouvernorats/Tableau : sélection conservée ; photo et confirmation de fermeture présentes sans sauvegarde.
- Navigation : deux vues du dashboard, six calculateurs, 28 volets Shadow, huit outils qualité, rail et menu mobile. Aucune erreur JavaScript détectée dans les recettes.
- TypeScript ciblé : 22 fichiers, zéro diagnostic. Cela ne certifie pas une compilation globale du projet, dont la dette historique reste à traiter.
- Quatre tests de politique de permissions dans tooling/check-station-permissions.mjs : réussis.
- ESLint ciblé : premier ensemble de 19 fichiers validé ; fichiers applicatifs des derniers changements validés ; script de test ESM validé séparément (navigation-test-lint.log). Le premier passage du script CommonJS avait signalé la règle no-require-imports, corrigée par son passage en ESM.
- Impression : liste filtrée visible, colonne enseigne présente, navigation masquée ; captures finales bureau/mobile inspectées, contraste des titres du menu corrigé.

Les recettes utilisent une connexion normale de démonstration et ne modifient aucune station. Les connexions peuvent alimenter l’audit d’authentification. Les rapports et captures de recette sont dans local-recovery (ignoré par Git).

## Suite proposée

Formaliser puis appliquer la Matrice : profils, modules, actions et périmètres ; séparer observation, proposition, validation et publication ; garantir la traçabilité transactionnelle et la conservation du journal. Ensuite, étendre le travail visuel module par module.

Dettes conservées : export « Excel » historique au contenu CSV avec extension .xls ; fonctions API/promotions partiellement démonstratives ; carte nationale et autres modules non entièrement fusionnés au chargement du tableau ; audit global des API et dette TypeScript hors de ce lot.
