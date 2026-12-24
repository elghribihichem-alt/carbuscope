# Mes stations — contrôles et préparation de la revue métier

## Reprise après indisponibilité — 20 octobre 2026

Le serveur attendu au port 3001 était arrêté lors de la reprise signalée par le propriétaire. Il a été relancé avec la configuration habituelle, sans réinitialisation des données. Une nouvelle recette navigateur sur cette instance a réussi : échelle 0,85 sur ordinateur, menus ancrés, filtre Fermées, ouverture de la fiche, export XLSX et impression. La capture `local-recovery/stations-real-85-1440.png` et le rapport `local-recovery/stations-real-density-qa.json` ont été renouvelés. Le propriétaire confirme ensuite que l'affichage semble correct ; son doute venait aussi de l'absence d'avancement visible dans VS Code et du site hors ligne.

État du lot : contrôles et réduction réalisés ; revue métier avec le propriétaire à mener ; refonte page par page selon ses futurs modèles HTML à réaliser. La disponibilité constatée est celle du serveur de développement local, pas celle d'un service installé avec redémarrage automatique.

## Périmètre du 20 octobre 2026

Le propriétaire confirme la priorité ordinateur et le démarrage de la revue par Mes stations. Les contrôles précèdent la réduction d'échelle. Les essais d'écriture utilisent une nouvelle copie SQLite cohérente, créée par `VACUUM INTO` sous `local-recovery`, servie au port 3002. La base habituelle n'est ni réinitialisée ni alimentée en données de test.

## Constats et corrections

- Les trois périmètres de la base de travail concordent avec l'API : 1 230 stations Agil, 1 755 autres stations, 2 985 au total. Il s'agit de comptes du jeu actuel, pas de statistiques certifiées du marché tunisien.
- Recherche par code, état vide, réinitialisation, tri, gouvernorat, statut, pagination, comparaison, export de sélection, fiche, retour du focus, ouverture du formulaire et reprise après erreur réseau ont été contrôlés dans le navigateur.
- L'ancien export Excel était du CSV nommé `.xls`. Il produit désormais un vrai classeur `.xlsx`, contrôlé côté serveur par la Matrice. CSV et XLSX comportent aussi enseigne, catégorie, score et date de constat. Les cellules textuelles pouvant être interprétées comme formules sont neutralisées ; les nombres restent numériques dans Excel.
- Le tableau d'impression complet était rendu en permanence, masqué à l'écran, et reconstruit avec les filtres. Il est désormais créé uniquement après autorisation d'impression, à partir d'un instantané des lignes et du contexte affichés, puis retiré après impression. La vue normale ne contient plus ces milliers de cellules inutilisées.
- Le filtre Fermées manquait alors que ces stations étaient comptées. Il est ajouté aux statuts consultables. L'export d'une vue vide est désactivé.

Une première exécution de la recette navigateur a expiré pendant l'attente d'un téléchargement dans un contexte de forte charge. L'attente des téléchargements et de la fermeture des fenêtres a été fiabilisée, puis le parcours a passé après les corrections. Ne pas présenter cette première exécution comme réussie.

## Réduction sur ordinateur

Échelle uniforme de 85 % dans l'espace enseigne à partir de 1 024 px, par un réglage CSS réversible `--bb-desktop-scale`. Elle concerne le contenu, la navigation, les textes, logos, tableaux et fenêtres. Le zoom du navigateur n'est pas modifié. Sidebar, voile de fenêtre et fiche latérale conservent la hauteur physique de l'écran. Les tailles inférieures à 1 024 px et l'impression conservent leur échelle précédente. La règle est conditionnée au support CSS de `zoom`.

Le premier essai temporaire a confirmé le rapport de 0,85 mais réduit à tort les panneaux de 1 000 à 850 px de haut. La hauteur liée au viewport a été compensée. Les menus ancrés font l'objet d'un contrôle d'alignement distinct. Les résultats finaux sont consignés en fin de document.

## Données : point préalable à la revue métier

Le script `prisma/seed.ts` définit un générateur pseudo-aléatoire déterministe pour les stations, adresses, coordonnées, trafic, notes et auteurs de vérification. Il annonce explicitement le jeu de 2 985 stations, dont 1 125 indépendants, et ne matérialise qu'au plus trois avis par fiche malgré des compteurs générés supérieurs. Le fonctionnement du logiciel sur ce jeu ne prouve donc ni l'existence physique de chaque station, ni ses volumes de trafic, ni la réalité d'une visite terrain.

Contrôles structurels sur le socle de la copie, avant toute correction de données :

| Contrôle | Résultat |
| --- | ---: |
| Stations | 2 985 |
| Adresse vide | 0 |
| Coordonnées non numériques ou hors de l'enveloppe de test 30–38 N / 7–13 E | 0 |
| Date de vérification future | 0 |
| Photo absente | 2 784 |
| Compteur d'avis différent du nombre de commentaires enregistrés | 2 139 |
| Groupes de noms identiques au sein d'une même enseigne | 559 |
| Groupes de coordonnées exactement identiques | 0 |

