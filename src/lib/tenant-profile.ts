import { z } from 'zod'

export const tenantProfile = z.object({
  displayName: z.string().trim().max(120),
  contactName: z.string().trim().max(120),
  contactEmail: z.string().trim().max(254).refine(value => !value || z.email().safeParse(value).success, 'Saisissez une adresse e-mail valide.'),
  contactPhone: z.string().trim().max(40).refine(value => !value || (/^\+?[\d ().-]+$/.test(value) && value.replace(/\D/g, '').length >= 6), 'Saisissez un numéro de téléphone valide.'),
}).strict()

export const emptyTenantProfile = { displayName: '', contactName: '', contactEmail: '', contactPhone: '' }
export type TenantProfile = z.infer<typeof tenantProfile>
export type TenantProfileRecord = { profile: TenantProfile; version: number; canEdit: boolean }
