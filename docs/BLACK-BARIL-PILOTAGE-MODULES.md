# Pilotage métier des modules

Le registre **Modules du SaaS** gère les accès par enseigne. La Matrice conserve les profils et les réglages de l’enseigne. Les écrans plateforme ci-dessous sont à réutiliser pour toute commande déjà disponible. À l’ouverture d’un dossier privé, identifier l’enseigne côté serveur et journaliser les modifications avec le compte plateforme.

## Couverture du registre

| Module | Déjà accessible à la plateforme | Décision ou commande métier à raccorder |
| --- | --- | --- |
| Pilotage | Vue d’ensemble SaaS et supervision. Relevé de couverture des stations et de fraîcheur des données par enseigne. | Compléter les données territoriales signalées et suivre les anomalies dans les écrans métier. |
| Réseau de stations | File des demandes citoyennes de correction. Décisions motivées et changements du socle journalisés, avec source et contrôle de version. | Élargir les rubriques de correction selon les besoins et ajouter les demandes provenant d’autres canaux. |
| Concurrence | Contrôle des accès et couverture du socle des stations par gouvernorat, avec les libellés non reconnus dans Supervision. | Documenter les sources et dates des références de comparaison. |
| Trafic routier | Registre des tronçons, comptages, zones et rattachements par enseigne. Contrôle qualité motivé, daté et rattaché à la version de la fiche. | Les corrections des données passent par la saisie de l’enseigne. Le socle commun est consultable séparément. |
| Prix et marges | Prix en vigueur, date d’effet et référence de décret affichés dans Supervision. Les prix futurs figurent dans l’historique. | Renseigner les références de décret manquantes. |
| Avis et réputation | Avis citoyens masqués ou rétablis avec justification. Seuls les avis publiés comptent dans la note. | Suivre les anomalies de source dans la Veille des avis. |
| Shadow Market | Proposition par l’enseigne habilitée, examen de la provenance par la plateforme, publication d’une référence minimale et retrait journalisé. | Raccordement éventuel de pièces justificatives au dossier d’examen. |
| Opportunity Radar et franchise | Paramètres Radar et suivi agrégé par enseigne. Les mutations Franchise suivent le cycle métier et la règle 2FA de la plateforme. | Définir un éventuel circuit d’intervention plateforme sur un dossier privé avant de créer une nouvelle commande. |
| Mobility Hub Operations | Supervision des hubs et suivi par enseigne des études à leur dernière révision et des intervenants, en lecture seule. | Renseigner les études et les intervenants dans l’espace enseigne. |
| Missions et agents | Missions V2, visites et charge des agents par enseigne. Demande de suivi plateforme, prise en charge par un responsable et clôture journalisée. | Les changements de campagne et d’affectation relèvent des commandes métier de l’enseigne. |
| Média et campagnes | Référentiel Média en Super Administration et routes des simulations privées réservées à leur enseigne. | Vérifier l’envoi et les partages en environnement de recette avant déploiement. |
| Rapports | Échéances et journal des exécutions par enseigne. Tests manuels, captures planifiées, reprises, échecs et acceptations prestataire distingués. | Activer le transport réel et l’ordonnanceur chez l’hébergeur. Le paramétrage des destinataires reste dans l’espace enseigne. |
| Calculateurs | Contrôle des accès par enseigne | Administrer la provenance et la date d’effet des hypothèses communes. |
| Démographie | Prévisualisation serveur des imports, simulation sans écriture et relevé de couverture et de cohérence des découpages. Droits et auteur proviennent de la session. | Compléter les populations manquantes avec une source datée. |
| Veille et alertes | Dernière exécution enregistrée de la Veille des avis dans Supervision. | Suivre la santé de chaque source et les échecs de traitement par enseigne. |
| Données et intégrations | Cartographie, supervision et modération des signalements | Compléter le suivi des imports et intégrations réels avec leurs erreurs. |
| Paramètres | Contrats, offres, comptes et ouverture des modules | Examiner les réglages et anomalies d’une enseigne dans sa fiche de pilotage. |
| Matrice des accès | Registre des modules, protection du profil garant, suspensions et révocations journalisées. | Rejouer les contrôles avec les comptes et droits définitifs dans l’environnement de déploiement. |

## Application automobiliste

La file **Application automobiliste** traite les signalements dont la provenance figure dans le registre de soumission citoyenne. L’opérateur choisit un périmètre, examine le signalement, puis enregistre une décision motivée. Le statut remonte dans le suivi citoyen et la décision est inscrite dans les journaux de la plateforme et de l’enseigne d’origine. Toute correction de la fiche station passe par le référentiel.

Les onglets **Avis citoyens** et **Profils citoyens** complètent cette file. Un avis citoyen peut être masqué ou rétabli avec justification. Seuls les avis publiés comptent dans la note. Une suspension bloque les nouvelles contributions du profil concerné et laisse son historique accessible. La suspension porte sur un profil pseudonyme et ne constitue pas un blocage d’identité. Les profils déconnectés ou expirés restent consultables dans la console.
