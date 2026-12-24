/**
 * Noms affichés dans la démographie (lot R4d-2). Les lignes gardent leur écriture d'origine en base ; à la lecture, elles
 * portent le nom choisi par l'enseigne, retrouvé par le code.
 *   Deux lignes peuvent avoir le même code : la délégation et une localité qui en fait partie (Moknine et Sidi Bennour,
 *   Skhira et Ouled Dhaou). La localité s'affiche alors « Sidi Bennour (Moknine) » : on ne montre jamais deux « Moknine ».
 */
import { cleLieu } from './cle'
import { nomsEnseigne, referentielTerritorial } from './referentiel'

type LigneLieu = { gouvernorat: string; delegation: string; governorateCode?: string | null; delegationCode?: string | null }

export async function libellesDemographie(tenantId: string | null | undefined) {
  const [{ noms }, { parCode }] = await Promise.all([nomsEnseigne(tenantId), referentielTerritorial()])
  const gouvernorat = (code: string | null | undefined, ancien: string) => (code && noms.get(code)) || ancien
  const delegation = (code: string | null | undefined, ancien: string) => {
    const lieu = code ? parCode.get(code) : undefined, nom = code ? noms.get(code) : undefined
    if (!lieu || !nom) return ancien
    // Localité : elle est reconnue comme variante de la délégation, sans être une autre écriture de son nom.
    const localite = LOCALITES.get(cleLieu(ancien))
    return localite && cleLieu(ancien) !== cleLieu(lieu.nomDefaut) ? `${localite} (${nom})` : nom
  }
  return {
    gouvernorat, delegation,
    /** Une ligne de délégation ou de cité, avec les noms de l'enseigne. */
    ligne: <T extends LigneLieu>(r: T): T => ({ ...r, gouvernorat: gouvernorat(r.governorateCode, r.gouvernorat), delegation: delegation(r.delegationCode, r.delegation) }),
    /** Une ligne de gouvernorat. */
    ligneGouvernorat: <T extends { name: string; governorateCode?: string | null }>(r: T): T => ({ ...r, name: gouvernorat(r.governorateCode, r.name) }),
  }
}

/** Localités rattachées à une délégation (décisions de l'utilisateur, 18/12/2026). */
const LOCALITES = new Map([['Sidi Bennour', 'Sidi Bennour'], ['Ouled Dhaou', 'Ouled Dhaou'], ['Dhaou', 'Ouled Dhaou']].map(([ecriture, nom]) => [cleLieu(ecriture), nom]))
