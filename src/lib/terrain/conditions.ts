/**
 * Conditions d'utilisation de l'application terrain BLACK BARIL. Toute modification du texte = nouvelle VERSION :
 * le contrôleur les accepte de nouveau. Texte de démonstration, à faire relire avant production (déclaration INPDP).
 */
export const CONDITIONS_VERSION = '2026-12-16'

export const CONDITIONS: { titre: string; texte: string }[] = [
  { titre: 'À quoi sert l’application', texte: 'Elle vous donne vos missions de contrôle de stations-service, vos formulaires et vos honoraires, et vous permet d’échanger avec votre responsable. Vous ne voyez que les stations qui vous sont confiées, pendant la mission.' },
  { titre: 'Votre position', texte: 'Votre position est relevée seulement à ces moments : quand vous commencez votre journée, quand vous la reprenez après une pause, quand vous la terminez, au début de chaque visite et à chaque envoi. Jamais en continu, jamais pendant une pause.' },
  { titre: 'Vos photos et réponses', texte: 'Les photos sont prises dans l’application, sur place. Vos réponses, photos, heures et positions servent à valider vos visites et à calculer vos honoraires.' },
  { titre: 'Qui voit quoi', texte: 'Votre responsable voit votre état (en mission, en pause, journée terminée), vos envois et la dernière position relevée, avec son heure. Aucune autre enseigne n’y a accès.' },
  { titre: 'Vos données', texte: 'L’enseigne garde votre nom et votre téléphone pour vous confier des missions. Vous pouvez demander à ne plus figurer dans sa liste d’intervenants.' },
]
