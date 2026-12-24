# BLACK BARIL — cockpit, stations et districts

## Décision produit du 18 octobre 2026

Cette décision remplace les précédentes propositions de menu à sections visibles : le portail enseigne présente une liste avec icônes et séparateurs. Shadow Market conserve un accordéon à six entrées ; ses volets restent des onglets dans la page. Les autres espaces conservent leurs règles de navigation et la Matrice filtre les entrées accessibles.

- Tableau de bord, Veille, Rapports, Calculateurs.
- Mes stations, Concurrence, Avis et réputation.
- Opportunity Radar, Shadow Market, Mobility Hub Operations.
- Missions terrain, Application agent terrain.
- Affichage urbain & campagnes, Promotions.
- Matrice, Données et intégrations, Qualité des données, Paramètres, Historiques.

Prix et marge est accessible dans Données et intégrations. Le nouveau nom du module d'affichage décrit son périmètre ; il ne signifie pas que toutes ses fonctions historiques sont finalisées. Promotions reste un chantier ultérieur.

## Interface

La top bar tient dans 56 px sur ordinateur et 52 px sur mobile. Le logo du tenant respecte cette hauteur par `object-fit: contain`. Les cinq logos sont servis localement ; leur provenance figure dans `public/images/brands/sources.json`. Le logo BLACK BARIL reste en haut de la sidebar. Le menu des initiales donne accès au compte et aux préférences ; langue, notifications et changement d'espace restent disponibles selon les droits.

La fiche station affiche référence, nom, enseigne, district/gouvernorat/délégation, adresse, indicateurs, vérification et services. Elle présente une mini-carte, jusqu'à six stations actives proches, puis avis et historique. Les distances sont à vol d'oiseau, dans un rayon maximal de 40 km. La photographie, lorsqu'elle existe, s'ouvre séparément. Les tuiles cartographiques dépendent d'un fournisseur externe ; les positions restent locales à la carte en cas d'indisponibilité.

Les catégories A/B/C/D attendent une grille de notation explicite. Aucun classement n'est inventé. Recherche globale, messagerie et verrouillage PIN restent des lots distincts.

## Districts métier fournis par le propriétaire

| District | Gouvernorats |
| --- | --- |
| Grand Tunis | Tunis, Ariana, Manouba, Ben Arous |
| Nord Est | Bizerte, Zaghouan, Nabeul |
| Nord Ouest | Béja, Jendouba, Le Kef, Siliana |
| Centre Est | Sousse, Monastir, Mahdia, Sfax |
| Centre Ouest | Kairouan, Kasserine, Sidi Bouzid |
| Sud Ouest | Gabès, Médenine, Tataouine, Gafsa, Tozeur, Kébili |

Le dernier groupe reprend les six gouvernorats demandés. Ce découpage est une convention métier, sans prétendre reproduire un découpage administratif officiel.

Données et intégrations → Districts permet de renommer les districts et de réaffecter les 24 gouvernorats. Chaque gouvernorat doit apparaître exactement une fois. L'écriture exige `settings.manage`, une session tenant et une version à jour. La lecture exige `stations.read`. Les paramètres sont privés par tenant dans `TenantCatalogValue`, sans migration du schéma. Les changements créent un événement `DISTRICT_CONFIG` dans le journal. La fiche station calcule son district à partir de cette configuration.

## Avis et historique : portée actuelle

Les avis détaillés sont accessibles à l'enseigne propriétaire de la station avec `reviews.read`, et au super administrateur. Les concurrents et visiteurs anonymes obtiennent uniquement les indicateurs agrégés. La session impose l'enseigne de la page réputation : modifier le paramètre d'URL ne permet pas de lire un autre tenant. Le partage explicite entre enseignes n'est pas encore développé et reste fermé par défaut.

L'entrée Historiques expose les 50 derniers événements réellement enregistrés dans `TenantDataAudit`, selon les droits de la Matrice. Les protections SQLite existantes interdisent la modification et la suppression ordinaires de ces événements. Cette vue ne constitue pas encore un journal exhaustif de toutes les actions. L'extension de couverture et les exports CSV, XML, JSON, XLSX et Markdown restent à réaliser ; aucun export fictif n'est annoncé.

## Recette et reprise

Les essais d'écriture utilisent exclusivement une copie SQLite située dans `local-recovery`, lancée par `tooling/start-tenant-qa.ps1`. Ne jamais transférer sa configuration de recette dans la base de travail ni lancer de reset/seed.

La recette API vérifie : 24 gouvernorats sans doublons, configuration privée entre deux enseignes, version périmée refusée, permissions d'écriture, journalisation, confidentialité des avis, rejet d'un changement d'enseigne par URL et ordre des six voisins. Rapport : `local-recovery/workspace-api-qa.json`.

La recette navigateur finale passe à 1440 px et 390 px : top bar, logos locaux, menu sans titres de section, accordéon Shadow Market, fiche et mini-carte, paramétrage des districts, journal et menu utilisateur. Aucun débordement horizontal ni erreur JavaScript sur ce parcours. Rapport : `local-recovery/workspace-browser-qa.json`. Une première exécution avait sélectionné la case de sélection mobile au lieu du bouton de fiche ; le sélecteur de test a été corrigé, puis la recette complète est passée. Le fond cartographique a été attendu et son chargement confirmé.

TypeScript ciblé : 26 fichiers contrôlés, zéro diagnostic (`workspace-types.log`). ESLint ciblé initial réussi, puis reprise finale des 12 fichiers ajoutés ou retouchés après ce passage, code de sortie 0 (`workspace-lint-final.log`). `git diff --check` ne signale pas de faute d'espacement. Ces contrôles ne valent pas validation globale de production ; la dette des autres modules reste documentée dans les précédentes notes de reprise.

Le serveur de recette a ensuite été arrêté et le serveur normal relancé sur `http://localhost:3001` avec `.env.local` / `.env`. La vérification finale en lecture confirme 2 985 stations, six districts par défaut, 24 gouvernorats et aucune personnalisation issue de la recette. L'interface stations charge sans erreur JavaScript (`workspace-real-qa.json`). Les connexions de démonstration peuvent créer des événements d'authentification ; aucune fiche métier n'a été enregistrée sur cette base pour ce lot.
