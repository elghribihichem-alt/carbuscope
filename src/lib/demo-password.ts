/**
 * Mot de passe des comptes de démonstration — SOURCE UNIQUE.
 *
 * Il était écrit en dur à cinq endroits : prisma/seed.ts, login-gate.tsx (deux
 * fois, dont le texte affiché à l'écran), user-menu.tsx, et une constante
 * périmée dans demo-accounts.ts qui ne valait déjà plus la même chose.
 * Changer l'un sans les autres rendait la connexion impossible sans que rien
 * ne le signale.
 *
 * Ce fichier n'importe rien, pour rester lisible par le script de semis.
 * Aucun secret : ces comptes ne valent qu'en développement, et la route
 * /api/auth/accounts ne répond rien en production.
 */
export const MOT_DE_PASSE_DEMO = 'motdepasse'