L'enveloppe de coordonnées n'est pas un contrôle des frontières, des routes ou des emplacements réels. Les noms identiques ne suffisent pas à établir qu'il s'agit de doublons. Aucune fusion, suppression ou recalculation massive des données n'est effectuée sur cette seule base.

## Ordre proposé pour la revue ensemble

1. **Référentiel et provenance** : source des vraies stations, identifiant externe durable, enseigne, coordonnées, district/gouvernorat/délégation, justificatif et date de contrôle. Préserver les identifiants et liens privés lors des futurs imports. Clarifier la catégorie Indépendants et sa distinction avec Shadow Market.
2. **Lecture et interprétation** : trafic mesuré ou estimé, unité et période, validité des statuts et portée des trois vues. Le filtre Sous tension utilise actuellement un seuil technique de 1 100 véhicules/jour ; ce seuil ne constitue pas un diagnostic de rentabilité validé.
3. **Confiance dans les informations** : différencier avis enregistrés et éventuelles sources externes, fraîcheur réelle d'une vérification, origine des services et photographies. La complétude affichée est une règle simple de quatre critères, pas une certification qualité.
4. **Actions et responsabilités** : qui propose/modifie/valide une fiche, droits de la Matrice, personnalisation privée, héritage des mises à jour du socle et journal. Établir le cycle brouillon → contrôle → validation si nécessaire avant une utilisation opérationnelle.
5. **Présentation** : une fois ces règles validées, appliquer les modèles HTML du propriétaire page par page et recontrôler les interactions.

## Rapports de recette

Les fichiers de preuve sont conservés dans `local-recovery`, hors Git : `stations-business-controls.json`, `stations-review-api.json`, `stations-review-inheritance.json`, `stations-data-review.json` et `stations-density-qa.json`. Ils portent sur les parcours réellement testés ; ils ne certifient pas tous les modules ni un build global de production.

Résultats obtenus :

- Parcours de consultation réussi, sans erreur JavaScript détectée. Export Excel relu comme classeur XLSX valide. Les filtres et le chargement après erreur réseau ont été contrôlés.
- Écritures sur copie uniquement : refus d'un profil sans droit de modification, lecture limitée à Tunis, export hors périmètre refusé ; nom/adresse privés persistants sans modification du socle ni de la vue d'une autre enseigne ; création privée invisible à l'autre tenant. Le socle garde 2 985 stations.
- Actualisation simulée d'un champ du socle : trafic actualisé hérité, nom et adresse personnalisés conservés ; valeur de recette restaurée après le test.
- Réduction mesurée à 1 366, 1 440 et 1 920 px : sidebar de 264 à environ 224,4 px, top bar de 56 à environ 47,6 px ; sidebar et fiche latérale restent à la hauteur de l'écran. Aucun débordement horizontal détecté. À 900 et 390 px, échelle inchangée, égale à 1.
- Menus : l'essai initial a révélé un double facteur d'échelle dans le positionnement des menus Radix. Le wrapper de positionnement compense désormais le zoom externe, puis le contenu reprend l'échelle 0,85. À 1 440 px, bouton de statut x=249,89 px et menu x≈250 px ; menu Exporter aligné au bord droit de son bouton. Alignement recontrôlé après correction.
- Fiche, voile, carte et ses contrôles, formulaire de création, filtre Fermées, XLSX et impression testés. L'impression contient l'instantané demandé, utilise l'échelle 1 et masque la sidebar. Le tableau d'impression disparaît après `afterprint`.
- Le raccourci Ctrl+P / Cmd+P de Mes stations passe par la même autorisation d'export que le bouton. L'impression lancée directement depuis le menu du navigateur, sans instantané préparé, affiche une instruction pour utiliser cette commande plutôt qu'une page vide.
- Test CSV : relecture avec guillemets, séparateurs et retours de ligne, neutralisation des formules, conservation des nombres et du classement. Script durable : `tooling/check-station-export.ts`.

Une question sur la disponibilité d'un référentiel vérifié a été adressée au propriétaire pour préparer la revue. En attendant sa réponse, les données existantes sont conservées. Le réglage à 85 % ne constitue pas une validation métier de leur provenance.

Vérification de code : TypeScript ciblé sur les quatre sources modifiées, zéro diagnostic ; ESLint des quatre sources et du test d'export réussi, puis nouveau passage sur le raccourci d'impression réussi ; contrôle d'espacement Git réussi. Les contrôles ne valent pas validation TypeScript globale du dépôt ni certification de production.

Remise en service confirmée sur la base habituelle au port 3001 : 2 985 stations, aucun enregistrement correspondant au marqueur de recette ; filtre des 13 stations Agil fermées vérifié, échelle 0,85, menus correctement ancrés, fiche pleine hauteur, véritable XLSX d'une sélection et Ctrl+P contrôlés, aucune erreur JavaScript détectée. Rapport : `stations-real-density-qa.json`. Le serveur de copie au port 3002 est arrêté. Les consultations, exports et connexions laissent leurs événements normaux d'audit ; aucune fiche de recette n'est enregistrée dans la base habituelle.
