import { z } from 'zod'
import { texte } from './affichage'

/** La facture d'une régie pour une campagne : elle se compare aux dinars prouvés. */
export const factureSchema = z.object({ id: z.string().min(1).max(40), regie: z.string().max(80), reference: texte(60, 1, 'Indiquez le numéro de la facture.'), montant: z.number('Indiquez le montant.').min(0).max(10_000_000), le: z.iso.date('Indiquez la date de la facture.') }).strict()
export type Facture = z.infer<typeof factureSchema>
