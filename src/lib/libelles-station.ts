/**
 * Libellés d'affichage des stations. N'altère jamais la donnée : la recherche,
 * les exports et la fiche gardent le nom tel qu'il a été livré.
 *
 * Le fichier source écrit beaucoup de noms tout en capitales (« EL KANTARA
 * ZARZIS »). Une liste en capitales se lit mal ; on la remet en casse de titre.
 * Les sigles (GP, RN, PK, OLA, SNDP…) et les mots qui portent un chiffre (GP10)
 * restent intacts. Un nom déjà en casse mixte n'est pas touché.
 */
const SIGLES = new Set(['OLA', 'SNDP', 'STE', 'STB', 'BNA', 'ZI', 'ZT', 'GP', 'RN', 'RR', 'RL', 'MC', 'PK', 'KM', 'BP', 'TN'])
const PETITS_MOTS: Record<string, string> = { DE: 'de', DU: 'du', DES: 'des', ET: 'et', D: 'd', L: 'l' }
const MOTS_ARABES: Record<string, string> = { EL: 'El', LA: 'La', LE: 'Le', BEN: 'Ben', BIR: 'Bir', AIN: 'Aïn', BOU: 'Bou', OUM: 'Oum', HAY: 'Hay', CITE: 'Cité', OUED: 'Oued', SIDI: 'Sidi', BORJ: 'Borj', DAR: 'Dar', RAS: 'Ras' }

export function casseNomStation(nom: string): string {
  if (!nom || /[a-zà-ÿ]/.test(nom.replace(/\b(pk|km)\b/gi, ''))) return nom
  return nom.split(/(\s+|-|\/|')/).map((mot, i) => {
    if (!/^[A-ZÀ-Ÿ]+$/.test(mot)) return mot
    if (MOTS_ARABES[mot]) return MOTS_ARABES[mot]
    if (i > 0 && PETITS_MOTS[mot]) return PETITS_MOTS[mot]
    if (SIGLES.has(mot) || mot.length <= 2) return mot
    return mot.charAt(0) + mot.slice(1).toLowerCase()
  }).join('')
}
