# BLACK BARIL — Administration, journal, classement et avis

## Décision du 18 octobre 2026

Le propriétaire demande de regrouper les cinq dernières entrées dans une section Administration pour raccourcir le menu. Cette section est un accordéon, fermé tant qu'aucune rubrique administrative n'est active. Elle contient Matrice, Données et intégrations, Qualité des données, Paramètres et Historiques. Les autres groupes restent sans titres. Le rail d'icônes présente une seule entrée Administration, qui ouvre le groupe ; le panneau mobile partage le même rendu. La Matrice continue à filtrer les destinations visibles.

Le travail demandé ensuite porte sur les trois chantiers proposés : historique et exports, grille A/B/C/D et traitement des avis. Aucune migration de schéma ni redistribution des données métier n'est requise.

## Journal et exports

La page Historiques remplace le simple aperçu de 50 événements. Elle filtre par auteur, type, action, recherche et dates UTC ; les résultats sont paginés par 30. Un instantané borne la pagination et les exports pour éviter le déplacement des pages à chaque nouvel événement. Actualiser ouvre un nouvel instantané.

Le droit `matrix.read` autorise la consultation et `matrix.export` les exports. Les cinq formats sont CSV, XML, JSON, Excel XLSX et Markdown. Les filtres et l'instantané sont repris côté serveur. Un résultat dépassant 10 000 événements est refusé explicitement, sans troncature. CSV et Excel neutralisent les débuts de cellules interprétables comme formules. XML échappe les caractères réservés. XLSX est un véritable classeur.

Le garde serveur partagé enregistre les appels authentifiés attribuables à un tenant avec un début puis un résultat : SUCCEEDED, REFUSED ou FAILED. Il conserve méthode, chemin sans paramètres de requête, statut, durée et identifiant de corrélation. Il n'enregistre ni cookies, ni mots de passe, ni corps de requête/réponse. Les chemins de partage masquent les capacités secrètes. Un échec d'enregistrement du début empêche l'exécution du handler ; un échec de fin conserve le début et peut survenir après l'opération métier. Les opérations déjà transactionnelles gardent leur journal détaillé avant/après.

Les routes d'authentification passent aussi par ce garde ; les événements de sécurité attribuables à un compte sont recopiés dans le journal de son enseigne. Les dépôts publics d'avis sont attribués à l'enseigne de la station avec l'acteur « Application grand public ». La navigation principale et les demandes d'impression de réputation sont des événements explicitement signalés par le navigateur : ils ne constituent pas une preuve de livraison physique d'un document.

Les protections SQL existantes du journal contre UPDATE et DELETE restent en place. Elles ne prétendent pas empêcher le propriétaire du fichier SQLite de modifier son propre moteur ou ses sauvegardes.

Périmètre réel : les appels du portail passant par le garde, les événements métier déjà journalisés, l'authentification attribuable et les nouvelles opérations de classement/avis. Les clics locaux sans enregistrement, les tâches hors HTTP, les anciennes actions jamais enregistrées et les opérations de maintenance externes ne sont pas reconstitués. L'activité plateforme du super administrateur conserve son journal distinct. Ne pas présenter cette couverture comme une preuve absolue de toutes les actions possibles.

## Classement des stations

La grille initiale proposée comprend quatre notes sur 100 : contrôle terrain 35 %, expérience client 25 %, services 20 % et potentiel commercial 20 %. Seuils proposés : A ≥ 80, B ≥ 65, C ≥ 50, D en dessous. Poids et seuils se modifient dans Administration → Données et intégrations → Classement avec `settings.manage`. Les poids doivent totaliser 100 et les seuils respecter A > B > C > 0.

Une évaluation exige les quatre notes, une date réelle non future et une justification d'au moins 12 caractères. Elle se saisit depuis la fiche station avec `stations.update`, dans le périmètre de stations de l'utilisateur. Les évaluations des concurrents sont possibles lorsque ce périmètre l'autorise ; elles restent privées à l'enseigne qui les réalise. Aucune station n'est classée automatiquement en l'absence d'évaluation. Les critères constituent une appréciation métier, pas une certification réglementaire ni une validation automatique des futurs rapports terrain.

Le score pondéré est arrondi à une décimale avant application des seuils. Les listes et fiches affichent la catégorie calculée avec la grille actuelle. Un changement de grille peut donc modifier une catégorie sans changer les notes initiales. L'historique conserve les anciennes valeurs de la grille et des évaluations. Les écritures contrôlent les versions de l'évaluation et de la grille pour refuser une validation périmée.

## Avis et réputation

