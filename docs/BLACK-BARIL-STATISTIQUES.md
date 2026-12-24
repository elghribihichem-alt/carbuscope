# Statistiques du réseau — 22 octobre 2026

## Évolution : comparaisons et accordéons

Les filtres de Statistiques sont maintenant rangés dans quatre accordéons de la barre rétractable : périmètre/enseignes, territoires/axes, caractéristiques/services, mesures/représentation. Ce sont les mêmes filtres que Tableau et Carte ; les valeurs sont partagées. Les filtres actifs restent visibles dans le corps de page, même avec le panneau replié, et peuvent être retirés individuellement. Un rapport affiche les filtres de sa capture, sans les confondre avec ceux de l’analyse en direct.

Trois modes de comparaison sont disponibles : mon enseigne face aux concurrents réunis, les cinq enseignes, ou une sélection libre de deux à cinq enseignes. Le référentiel accepté est exclusivement Agil, Shell, OLA Energy, Staroil et TotalEnergies. Activer une comparaison positionne explicitement le filtre de réseau sur toutes les enseignes accessibles, sans modifier les autres critères ni élargir la Matrice. Si l’utilisateur restreint ensuite ce filtre, la restriction est conservée et signalée ; les lignes sans station affichent des taux non calculables.

La référence est l’enseigne connectée dans le mode concurrents réunis ; elle est choisissable parmi les participants dans les autres modes. Les indicateurs sont descriptifs : effectifs, activité, mention du service choisi, nombre de fiches classées et d’axes renseignés. Les taux utilisent l’effectif propre à chaque ligne. Les concurrents réunis sont un ensemble de stations, pas une moyenne des taux des marques. Les écarts d’activité et de service sont exprimés en points de pourcentage. Une ligne à effectif nul ne reçoit aucun faux taux à zéro.

Les effectifs et les mentions de services renseignés sont affichés avec les taux. Aucun classement de performance, aucune part de marché des ventes et aucune causalité entre modules ne sont déduits. Un filtre territorial commun ne signifie pas que les réseaux possèdent une implantation géographique identique. Les sélections et références sont conservées dans les analyses, les captures de rapports et leur PDF ; les anciens documents sans comparaison restent compatibles.

Les boutons d’enseigne du tableau comparatif permettent de retrouver leurs stations dans le tableau général. Les rapports figés restent en lecture seule. Le PDF comporte une page comparative avec les mêmes effectifs et écarts ; la sélection des enseignes figure aussi dans le contexte du rapport.

L’onglet **Mes stations → Statistiques** exploite tout le résultat des filtres communs, et non la page de 20 stations du tableau. Le panneau interne se replie. Les paramètres restent présents lorsque l’utilisateur passe au tableau ou à la carte.

## Lectures disponibles

- Dimensions : enseigne, district paramétré par le tenant, gouvernorat, délégation, état, catégorie, réseau routier, service.
- Croisement secondaire : enseigne, district, état ou catégorie. La même dimension ne peut pas occuper les deux axes.
- Mesures : nombre de stations, part du périmètre analysé, couverture d’un service.
- Représentations : barres horizontales, barres empilées, anneau, matrice de croisement et tableau détaillé paginé.
- Le graphique en barres montre les 15 premiers groupes ; le tableau permet de consulter tous les groupes. L’anneau repasse visuellement en barres au-delà de 8 groupes. Les représentations incompatibles sont désactivées et validées aussi côté serveur.
- Clic sur un groupe : zoom analytique réversible. « Voir les stations correspondantes » ouvre le tableau avec un périmètre explicite que l’on peut effacer ; « Carte » applique le même principe.
- Quatre indicateurs : stations uniques, actives, enseignes présentes, attributs non renseignés sur la dimension choisie.

## Méthode

Les routes et services sont multivalués : la somme de leurs parts peut dépasser 100 %. Les doublons d’un même service ou axe dans une fiche ne gonflent pas le comptage. Les délégations sont identifiées avec leur gouvernorat pour éviter de fusionner des homonymes.

Les attributs manquants ont leur propre groupe. Une cellule vide d’un croisement compte zéro ; elle ne remplace pas les attributs manquants. La couverture est la proportion de fiches mentionnant le service, sans prétendre confirmer son absence sur le terrain.

