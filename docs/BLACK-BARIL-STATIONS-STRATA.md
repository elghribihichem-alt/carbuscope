# Mes stations — évolution STRATA, 21 octobre 2026

## Structure et interactions

Les onglets Tableau / Carte sont placés sous le titre. Dix filtres occupent deux lignes sur ordinateur : périmètre, statut, adresse/nom/référence, district, gouvernorat, délégation, catégorie, services, axe routier et tri. Le même état est conservé entre les vues ; district, gouvernorat et délégation sont liés.

Dans le tableau, le nom ouvre le drawer et le chevron déplie une seule ligne détaillée. Les cases de sélection restent indépendantes. Les fiches présentent quatre cartes par ligne sur ordinateur, sans photos ; leur consultation ouvre une grande fenêtre dans l'application. Cette fenêtre et les lignes dépliées partagent le même composant : exploitation, identité et environnement territorial.

Un seul éditeur complet couvre les fiches. Les horaires disposent aussi d'une édition locale avec Enregistrer / Annuler. Les droits sont revérifiés au serveur et les versions protègent contre les modifications concurrentes. Une correction GPS reste privée à l'enseigne, comme les autres personnalisations. Le pictogramme cartographique Staroil utilise l'étoile rouge ; le logo complet reste disponible ailleurs. Le pied de page identitaire est retiré, les attributions cartographiques sont conservées.

## Réseau routier et données spatiales

Les rattachements routiers sont explicites : sur l'axe, accès depuis l'axe ou proximité. Aucun rattachement n'est déduit automatiquement des coordonnées de démonstration. Le référentiel initial est une sélection de travail non exhaustive, modifiable dans Données et intégrations avec les droits d'administration. Les références utilisées ne peuvent pas être supprimées. Les exports incluent ces rattachements.

PostGIS 3.6.2 est activé dans la base réelle. La migration `20261021_station_roads_postgis` ajoute les liens routiers, une position geography générée et un index GiST. Les six voisins au maximum sont calculés par PostGIS sur les positions autorisées et personnalisées du tenant, à moins de 40 km. Ce calcul donne une distance directe, pas un temps de trajet. La requête sur les positions résolues ne prétend pas utiliser l'index du socle.

Les 1 860 stations restent des données de démonstration. Une position générée ne valide pas l'exactitude du GPS. Les points erronés attendent le fichier terrain du propriétaire ; ils ne sont pas déplacés arbitrairement.

## Vérifications et reprise

Sauvegarde avant migration, contrôle des champs d'origine, restauration complète PostGIS dans une base distincte et comparaison des 71 tables réussis. Les essais d'écriture utilisent exclusivement cette copie : isolation entre enseignes, coordonnées privées des deux stations, distances, conflits de version, droits, exports, audit et référentiel routier. Rapports locaux ignorés : `station-spatial-restore-check.json` et `station-evolution-api.json` dans `local-recovery`.

La recette navigateur a réussi : filtres, plein écran, ligne dépliée, enregistrement des horaires et du formulaire, cartes et consultation en lecture seule. Rapport `station-evolution-browser.json`. TypeScript ciblé sur 22 sources sans diagnostic et ESLint réussi. Le serveur de recette est arrêté. Le contrôle final sur le serveur réel 3001, sans modification de fiche, a confirmé les 1 860 stations, PostGIS 3.6.2, l'absence de fixtures de recette, les dix filtres sur deux lignes, le formulaire nativement valide, les quatre cartes et le décodage effectif de l'image Staroil. Rapport `station-main-runtime.json`. Les deux parcours ne signalent aucune erreur JavaScript ni réponse API 500. Les premières compilations en développement restent lentes ; aucune certification de production n'est déduite de ces vérifications.

Les isochrones routières, les POI externes et le Mission Builder restent à traiter séparément. Le Mission Builder attend la définition de la hiérarchie métier ; conserver l'approche par bibliothèque de formulaires simples.
