/**
 * Clé de comparaison d'un nom de lieu, SOURCE UNIQUE (navigateur et serveur) : sans accents, minuscules, article initial
 * retiré (« La Soukra » = « Soukra », « El Metlaoui » = « Metlaoui », « Al Munastir » = « Munastir »), puis lettres et
 * chiffres seulement (« Djerba - Midoun » = « Djerba Midoun »).
 * Même règle que tooling/apply-referentiel-r1.cjs, qui a calculé les clés des variantes en base : ne pas la changer sans
 * recalculer la colonne TerritoireVariante.cle.
 */
export function cleLieu(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
    .replace(/^(la|le|les|el|al|l)(\s+|\s*['’-]\s*)/i, '')
    .toLowerCase().replace(/[^a-z0-9]/g, '')
}

/** Nom saisi par une personne : espaces réduits, 2 à 80 caractères, sans caractère de contrôle. */
export function nettoyerNomLieu(s: string): string | null {
  const v = s.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim()
  return v.length >= 2 && v.length <= 80 && cleLieu(v).length >= 2 ? v : null
}
