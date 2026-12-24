# Accueil et connexion — 24 octobre 2026

L'accueil donne la priorité aux comptes prédéfinis renvoyés par `/api/auth/accounts` : huit profils dans l'environnement local, logos des enseignes, noms, rôles lisibles et filtre par enseigne ou administration BLACK BARIL. Chaque carte utilise la connexion serveur existante. Le formulaire classique est accessible séparément, sans empilement de formulaire et comptes sur le même écran.

Composition : en-tête compact, panneau bleu pétrole avec illustration SVG de réseau purement décorative, espace de connexion sans carte englobante ni ombres lourdes. Le graphique ne représente aucune donnée opérationnelle. Thèmes existants respectés ; palette sombre de l'accueil en bleu nuit. Version adaptée aux petits écrans et réduction des mouvements prise en compte. Aucun chiffre de couverture ni fonctionnalité future ne sont affichés comme acquis.

La session, le choix du portail et les droits restent ceux du serveur et de la Matrice. La connexion express conserve le défi 2FA lorsqu'il est demandé. Une garde empêche les doubles requêtes de connexion. Les erreurs sont visibles, le chargement des comptes peut être relancé et le formulaire reste accessible en cas d'indisponibilité. Si le serveur ne publie aucun compte prédéfini (cas de production), l'accueil présente uniquement le formulaire classique.

L'ancien `LoginScreen` simulé, sans appelant, a été retiré du module `login-screen.tsx`. Ce fichier ne conserve que `AuthSplash`, utilisé pendant la restauration de session. Cela retire du parcours d'accueil les anciens comptes statiques, chiffres fictifs et dépendances graphiques de cet écran inutilisé.

## Sources

- `src/components/auth/login-gate.tsx` : accueil, comptes et authentification réelle.
- `src/components/auth/login-screen.tsx` : chargement initial uniquement.
- `src/styles/black-baril-entry.css` : styles limités à `.bb-entry`.
- `src/app/layout.tsx` : import de la feuille de style.

## Validation

TypeScript ciblé sur les trois sources TypeScript modifiées sans diagnostic et ESLint réussi. Recette Chrome : huit comptes, filtres Agil et administration, formulaire classique, erreur de connexion, affichage du mot de passe, connexion express réelle Agil ADMIN, absence d'erreur JavaScript. Rendu vérifié à 1440 × 900 et 1366 × 768 (sans défilement vertical à cette dernière taille), à 390 px sans débordement horizontal et en thème sombre.

Recette supplémentaire par réponses réseau simulées, sans modification des comptes : échec de chargement des comptes puis relance, défi 2FA et code invalide, retour aux identifiants, liste vide basculant sur le formulaire classique sans indication de mot de passe démo. Ce contrôle vérifie l'interface 2FA ; il ne constitue pas un nouveau test de l'algorithme TOTP serveur, inchangé.

Rapports et captures : `local-recovery/entry-2026-10-24/`. Scripts de recette : `local-tools/visual-qa/check-entry.cjs` et `check-entry-fallbacks.cjs`. Aucun test TypeScript global ou build complet n'est revendiqué pour ce bloc.

Une session déjà ouverte mène normalement à l'espace de travail. Se déconnecter via le menu utilisateur permet d'afficher le nouvel accueil ; aucun utilisateur n'a été déconnecté pour cette modification.