Deux onglets : Traitement des avis, puis Analyses et comparaison. Le premier interroge la totalité des avis de l'enseigne, avec recherche, état de réponse, note, gouvernorat, période, tri récent ou notes basses et pagination par 20. Les avis de note ≤ 2/5 sans réponse sont prioritaires ; il s'agit d'une règle opérationnelle visible, pas d'une analyse de sentiment automatique.

Les réponses exigent 10 à 600 caractères. Création, modification et retrait respectent les actions correspondantes de la Matrice ; le signataire provient de la session serveur, jamais d'un champ fourni par le navigateur. Le journal détaillé est enregistré dans la même transaction que la réponse. L'export CSV est effectué côté serveur avec `reviews.export` et les filtres de l'enseigne active.

Le dépôt client valide les notes entières de 1 à 5 et les quatre critères connus. Création, moyenne, nombre d'avis et événement d'entrée sont atomiques. La correction du compteur utilise `_count._all`, au lieu de convertir à tort l'objet de comptage en nombre.

La confidentialité précédente est conservée : détails propres uniquement, concurrents agrégés. Le partage sur consentement entre enseignes reste fermé ; aucun consentement fictif ou autorisation implicite n'est introduit. La modération, les mécanismes anti-abus de l'application grand public et les workflows de partage restent des chantiers complémentaires.

## Vérification

Les écritures et les comptes de recette utilisent exclusivement une copie SQLite sous `local-recovery`. Les contrôles de classement sont dans `tooling/check-station-classification.ts`. Les rapports API, navigateur et TypeScript de cette tranche sont préfixés `administration-` dans `local-recovery`. Les résultats effectivement obtenus sont ajoutés à la fin du document ; cette section seule ne constitue pas une preuve de réussite.

Résultats obtenus :

- Tests de calcul : seuils A/B/C/D, pondération, note zéro, dates invalides/futures et évaluations incomplètes refusées.
- Audit statique : `tooling/check-tenant-audit-coverage.ts` confirme que les 223 handlers des 144 routes hors `/api/super` passent par le garde partagé.
- API : deux enseignes et un compte de lecture seule ; export refusé sans droit, filtrage privé, instantané stable, cinq formats parsés/contrôlés, formules neutralisées, UPDATE/DELETE du journal refusés par SQLite ; évaluations et grille privées, versions périmées refusées et recalcul contrôlé ; dépôt client atomique, réponses signées et retrait historisé. Rapport `administration-api-qa.json` réussi.
- Panne simulée du journal sur la copie : le handler d'écriture ne s'exécute pas, données et version restent inchangées, puis service rétabli. Le déclencheur temporaire de panne a été retiré. Rapport `administration-audit-failure-qa.json` réussi.
- Navigateur : Administration desktop/mobile et rail, filtrage du journal et téléchargement XLSX, évaluation enregistrée, réponse à un avis, analyses sans flux doublonné, profil lecteur sans commande d'export. Rapports `administration-browser-qa.json` et `administration-finish-qa.json` réussis, aucune erreur JavaScript détectée.
- Captures contrôlées à 1440 px et 390 px. Le formulaire d'évaluation reste utilisable à 390 px sans débordement. Le bandeau Portail enseigne a été retiré de l'écran Avis ; les évaluations apparaissent dans l'historique de la fiche station.
- ESLint ciblé initial : 39 fichiers, code de sortie 0. TypeScript ciblé initial : 39 fichiers, zéro diagnostic. Les derniers contrôles et la remise sur la base habituelle sont consignés ci-dessous.

Une première recette navigateur a ciblé une option masquée du filtre au lieu du résumé d'un événement. Le sélecteur a été corrigé et la recette complète relancée avec succès. Le diagnostic intégré à l'éditeur n'est pas disponible dans cette session ; les contrôles passent par les outils locaux du dépôt.

Contrôle final après les finitions : TypeScript ciblé sur 40 fichiers, zéro diagnostic ; ESLint ciblé des trois sources retouchées et des deux scripts de contrôle, code de sortie 0 ; `git diff --check`, code de sortie 0. La dette TypeScript des autres modules n'est pas déclarée résolue et aucun build global de production n'est certifié par ces contrôles.

Remise en service : serveur de recette arrêté, serveur normal relancé sur `http://localhost:3001`. Le contrôle final en lecture confirme 2 985 stations, 24 gouvernorats selon le découpage par défaut, version de grille 0, aucune évaluation de recette et aucun avis correspondant au marqueur de recette. Les pages réelles Avis et Historiques chargent sans erreur JavaScript et la vue mobile ne déborde pas (`administration-real-qa.json`). Seuls les événements normaux d'authentification, de navigation et de consultation sont ajoutés au journal sur cette base ; aucune note ni réponse métier de recette n'y est enregistrée.
