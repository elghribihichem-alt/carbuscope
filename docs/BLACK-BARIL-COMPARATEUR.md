# Comparateur de stations — 24 octobre 2026

Depuis Mes stations, sélectionner deux à six stations puis « Comparer ». La sélection reste utilisable pour les exports de masse au-delà de six ; seule la comparaison est limitée. La carte interactive réutilise le même modal.

Grand modal adapté à la densité ordinateur de 85 %, six colonnes sans défilement horizontal à 1366 × 768. Trois vues : Synthèse, Services, Sources et qualité. Les services sont paginés par huit critères ; le filtre « Écarts documentés uniquement » ne retient que les oppositions Oui/Non explicites. Une information inconnue ne constitue pas un écart. Chaque colonne permet d'ouvrir la fiche, de localiser ou de retirer la station. Retirer une station d'une comparaison à deux ferme le modal, sans supprimer de données.

Les catégories privées existantes sont présentées ; aucun classement de performance n'est inventé à partir de données manquantes. Trafic inconnu, absence d'avis, dates manquantes et services inconnus restent distincts d'un zéro ou d'une absence documentée. Les sources et la qualité de coordonnées sont reprises des fiches actuelles.

L'export « PDF complet · paysage » inclut les trois sections et tous les services, indépendamment de la vue, du filtre et de la page courants. Ctrl+P dans le modal déclenche ce même export. Le serveur recharge les fiches effectives du tenant, conserve l'ordre et vérifie les identifiants distincts (2–6), leur périmètre et le droit Matrice `stations.export`. Aucun objet station envoyé par le navigateur n'est accepté. Cache privé désactivé ; la journalisation des requêtes passe par le garde Matrice existant.

Fichiers : `station-comparison.ts` (modèle partagé), `station-comparison-pdf.ts` (jsPDF paysage), `/api/stations/comparison/pdf`, `station-compare-dialog.tsx`, `black-baril-comparison.css` et les deux points d'intégration tableau/carte.

Validation : quatre tests métier dans `tooling/check-station-comparison.cjs`, TypeScript ciblé sur six sources, ESLint et recette Chrome locale. Six colonnes vérifiées à 1366 × 768 ; PDF réel de trois pages rendu et inspecté. Rapports et captures de recette dans `local-recovery/comparison-2026-10-24/`. Les fenêtres étroites ou peu hautes conservent un défilement de secours pour préserver la lisibilité.