Les dates de vérification restent des dates déclarées du référentiel de démonstration. Ni historique d’évolution, ni audience, ni estimation de trafic ne sont fabriqués. Un district enregistré qui a été supprimé de la configuration ne devient pas silencieusement « tous les districts ».

## Analyses et rapports

La bibliothèque est **personnelle dans le tenant**. Le partage à une direction ou à l’ensemble du tenant reste une évolution explicite, sans ouvrir automatiquement les documents des autres utilisateurs.

Une analyse enregistre les filtres, dimensions, mesure, représentation et zoom. Elle se rejoue sur les données actuelles. Un rapport contient une capture calculée par le serveur, avec date, enseigne, source, configuration territoriale, version du format, résultats et identifiants des stations du périmètre.

Le cycle de vie est **Initial → Brouillon → Finalisé → Archivé**. Une capture initiale ou en brouillon peut être recalculée ; la finalisation recalcule une dernière fois sur le référentiel actuel et fige les résultats. L’archivage conserve exactement cette capture. Une correction passe par un nouveau document en brouillon lié à l’original. Le compteur de version augmente à chaque modification/transition. Aucune suppression n’est proposée.

Les PDF sont générés côté serveur en A4 paysage, avec graphique de synthèse, tableau complet, filtres, sources, méthode, état et pagination. Les documents non finalisés portent leur état. Le raccourci Ctrl/Cmd+P dans Statistiques utilise cet export. Email et WhatsApp ne sont pas implémentés.

## Isolation, Matrice et historique

Les documents sont stockés dans `TenantCatalogValue`, sous le type dédié `STATION_STATISTICS`, avec tenant issu de la session et propriétaire issu du compte connecté. Les entrées de requête sont strictement validées ; aucun tenant ni propriétaire fourni par le navigateur n’est accepté. Les paramètres d’analyse sont validés et les captures sont recalculées sur le catalogue résolu et autorisé, jamais sur des nombres fournis par le client.

- Consultation analytique : `stations.read`.
- Sauvegarde/modification d’analyse : `stations.create` / `stations.update`.
- Création/transition de rapport : `reports.create` / `reports.update`, en plus de l’accès Stations.
- Consultation de rapport : `reports.read`, propriété personnelle et périmètre actuel des stations.
- PDF : `stations.export` **et** `reports.export`.

Une réduction du périmètre Matrice suspend l’accès aux captures contenant des stations devenues inaccessibles, y compris par identifiant direct et PDF. Les mutations utilisent un contrôle de version atomique ; deux écritures concurrentes ne peuvent pas écraser silencieusement le document. Chaque changement et export produit une entrée dans `TenantDataAudit` ; les protections existantes du journal restent inchangées.

Les états finalisés sont protégés par les services applicatifs et leurs routes, pas par une nouvelle contrainte d’immutabilité SQL sur la table générique. Un accès direct privilégié à PostgreSQL reste un accès d’administration. Aucune migration ni réinitialisation du référentiel n’a été nécessaire.

## Plein écran commun

Le bouton près des trois onglets conserve la top bar, les filtres et les menus, et rétracte la navigation latérale. Le passage Tableau/Carte/Statistiques conserve le plein écran. La sortie restaure l’état antérieur de la navigation ; quitter le module libère le plein écran. La carte ajuste sa hauteur à l’espace disponible.

## Structure technique et recette

Le moteur pur `src/lib/station-statistics.ts` est partagé entre le navigateur et le serveur. La couche tenant et la génération PDF sont séparées du composant d’affichage et du plein écran, pour réutiliser ce fonctionnement dans d’autres modules avec leurs propres dimensions et données.

Tests du moteur : `node tooling/check-station-statistics.cjs`. Contrôles complémentaires dans les scripts locaux de recette : TypeScript ciblé, ESLint, API sur la copie PostgreSQL et parcours Chrome aux formats 1440×1000 et 1366×768. Les exports PDF de recette sont rendus avec le moteur Windows et inspectés visuellement. Les rapports et utilisateurs de recette restent dans la copie de base distincte ; le référentiel de travail n’est pas modifié par ces essais.
