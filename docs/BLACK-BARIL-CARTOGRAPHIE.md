# Mes stations — cartographie, 22 octobre 2026

Actualisation : le plein écran appartient désormais au module Mes stations et reste actif entre Tableau, Carte et Statistiques. Le bouton commun remplace le bouton propre à la carte ; la sortie du module restaure la navigation. Le module Statistiques est développé : voir [Statistiques](BLACK-BARIL-STATISTIQUES.md). Les mentions de changements d’onglet entraînant une sortie décrivent la recette précédente.

## Bloc réalisé

Périmètre géographique restreint le 22 octobre : déplacements bornés à l'emprise tunisienne (latitude 30,1–37,7 ; longitude 7,4–11,95), résistance stricte aux limites, tuiles limitées à cette emprise et répétition du monde désactivée. Il s'agit d'une emprise rectangulaire, pas d'un masque suivant la frontière nationale ; les tuiles de bord peuvent encore contenir des portions voisines. Aucun gain global de performance n'est déduit de cette restriction.

- Repères en goutte inspirés du modèle Ola : silhouette commune, contour par enseigne et logo disponible au centre. Staroil conserve son étoile. Les regroupements chiffrés restent actifs selon le zoom ; le point sélectionné et ses voisins reliés sont dégroupés. La sélection cadre au minimum au zoom 12 dans ce registre, pour lire le voisinage.
- Console accolée au bord de la carte sur ordinateur, avec colonne dédiée. Son repli rend la largeur à la carte ; le cadrage conserve le centre géographique. Sur petit écran, la console devient un volet superposé rétractable.
- Plein écran de l'application : top bar, filtres et onglets conservés, titre et synthèse masqués, navigation principale repliée en rail. La carte occupe la hauteur restante. Sortie et démontage restaurent l'état initial de la navigation et retirent les styles temporaires.
- Liaisons autour du point sélectionné, limitées au rayon et au résultat filtré. Bleu : même enseigne que le point ; rouge : autre enseigne. Distances directes, sans promesse de trajet, de flux ou de menace. Au maximum 80 voisins les plus proches sont dessinés, avec mention explicite de cette limite. La sélection par rayon utilise toujours tous les résultats correspondants.
- Commandes indépendantes pour le périmètre, les liaisons et leur animation lente. La préférence de réduction des mouvements arrête l'animation. Rendu SVG des liaisons au-dessus du fond, malgré le rendu canvas des autres couches.
- Titre remonté, contexte à côté du titre, actions en face. En-tête du tableau `#123B53`, texte blanc.

Aucune migration, import ou modification de fiche. Les stations et coordonnées restent celles du catalogue résolu et autorisé par la Matrice. Les coordonnées de démonstration ne sont pas corrigées arbitrairement. Les POI et leurs liaisons attendent une collecte réelle. Le cache des icônes contient uniquement des combinaisons visuelles enseigne/état, sans donnée métier ni information de tenant.

## Vérifications

TypeScript ciblé : cinq sources sans diagnostic. ESLint et contrôle de whitespace réussis. Recette finale réussie : `local-recovery/cartography-browser.json`, captures `cartography-*`. Elle couvre la console accolée, les liaisons des deux couleurs (80 dans l'essai à 5 km), leurs commandes, la réduction des mouvements, les cinq marques réellement décodées et les transitions du plein écran, à 1440 et 1366 pixels. Navigation restaurée après sortie et changement d'onglet. Aucune erreur JavaScript ni réponse API 500 pendant ce dernier parcours. Ces contrôles ciblés ne constituent pas une validation globale de production.

Une première compilation à froid a dépassé le délai du navigateur ; un préchargement HTTP sans Chrome a ensuite répondu 200. Pendant un parcours antérieur, une réponse 500 de `/api/notifications` est apparue : Prisma P1001, connexion temporairement impossible à PostgreSQL local. Les requêtes de stations suivantes répondaient 200 et la recette finale n'a pas reproduit cette erreur. Ne pas présenter ce bloc graphique comme une résolution de l'instabilité locale ou des performances.

## Décisions gardées pour les blocs suivants

- Thème sombre à concevoir, sans modifier les logos d'enseigne.
- Statistiques réalisées : mêmes filtres et droits, croisements territoriaux et métier, rapports, PDF et valeurs non renseignées visibles ; voir la documentation dédiée.
- Comparateur de six stations, lecture par rubriques, PDF paysage lisible éventuellement multipage.
- Top bar finale : logos calibrés, compte, mode, langue, notifications, messagerie, IA, verrouillage persistant, recherche et plein écran global. Code de démonstration souhaité : `123456` ; aucun verrou ajouté dans ce bloc.
- Contact WhatsApp désactivé dans l'infobulle avant activation réelle ; préciser conversation ou appel.
- Couche indépendante de population par territoire, avec source et année, désactivable, sans scoring commercial automatique.
- POI de grands comptes et zones de trafic : source, date et distinction entre mesure et observation.
- Publicité urbaine uniquement, hors métro et train. Distinguer support et faces avec orientation.
- Mission Builder différé jusqu'à la définition de la hiérarchie métier, avec bibliothèque de formulaires simples.
