# Riviera — palette BLACK BARIL

Une variante plus vive de Lagune, conservant les dimensions, la densité des tableaux et les interactions. Le thème se choisit avec le bouton de thème de la barre supérieure. La préférence reste locale au navigateur ; aucun paramètre de tenant ni aucune donnée métier ne change. Les anciennes préférences sont conservées. Riviera est le défaut des navigateurs sans préférence enregistrée.

| Couleur | Code | Usage |
| --- | --- | --- |
| Pétrole | `#123B53` | Titres, navigation, structure |
| Lagon | `#087E8B` | Actions principales, focus, repères |
| Aqua | `#59E0CE` | Entrée de navigation active, signature |
| Corail | `#F47865` | Accents décoratifs, onglet actif |
| Safran | `#F6BF4F` | Accents décoratifs chauds |
| Iris | `#8D77D8` | Accents décoratifs secondaires |
| Brume | `#F3F8FB` | Fond de travail |
| Encre | `#254558` | Texte courant |

Les accents clairs ne servent pas de texte sur blanc. Des variantes plus sombres sont utilisées pour les textes et graphiques. Les statuts métier gardent leurs libellés et leurs couleurs dédiées. Les bandeaux colorés des cartes sont décoratifs, sans signification de catégorie ou d'enseigne. Les logos d'enseigne conservent leurs couleurs.

Sources : `src/styles/black-baril-riviera.css`, sélecteur `src/components/app/theme-toggle.tsx`. Planche vectorielle : `/images/brands/black-baril-riviera-palette.svg`.

La recette visuelle locale a réussi : `local-recovery/riviera-browser.json`. Elle couvre le changement de thème, sa persistance, les fenêtres rendues en portail, les vues tableau/fiches/carte et les quatre fiches à 1366 pixels. Aucune erreur JavaScript pendant le parcours. Captures `riviera-table-1440.png`, `riviera-cards-1440.png`, `riviera-overview.png`, `riviera-map.png` et `riviera-cards-1366.png` dans `local-recovery`.

Contrastes calculés des couples principaux : texte 10,14:1 ; texte secondaire 5,17:1 ; bouton principal 4,81:1 ; entrée de navigation active 7,54:1. Ce contrôle ciblé ne constitue pas un audit d'accessibilité complet. Les difficultés de compilation et de mémoire du poste restent distinctes de cette variante graphique.
