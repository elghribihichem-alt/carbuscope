# Shadow Market — recensement documenté

Le premier sprint de reconstruction comporte trois vues, une vue d’ensemble factuelle, une carte et un tableau de recensement avec observations développées. L’espace agent réutilise le même parcours. La navigation secondaire historique est remplacée par ces onglets.

## Données et sources

`ShadowSiteV2` conserve l’identité initiale et la position du point. Une propriété tenant vide représente une référence commune publiée. La création depuis l’espace enseigne produit un point privé. Une enseigne ayant le droit Administrer peut proposer un constat privé validé à la publication. L’aperçu indique les coordonnées et le rattachement du constat qui deviendraient visibles aux enseignes habilitées. La plateforme motive sa décision depuis Super Administration → Référentiels et modules → Shadow Market. La publication crée un point commun distinct, avec un libellé générique, la typologie et le territoire. L’adresse libre, les observations, les notes, les prix et les volumes restent privés. Un retrait masque la référence commune et conserve les journaux. La publication d’un point documenté ne constitue pas une décision sur son statut juridique.

Les corrections de fiche sont des personnalisations privées stockées dans `TenantCatalogValue`, avec le type `SHADOW_SITE` et une version optimiste. La lecture résout ces personnalisations avant l’affichage et avant la capture d’une nouvelle observation. Un changement sur une référence commune reste propre au tenant. Les futurs calculs spatiaux devront consommer ces positions effectives, comme ceux des stations.

Les limites administratives PostGIS fournissent un rattachement et leur identifiant de version. Une position hors des limites fournies est refusée. Les points proches des frontières sont signalés à examiner. La géolocalisation est déclenchée par un bouton. Sa précision déclarée et sa date sont conservées. Une saisie manuelle efface ces métadonnées GPS.

`ShadowObservationV2` conserve la date d’observation, la date de réception, la source, la confiance déclarée, les produits, les prix renseignés et les éventuelles fourchettes de volume. Un volume inconnu reste nul. Le point est capturé dans un instantané à la création du relevé. Les preuves photo, audio, vidéo et documentaires téléversées constituent un prochain sprint.

## Droits et cycle de contrôle

La lecture, la création, la modification et l’export utilisent les actions correspondantes de Shadow Market dans la Matrice. Le droit `manage`, présenté comme Administrer, habilite la vérification, le retour pour complément, le rejet et la validation.

L’auteur complète ses brouillons et les soumet. Une autre personne habilitée vérifie puis valide. Le responsable peut demander un complément avec un motif. L’auteur complète alors son relevé et le soumet de nouveau. Un rejet demande également un motif. Les conflits de version sont refusés.

Les décisions et chaque version du contenu sont enregistrées dans `ShadowEventV2` et dans le journal tenant au sein de la transaction de mutation. PostgreSQL protège les événements contre les modifications, suppressions et troncatures. Les observations validées ou rejetées sont protégées contre la modification. Une nouvelle observation complète l’historique du point.

Le super-administrateur choisit une enseigne via la lentille existante. L’identité signée détermine le tenant des comptes enseigne. Les identifiants privés d’un autre tenant renvoient une absence de ressource.

## Migration et exploitation

La migration `20261113_shadow_observations_v2` est appliquée par `node tooling/apply-shadow-v2.cjs`. Elle crée trois tables et leurs protections. Le script vérifie son empreinte et celle des anciens points Shadow. Les anciennes données de démonstration sont conservées dans leurs tables historiques.

Les anciennes routes `/api/shadow/*` renvoient HTTP 410 après authentification. Les nouvelles routes sont sous `/api/shadow/v2/`. Le PDF du recensement et l’entrée Shadow du générateur de rapports utilisent une photographie actuelle de ce nouveau référentiel, datée au moment de l’export. Le droit `shadow.export` est contrôlé côté serveur. Le cycle documentaire brouillon, finalisé, archivé et le stockage durable des fichiers PDF sont à développer.

## Vérification

`node tooling/check-shadow-v2.cjs` exerce les routes et les services sur PostgreSQL dans une transaction annulée. Les profils de test sont fournis en mémoire et les identités existantes servent uniquement aux contraintes relationnelles. Les tests couvrent les données inconnues, les étapes du contrôle, les motifs, les permissions, les conflits, la séparation des tenants, les personnalisations privées de références communes et les protections PostgreSQL. Un PDF est composé en mémoire avec le générateur réel.

Les prochains sprints porteront sur les pièces jointes privées, les rapprochements spatiaux d’exposition, le ciblage de points et zones dans Missions, les scénarios économiques documentés et les rapports figés. Les hypothèses financières de la démonstration historique ont quitté le parcours opérationnel.

Recette du 13 novembre 2026 effectuée avec 45 contrôles transactionnels, une composition PDF réelle en mémoire, TypeScript ciblé sur 23 sources et lint ciblé. La présence du garde audité est vérifiée sur 276 méthodes API. Les lectures HTTP réelles passent pour Agil et Ola, avec une enseigne forcée par la session, HTTP 401 sans connexion, HTTP 410 sur l’ancien parcours et HTTP 200 pour l’export habilité. Le cas des routes Next.js sans paramètres a été corrigé et ajouté au parcours de test. La vérification visuelle dans le navigateur reste à effectuer, les outils de pilotage intégrés étant indisponibles.
