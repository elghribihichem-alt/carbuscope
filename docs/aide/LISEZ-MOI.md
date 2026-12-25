# Aide BLACK BARIL — conventions

Ce dossier contient l'**aide destinée aux utilisateurs** de BLACK BARIL. Il est distinct des autres fichiers de `docs/`, qui sont des notes de conception pour l'équipe.

## Règles d'écriture

- **Une page par module ou par outil**, nommée par son sujet : `radar.md`, `concurrence-par-axe.md`…
- **Elle s'adresse à l'utilisateur d'une enseigne**, pas au développeur. On ne nomme ni fichier, ni route, ni table.
- **Chaque page suit le même plan :**
  1. À quoi sert l'écran ;
  2. Où le trouver (menu › onglet) ;
  3. Comment s'en servir ;
  4. D'où viennent les chiffres (source, date, qualité) ;
  5. Comment le score est calculé ;
  6. Limites connues ;
  7. Questions fréquentes.
- **La qualité des données est toujours dite.** Le statut s'écrit en toutes lettres : réel, estimé, démonstration ou indisponible.
- **Une page est mise à jour dans la même session** que l'écran qu'elle décrit. Une aide en retard sur l'écran est fausse.
- Elle est écrite en français. Les versions anglaise et arabe viendront à partir de ce texte.

## Pages

| Page | Écrans couverts | Mise à jour |
|---|---|---|
| [Tableau de bord](tableau-de-bord.md) | Pilotage › Tableau de bord | 2026-12-25 |
| [Rapports](rapports.md) | Pilotage › Rapports | 2026-12-25 |
| [Mes stations](mes-stations.md) | Réseau et expérience client › Mes stations | 2026-12-24 |
| [Mobility Hubs](mobility-hubs.md) | Territoires et développement › Mobility Hubs · Console › Mobility Hubs | 2026-12-25 |
| [Missions terrain](missions.md) | Missions terrain › Équipes terrain › Intervenants terrain · application `/terrain` · inscription publique · Mes visites terrain | 2026-12-25 |
| [Affichage urbain](affichage-urbain.md) | Affichage urbain · Console › Affichage urbain | 2026-12-25 |
| [Mouvements du marché](mouvements-du-marche.md) | Terrain › Mouvements du marché · Console › Réseau de stations › Mouvements proposés | 2026-12-25 |
| [Noms des lieux](noms-des-lieux.md) | Administration › Noms des lieux | 2026-12-22 |
| [Opportunity Radar](radar.md) | Territoires et développement › Opportunity Radar | 2026-12-24 |
| [Situation des stations](situations.md) | Console › Réseau de stations › Situations · Mes stations | 2026-12-24 |
| [Concurrence](concurrence.md) | Réseau et expérience client › Concurrence | 2026-12-24 |
| [Trafic routier](trafic-routier.md) | Réseau et expérience client › Trafic routier · Console › Trafic routier | 2026-12-24 |
| [Gares de louages](gares-de-louages.md) | Territoires et développement › Gares de louages | 2026-12-24 |
| [Shadow Market](shadow-market.md) | Territoires et développement › Shadow Market · Console › Shadow Market | 2026-12-24 |
| [Classe des stations](classes.md) | Mes stations · Administration › Données et intégrations › Classement | 2026-12-24 |
| [Stations écartées](stations-ecartees.md) | Console › Réseau de stations › Stations écartées | 2026-12-23 |
| [Périmètres géographiques](perimetres.md) | Administration › Matrice › Profils et droits · Utilisateurs | 2026-12-19 |

Les captures d'écran seront prises une fois les écrans finalisés. Elles iront dans `docs/aide/captures/`, nommées `<page>-<numéro>.png`, et seront appelées depuis la page.

Plus tard, ces pages seront lisibles dans l'application : un bouton « ? » sur chaque écran ouvrira sa page d'aide.
