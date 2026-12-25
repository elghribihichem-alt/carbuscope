# Opportunity Radar

*Mise à jour : 24 décembre 2026*

## À quoi sert l'écran

Suivre une nouvelle station du début à la décision : où il n'y a pas de station, ce qu'il y a autour d'un terrain, puis la demande du propriétaire, les avis et la réponse de votre enseigne.

## Où le trouver

Territoires et développement › Opportunity Radar, avec trois onglets : Zones sans station, Étudier un terrain et Demandes de terrain.

## Comment s'en servir

### Zones sans station

- La carte et la liste montrent les délégations où **aucune enseigne** n'a de station recensée, de la plus peuplée à la moins peuplée.
- Filtrez par gouvernorat, par éloignement de la station la plus proche, ou par recensement. En pointillé : une station y est annoncée, mais sa position reste à relever.
- Le bouton « Délégations où seuls vos concurrents sont présents » ouvre Concurrence › Trous du réseau.
- « Exporter (CSV) » donne la liste affichée.

### Étudier un terrain

1. Cliquez sur la carte, ou saisissez « latitude, longitude ».
2. La fiche donne les stations à 1, 3 et 5 km, les vôtres et celles des concurrents, la route la plus proche, les stations sur la même route avec leur côté, et la population estimée.
3. « Importer un lot » mesure jusqu'à 100 terrains relevés (Excel ou CSV). Ils restent dans l'ordre du fichier. Cochez-en 2 ou 3 pour les comparer.
4. « Créer une demande de terrain » ouvre la demande à cet endroit.

Il n'y a **pas de note ni de verdict** : vous avez les mesures, vous jugez.

### Demandes de terrain

1. **Nouvelle demande** : pendant le rendez-vous, collez la position copiée depuis Google Maps, ou placez le terrain sur la carte. Ajoutez le nom, le téléphone, la surface, la façade, la profondeur et la station prévue.
2. **Le dossier** s'ouvre avec les mesures, et signale un terrain déjà proposé à moins de 1 km, avec la réponse d'alors.
3. **Avis** : chaque responsable donne le sien. On ne retire que l'avis qu'on a saisi.
   Le bloc **Repères d'urbanisme** compare le terrain à la règle courante : surface, façade, profondeur, 200 m d'une autre station sur la même route, largeur de la route, carrefour.
4. **Visite** : 18 points à regarder, sur place ou auprès de l'administration.
5. **Petit compte** : vos litres, votre marge, vos charges. Rien n'est prérempli.
6. **Décision** : à visiter, accord ou refus, avec un motif obligatoire. Les chiffres du jour sont gardés avec elle.
7. **Autorisations** : après un accord, suivez chaque démarche (accord de principe, Protection civile, ANPE, accès à la route, permis de bâtir, réception) avec son état, sa date et sa référence. Tout est facultatif, sans ordre imposé.
8. **Contrat signé** : après un accord, la date et la référence, si vous voulez les garder ici.

« Dossier PDF » réunit le tout pour la direction.

## D'où viennent les chiffres

| Donnée | Source | Qualité |
|---|---|---|
| Stations | Référentiel BLACK BARIL et vos modifications | Réel, recensement à compléter |
| Population des délégations | Recensement de 2024 | Réel |
| Population à 1, 3 et 5 km | Population des délégations, répartie à la surface | Estimé |
| Routes | OpenStreetMap | Réel, à remplacer par le référentiel routier nettoyé |
| Repères d'urbanisme | Règlements d'urbanisme de communes tunisiennes (Zéramdine, Sousse, Houmt Souk…) | Règle courante, à confirmer dans chaque commune |
| Petit compte | Votre enseigne | Vos hypothèses |

## Comment c'est calculé

- **Zone sans station** : aucune station ouverte ou d'état inconnu, à un endroit sûr, dans la délégation. Une Staroil à relever ne compte pas : elle est annoncée à part.
- **Station fermée** : elle ne compte pas, mais la zone la nomme.
- **Distances** : à vol d'oiseau. Pour une zone, elles partent du centre de la délégation.
- **Même route** : une route numérotée à 300 m au plus du terrain, et les stations de cette route à 10 km au plus.
- **Côté de la route** : déduit de la position. À moins de 10 m du tracé, il n'est pas donné.
- **Nous, ou une autre enseigne** : votre part des stations à 3 km aujourd'hui, si vous ouvrez, et si un concurrent ouvre.
- **Repères d'urbanisme** : 1 000 m² pour le carburant seul, 1 500 avec un pont de lavage et graissage, 2 000 avec deux ; façade de 40 m, ou 50 m avec lavage ; profondeur de 25 m ; route de 20 m de large ; hors carrefour ; 200 m entre deux stations sur la même route.
- **Résultat du petit compte** : litres par jour × 365 / 12 × marge, plus les autres revenus, moins les charges et le crédit.

## Limites connues

- « Sans station recensée » ne veut pas dire « sans station ». Vérifiez sur place.
- La population d'une ville posée dans une grande délégation est nettement sous-estimée. La couche des cités corrigera ce point.
- Le côté de la route se vérifie sur place.
- Les repères d'urbanisme ne sont pas une loi nationale. Demandez le règlement de la commune ; il peut être différent.
- Aucune distance aux écoles, aux hôpitaux ou aux habitations n'a été trouvée dans les textes lus : demandez-la à la Protection civile et à la commune.
- Un profil limité au réseau de l'enseigne ne peut pas lire les zones : il ne voit pas les concurrents.
- La liste des autorisations est une aide : faites-la confirmer par l'administration.
- Les photos du terrain ne sont pas encore prévues dans le dossier.

## Questions fréquentes

**Qui voit nos demandes ?** Votre enseigne seulement, selon les droits du module Opportunity Radar.

**Que devient le nom du propriétaire si on supprime la demande ?** Il disparaît avec elle. L'historique garde la trace de la suppression, sans le nom, le téléphone ni les notes.

**Où sont passés le scoring, les formats, la faisabilité et la rentabilité ?** Retirés : ils donnaient des notes et des délais à partir de données de démonstration.
