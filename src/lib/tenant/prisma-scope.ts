import { Prisma, type PrismaClient } from '@prisma/client'
import { TENANT_PRIVATE_MODELS } from './models'

export type TenantScope = { tenantId: string | null; userId: string; role: string; brandSlug: string | null; matrix?:import('./matrix-policy').MatrixAccess|null } | null
const privateModels = new Set<string>(TENANT_PRIVATE_MODELS)
const models = new Map(Prisma.dmmf.datamodel.models.map(model => [model.name, model]))
const delegate = (client: object, model: string): any => (client as any)[model[0].toLowerCase() + model.slice(1)]
const array = (value: any): any[] => Array.isArray(value) ? value : [value]

export class TenantScopeError extends Error {
  constructor(message = 'Opération hors du périmètre de votre enseigne.') { super(message); this.name = 'TenantScopeError' }
}

/** Policy enforced for every Prisma operation on operational models, including nested writes.
 * The resolver is request-local. No tenant identity or private rows are cached globally. */
export function createTenantClient(base: PrismaClient, resolveScope: () => Promise<TenantScope>) {
  async function scopedWhere(where: any, tenantId: string) {
    return { ...where, AND: [...(where?.AND ? array(where.AND) : []), { tenantId }] }
  }

  async function scopeSelection(modelName: string, input: any, tenantId: string): Promise<{ args: any; guards: any[] }> {
    const output = { ...input }
    const guards: any[] = []
    for (const key of ['select', 'include']) {
      if (!output[key]) continue
      output[key] = { ...output[key] }
      for (const field of models.get(modelName)?.fields ?? []) {
        const value = output[key][field.name]
        if (field.kind !== 'object' || !value) continue
        const nested = await scopeSelection(field.type, value === true ? {} : value, tenantId)
        const child = nested.args
        if (field.isList) {
          if (privateModels.has(field.type)) child.where = await scopedWhere(child.where, tenantId)
          if (nested.guards.length) {
            child.where = { ...child.where, AND: [...(child.where?.AND ? array(child.where.AND) : []), ...nested.guards] }
          }
        } else {
          // Required to-one relations do not accept a nested `where` in Prisma.
          // Constrain the parent instead, also checking any deeper to-one relations.
          const relatedGuards = privateModels.has(field.type) ? [{ tenantId }, ...nested.guards] : nested.guards
          if (relatedGuards.length) {
            const related = { [field.name]: { is: { AND: relatedGuards } } }
            guards.push(field.isRequired ? related : { OR: [{ [field.name]: { is: null } }, related] })
          }
        }
        output[key][field.name] = Object.keys(child).length ? child : true
      }
      const count = output[key]._count
      if (count && typeof count === 'object' && count.select) {
        const select = { ...count.select }
        for (const field of models.get(modelName)?.fields ?? []) {
          if (select[field.name] && privateModels.has(field.type)) {
            const item = select[field.name] === true ? {} : select[field.name]
            select[field.name] = { ...item, where: await scopedWhere(item.where, tenantId) }
          }
        }
        output[key]._count = { ...count, select }
      }
    }
    return { args: output, guards }
  }

  async function prepare(modelName: string, input: any, scope: NonNullable<TenantScope>): Promise<any> {
    if (!input || typeof input !== 'object') return input
    const data = { ...input }
    if (privateModels.has(modelName)) data.tenantId = scope.tenantId
    const model = models.get(modelName)
    if(privateModels.has(modelName) && model?.fields.some(field=>field.name==='brandSlug'))data.brandSlug=scope.brandSlug
    for (const field of model?.fields ?? []) {
      if (field.kind !== 'object') continue
      const targetPrivate = privateModels.has(field.type)
      // Prevent a child from connecting to a parent owned by another tenant.
      if (targetPrivate && field.relationFromFields?.length) {
        const keys = field.relationFromFields
        if (keys.every(key => data[key] !== undefined && data[key] !== null)) {
          const where = Object.fromEntries(keys.map((key, i) => [field.relationToFields![i], data[key]]))
          if (!await delegate(base, field.type).findFirst({ where: { ...where, tenantId: scope.tenantId } })) throw new TenantScopeError()
        }
      }
      const nested = data[field.name]
      if (!nested || typeof nested !== 'object') continue
      data[field.name] = { ...nested }
      const out = data[field.name]
      for (const op of ['create', 'createMany'] as const) {
        if (!out[op]) continue
        const values = op === 'createMany' ? out[op].data : out[op]
        const prepared = await Promise.all(array(values).map(value => prepare(field.type, value, scope)))
        if (op === 'createMany') out[op] = { ...out[op], data: prepared }
        else out[op] = Array.isArray(values) ? prepared : prepared[0]
      }
      if (targetPrivate && (out.connect || out.set)) {
        for (const where of array(out.connect ?? out.set)) {
          if (!await delegate(base, field.type).findFirst({ where: await scopedWhere(where, scope.tenantId!) })) throw new TenantScopeError()
        }
      }
      // These shapes need explicit handlers rather than an unchecked nested bypass.
      if (out.connectOrCreate || out.upsert || out.update || out.updateMany || out.delete || out.deleteMany || out.disconnect) {
        throw new TenantScopeError('Cette modification relationnelle doit utiliser une opération explicite dans le périmètre du tenant.')
      }
    }
    if (modelName === 'MediaMemberSetting' && typeof data.userId === 'string') {
      const member = await base.user.findUnique({ where: { id: data.userId } })
      if (!member || member.tenantId !== scope.tenantId) throw new TenantScopeError()
    }
    return data
  }

  return base.$extends({ name: 'black-baril-private-tenants', query: {
    $allModels: { async $allOperations({ model, operation, args, query }) {
      if (!privateModels.has(model)) return query(args)
      const scope = await resolveScope()
      if (scope?.role === 'SUPER_ADMIN') {
        const next:any={...args}
        const assign=async(input:any)=>{
          const data={...input}
          if(typeof data.brandSlug==='string' && !data.tenantId){const brand=await base.brand.findUnique({where:{slug:data.brandSlug},select:{id:true}});if(brand)data.tenantId=brand.id}
          return data
        }
        if(operation==='create'&&next.data)next.data=await assign(next.data)
        if(operation==='createMany'&&next.data)next.data=await Promise.all(array(next.data).map(assign))
        if(operation==='upsert'&&next.create)next.create=await assign(next.create)
        return query(next)
      }
      const tenantId = scope?.tenantId ?? '__NO_TENANT__'
      const mutable = ['create', 'createMany', 'createManyAndReturn', 'update', 'updateMany', 'updateManyAndReturn', 'upsert', 'delete', 'deleteMany'].includes(operation)
      if (mutable && (!scope?.tenantId || (scope.matrix ? !scope.matrix.enabled : scope.role === 'VIEWER'))) throw new TenantScopeError('Session de gestion de l’enseigne requise.')
      const next: any = { ...args }
      if (!['create', 'createMany', 'createManyAndReturn'].includes(operation)) next.where = await scopedWhere(next.where, tenantId)
      if (next.data) next.data = Array.isArray(next.data)
        ? await Promise.all(next.data.map((row: any) => prepare(model, row, scope!)))
        : await prepare(model, next.data, scope!)
      if (operation === 'upsert') {
        next.create = await prepare(model, next.create, scope!)
        next.update = await prepare(model, next.update, scope!)
      }
      const selection = await scopeSelection(model, next, tenantId)
      if (selection.guards.length && !['create', 'createMany', 'createManyAndReturn'].includes(operation)) {
        selection.args.where = { ...selection.args.where, AND: [...(selection.args.where?.AND ? array(selection.args.where.AND) : []), ...selection.guards] }
      }
      return query(selection.args)
    } },
  } })
}
