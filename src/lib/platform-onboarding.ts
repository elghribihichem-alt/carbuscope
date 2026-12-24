import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { Prisma, type PrismaClient } from '@prisma/client'
import { ALL_STATIONS, PROFILE_TEMPLATES } from './tenant/matrix-policy'
import { blocksTenantAccess, TENANT_ACCESS_EPOCH } from './tenant/contract-access'

const INVITATION = 'PLATFORM_OWNER_INVITATION'
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex')
type Actor = { id: string; name: string; email: string }
type SetupInput = { slug: string; brandName: string; color: string; plan: string; ownerName: string; ownerEmail: string }
type Invitation = { hash: string; expiresAt: number; acceptedAt: number | null }
export class PlatformSetupError extends Error {
  constructor(message: string, public status = 409) { super(message) }
}

export async function logPlatformChange(tx: Prisma.TransactionClient, actor: Actor, tenant: { id: string; slug: string }, action: string,
  entityType: string, entityId: string, before: Prisma.InputJsonObject, after: Prisma.InputJsonObject, message: string) {
  await tx.tenantDataAudit.create({ data: { tenantId: tenant.id, actorId: actor.id, actorName: actor.name, entityType, entityId, action, before, after } })
  await tx.auditEvent.create({ data: { kind: entityType === 'SAAS_CONTRACT' ? 'CONTRAT' : 'UTILISATEUR', actor: actor.email, brandSlug: tenant.slug, message } })
}

async function issueInvitation(tx: Prisma.TransactionClient, actor: Actor, tenant: { id: string; slug: string }, owner: { id: string; email: string }, version?: number) {
  const token = owner.id + '.' + randomBytes(32).toString('base64url')
  const expiresAt = Date.now() + 48 * 60 * 60 * 1000
  const key = { tenantId: tenant.id, entityType: INVITATION, entityId: owner.id }
  const values: Invitation = { hash: tokenHash(token), expiresAt, acceptedAt: null }
  if (version === undefined) await tx.tenantCatalogValue.create({ data: { ...key, kind: 'PRIVATE', values } })
  else {
    const changed = await tx.tenantCatalogValue.updateMany({ where: { ...key, version }, data: { values, version: { increment: 1 } } })
    if (!changed.count) throw new PlatformSetupError('L’invitation a changé. Actualisez avant de réessayer.')
  }
  await logPlatformChange(tx, actor, tenant, 'ISSUE_INVITATION', INVITATION, owner.id, {}, { expiresAt }, 'Invitation du compte garant créée.')
  return { token, expiresAt: new Date(expiresAt).toISOString(), email: owner.email }
}

export function provisionTenant(db: PrismaClient, actor: Actor, input: SetupInput) {
  return db.$transaction(async tx => {
    const plan = await tx.saasPlan.findUnique({ where: { code: input.plan } })
    if (!plan?.active) throw new PlatformSetupError('Choisissez un plan actif.', 400)
    const brand = await tx.brand.create({ data: { slug: input.slug, name: input.brandName, color: input.color } })
    const contract = await tx.saasContract.create({ data: {
      brandSlug: brand.slug, brandName: brand.name, color: brand.color, plan: plan.code, status: 'ESSAI',
      renewsAt: new Date(Date.now() + 30 * 86_400_000), monthlyFee: plan.monthlyFee, seats: plan.seatsIncluded,
      stationQuota: plan.stationQuota, contactName: input.ownerName, contactEmail: input.ownerEmail,
    } })
    const owner = await tx.user.create({ data: { tenantId: brand.id, brandSlug: brand.slug, name: input.ownerName, email: input.ownerEmail, role: 'ADMIN', active: false } })
    for (const template of PROFILE_TEMPLATES) {
      const profile = await tx.tenantAccessProfile.create({ data: {
        tenantId: brand.id, name: template.name, description: template.description, permissions: template.permissions,
        stationScope: ALL_STATIONS, isProtected: 'protected' in template && template.protected,
      } })
      if (template.key === 'ADMIN') await tx.tenantMemberAccess.create({
        data: { tenantId: brand.id, userId: owner.id, profileId: profile.id, isOwner: true },
      })
    }
    await tx.tenantAccessConfig.create({ data: { tenantId: brand.id, disabledModules: [] } })
    await logPlatformChange(tx, actor, brand, 'CREATE_TENANT', 'SAAS_CONTRACT', contract.id, {}, { brand: brand.slug, plan: plan.code, status: 'ESSAI', ownerId: owner.id }, 'Enseigne créée avec un contrat d’essai et un compte garant.')
    return { brandSlug: brand.slug, invitation: await issueInvitation(tx, actor, brand, owner) }
  })
}

