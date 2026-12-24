# Concurrence

## À quoi sert l'écran

Voir où vos concurrents sont présents, à quelle distance de vos stations, et où vous manquez.

## Où le trouver

Réseau et expérience client › Concurrence, avec cinq onglets : Synthèse, Trous du réseau, Par axe, Proximité et Carte.

## Comment s'en servir

- **Filtres** : ils valent pour tous les onglets. « Réseau de référence » permet de lire la carte du point de vue d'une autre enseigne. Le rayon ne change que le nombre de voisins.
- **Synthèse** : les constats du périmètre. « Détail » ouvre l'onglet qui explique le chiffre.
- **Trous du réseau** : les délégations où vous êtes absent, dominé, seul ou à égalité. Rapport PDF léger ou détaillé.
- **Par axe** : votre rang sur chaque route, puis gouvernorat par gouvernorat. Carte et rapport PDF.
- **Proximité** : pour chaque station, le concurrent le plus proche et le nombre de voisins. « Exporter en CSV » donne ce tableau.
- **Proximité › Stations serrées** : les groupes de stations voisines, toutes enseignes, à moins de 200, 350 ou 500 m. Ouvrez un groupe pour voir le plan, les distances et, si la route est connue, qui est du même côté. « Exporter les groupes » donne la liste station par station.
- **Carte** : toutes les stations du résultat, y compris celles dont la position est à relever.

## D'où viennent les chiffres

| Donnée | Source | Qualité |
|---|---|---|
| Stations et enseignes | Référentiel BLACK BARIL et vos modifications | Réel, recensement à compléter |
| Positions | Relevés de terrain et fichiers des enseignes | Réel ; les positions douteuses sont signalées |
| Axes routiers | OpenStreetMap | Réel, à remplacer par le référentiel routier nettoyé |

## Comment c'est calculé

- **Absente** : au moins un concurrent dans la délégation, aucune station de l'enseigne. **Dominée** : concurrents au moins trois fois plus nombreux. **Seule** : aucun concurrent. **Équilibrée** : le reste.
- **Distances** : à vol d'oiseau. Le trajet en voiture n'est donné que dans le détail d'une station, quand le calcul routier est disponible.
- **Sur l'axe** : à 60 m ou moins de la route. Jusqu'à 300 m, la station est « à proximité », comptée à part.
- **Stations serrées** : une station rejoint un groupe dès qu'une de ses voisines est sous la distance choisie, de proche en proche. Deux stations d'un même groupe peuvent donc être plus éloignées que ce seuil : la colonne « D'un bout à l'autre » le dit. La route n'est pas nécessaire. 200 m est l'écart que demandent plusieurs règlements d'urbanisme entre deux stations d'une même route.
- **États** : les stations fermées ou en projet ne comptent pas. Un état inconnu est compté comme présent et signalé.

## Limites connues

- **Position à relever** : la station reste sur la carte et dans les nombres de stations, mais sort des distances. Pour Staroil, dont les positions livrées ne correspondent pas aux noms, elle sort aussi des trous du réseau et de la lecture par axe. Leur nombre est affiché.
- Les stations serrées sont des distances, pas des infractions : ni les dates d'ouverture ni le règlement de chaque commune ne sont connus. Les stations à position à relever manquent, les vrais nombres sont donc au moins ceux affichés.
- Ce sont des nombres de stations, jamais des parts de vente.
- Une délégation sans aucune station n'apparaît pas ici : voir Opportunity Radar › Zones sans station.

## Questions fréquentes

**Où est la comparaison des services ?** Elle a été retirée : trop peu de fiches disent si un service existe ou non, et les pourcentages trompaient. Les services d'une station restent dans sa fiche et dans le détail de Proximité.
