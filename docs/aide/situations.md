# Situation des stations

## À quoi sert l'écran

Dire où chaque station est placée, avec les mots du terrain. Cette information est commune à toutes les enseignes ; elle servira ensuite à calculer la classe de chaque station, que chaque enseigne règle à sa façon.

## Où le trouver

- **Console BLACK BARIL** : Réseau de stations › Situations.
- **Côté enseigne** : dans Mes stations (tableau, filtre, fiche, Statistiques, exports).

## Les six situations

| Situation | Sens |
|---|---|
| Autoroute | Accès direct depuis l'autoroute |
| Porte de ville | Entrée ou sortie d'agglomération |
| Grande route | Route nationale ou régionale, hors ville |
| Centre-ville | Cœur commerçant |
| Quartier | Cité ou zone habitée, hors du centre |
| Village | Petite localité, qui n'est pas le chef-lieu de sa délégation |

Une station n'a qu'une situation. Elle peut avoir plusieurs **repères** : rond-point, carrefour, gare de louages, port, aéroport, zone industrielle, zone touristique, frontière.

## Comment s'en servir (console)

1. Ouvrez « À confirmer ». Commencez par la confiance forte : vérifiez les lignes, cochez, puis « Confirmer la sélection ».
2. Pour la confiance moyenne ou faible, ouvrez Google Maps depuis la ligne, corrigez la situation si besoin, ajoutez les repères, puis confirmez.
3. « Signalées » montre les erreurs signalées par les enseignes. Confirmer la station ferme le signalement.

La double authentification est nécessaire pour confirmer.

**Côté enseigne** : « Signaler une erreur », dans la fiche d'une station, envoie votre constat. Rien ne change avant la vérification de BLACK BARIL.

## D'où viennent les propositions

Du nom et de l'adresse de la station, des axes routiers, de la distance aux villes et villages (OpenStreetMap) et de la densité de la délégation (INS 2024).

## Limites connues

- Une proposition peut être fausse : elle porte la mention « à confirmer » et un cadre en pointillé.
- Une station à position approximative n'a pas de proposition : relevez d'abord sa position.
- Les stations Staroil n'ont pas de proposition tant que leur position n'est pas relevée : les positions livrées ne correspondent pas aux noms.
- Les ronds-points ne figurent dans aucune adresse : ils s'ajoutent à la main.

## Questions fréquentes

**Une nouvelle proposition peut-elle effacer une confirmation ?** Non. Le calcul ne touche jamais une situation confirmée.