export function reissueOwnerInvitation(db: PrismaClient, actor: Actor, slug: string) {
  return db.$transaction(async tx => {
    const tenant = await tx.brand.findUnique({ where: { slug }, select: { id: true, slug: true } })
    if (!tenant) throw new PlatformSetupError('Enseigne introuvable.', 404)
    const contract = await tx.saasContract.findUnique({ where: { brandSlug: slug } })
    if (!contract || blocksTenantAccess(contract.status)) throw new PlatformSetupError('Le contrat doit autoriser l’accès avant de renvoyer une invitation.')
    const member = await tx.tenantMemberAccess.findFirst({
      where: { tenantId: tenant.id, enabled: true, isOwner: true, user: { tenantId: tenant.id, active: false, passwordHash: null } },
      select: { user: { select: { id: true, email: true } } },
    })
    if (!member) throw new PlatformSetupError('Aucun compte garant en attente d’activation.')
    const previous = await tx.tenantCatalogValue.findUnique({
      where: { tenantId_entityType_entityId: { tenantId: tenant.id, entityType: INVITATION, entityId: member.user.id } },
    })
    if (!previous || (previous.values as Invitation).acceptedAt !== null) throw new PlatformSetupError('Aucun lien à renouveler pour ce compte garant.')
    return issueInvitation(tx, actor, tenant, member.user, previous.version)
  })
}

export function acceptOwnerInvitation(db: PrismaClient, token: string, createPasswordHash: () => string) {
  return db.$transaction(async tx => {
    const owner = await tx.user.findUnique({
      where: { id: token.split('.')[0] },
      select: { id: true, name: true, email: true, role: true, active: true, passwordHash: true, tenant: { select: { id: true, slug: true } },
        matrixMembership: { select: { enabled: true, isOwner: true, tenantId: true } } },
    })
    const invalid = () => new PlatformSetupError('Invitation invalide, expirée ou déjà utilisée.', 400)
    if (!owner?.tenant || owner.role !== 'ADMIN' || owner.active || owner.passwordHash) throw invalid()
    const tenant = owner.tenant
    if (!owner.matrixMembership?.enabled || !owner.matrixMembership.isOwner || owner.matrixMembership.tenantId !== tenant.id) throw invalid()
    const contract = await tx.saasContract.findUnique({ where: { brandSlug: tenant.slug }, select: { status: true } })
    if (!contract || blocksTenantAccess(contract.status)) throw invalid()
    const key = { tenantId: tenant.id, entityType: INVITATION, entityId: owner.id }
    const row = await tx.tenantCatalogValue.findUnique({ where: { tenantId_entityType_entityId: key } })
    const current = row?.values as Invitation | null
    if (!row || !current || !/^[a-f0-9]{64}$/.test(current.hash) || current.acceptedAt !== null || current.expiresAt <= Date.now() ||
      !timingSafeEqual(Buffer.from(current.hash, 'hex'), Buffer.from(tokenHash(token), 'hex'))) throw invalid()
    const consumed = await tx.tenantCatalogValue.updateMany({
      where: { ...key, version: row.version },
      data: { version: { increment: 1 }, values: { hash: '', expiresAt: current.expiresAt, acceptedAt: Date.now() } },
    })
    if (!consumed.count) throw invalid()
    const changed = await tx.user.updateMany({ where: { id: owner.id, tenantId: tenant.id, active: false, passwordHash: null }, data: { active: true, passwordHash: createPasswordHash() } })
    if (!changed.count) throw invalid()
    await logPlatformChange(tx, owner, tenant, 'ACCEPT_INVITATION', INVITATION, owner.id, { active: false }, { active: true }, 'Invitation acceptée par le compte garant.')
  })
}

const transitions: Record<string, string[]> = { ESSAI: ['ACTIF', 'SUSPENDU', 'RESILIE'], ACTIF: ['SUSPENDU', 'RESILIE'], SUSPENDU: ['ACTIF', 'RESILIE'], RESILIE: [] }

export function changeContractAccess(db: PrismaClient, actor: Actor, id: string, status: string, expectedStatus: string) {
  return db.$transaction(async tx => {
    const contract = await tx.saasContract.findUnique({ where: { id }, include: { invoices: true } })
    if (!contract) throw new PlatformSetupError('Contrat introuvable.', 404)
    if (contract.status !== expectedStatus) throw new PlatformSetupError('Le contrat a changé. Actualisez avant de réessayer.')
    if (contract.status === status) return contract
    if (!transitions[contract.status]?.includes(status)) throw new PlatformSetupError('Cette transition de contrat est indisponible.')
    const tenant = await tx.brand.findUnique({ where: { slug: contract.brandSlug }, select: { id: true, slug: true } })
    if (!tenant) throw new PlatformSetupError('Enseigne du contrat introuvable.', 404)
    const changed = await tx.saasContract.updateMany({ where: { id, status: contract.status }, data: { status } })
    if (!changed.count) throw new PlatformSetupError('Le contrat a changé. Actualisez avant de réessayer.')
    if (blocksTenantAccess(status)) {
      const key = { tenantId: tenant.id, entityType: TENANT_ACCESS_EPOCH, entityId: 'current' }
      await tx.tenantCatalogValue.upsert({
        where: { tenantId_entityType_entityId: key }, create: { ...key, kind: 'PRIVATE', values: {} },
        update: { version: { increment: 1 } },
      })
    }
    await logPlatformChange(tx, actor, tenant, 'CHANGE_STATUS', 'SAAS_CONTRACT', id, { status: contract.status }, { status }, `Contrat ${contract.brandName} : ${contract.status} → ${status}.`)
    return { ...contract, status }
  })
}
