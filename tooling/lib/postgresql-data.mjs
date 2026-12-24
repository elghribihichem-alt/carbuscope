import { createHash } from 'node:crypto'

export const identifier = value => '"' + value.replaceAll('"', '""') + '"'
export const literal = value => "'" + String(value).replaceAll("'", "''") + "'"
export const columns = model => model.fields.filter(field => field.kind !== 'object')

export function timestamp(value) {
  if (value === null) return null
  let input = value
  if (typeof input === 'string' && /^\d{4}-\d\d-\d\d[ T]/.test(input) && !/(Z|[+-]\d\d:\d\d)$/.test(input)) input = input.replace(' ', 'T') + 'Z'
  const result = new Date(input).getTime()
  if (!Number.isFinite(result)) throw new Error('Date SQLite invalide ; transfert interrompu sans conversion approximative.')
  return result
}

export function sqlValue(field, value) {
  if (value === null) return 'NULL'
  if (field.type === 'Json') return literal(typeof value === 'string' ? value : JSON.stringify(value)) + '::jsonb'
  if (field.type === 'DateTime') return literal(new Date(timestamp(value)).toISOString()) + '::timestamp(3)'
  if (field.type === 'Boolean') {
    if (![0, 1, false, true].includes(value)) throw new Error('Booléen SQLite invalide.')
    return value ? 'TRUE' : 'FALSE'
  }
  if (['Int', 'Float', 'BigInt', 'Decimal'].includes(field.type)) {
    if (!Number.isFinite(Number(value))) throw new Error('Nombre SQLite invalide.')
    return String(value)
  }
  if (field.type === 'Bytes') return `decode(${literal(Buffer.from(value).toString('hex'))}, 'hex')`
  if (String(value).includes('\0')) throw new Error('Texte contenant un octet nul, incompatible avec PostgreSQL.')
  return literal(value)
}

export function sourceRow(model, row) {
  return Object.fromEntries(columns(model).map(field => {
    const value = row[field.dbName ?? field.name]
    if (field.type === 'Json') return [field.name, value === null ? { sqlNull: true } : { jsonValue: typeof value === 'string' ? JSON.parse(value) : value }]
    if (field.type === 'DateTime') return [field.name, timestamp(value)]
    if (field.type === 'Boolean') return [field.name, value === null ? null : Boolean(value)]
    return [field.name, value]
  }))
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]))
  return value
}
export function fingerprint(rows) {
  const normalized = rows.map(row => JSON.stringify(canonical(row))).sort()
  return createHash('sha256').update(normalized.join('\n')).digest('hex')
}

export function postgresRowsQuery(model) {
  const replacements = columns(model).filter(field => ['DateTime', 'Json'].includes(field.type)).flatMap(field => {
    const col = 't.' + identifier(field.dbName ?? field.name)
    const value = field.type === 'DateTime'
      ? `(EXTRACT(EPOCH FROM ${col}) * 1000)::bigint`
      : `CASE WHEN ${col} IS NULL THEN jsonb_build_object('sqlNull',true) ELSE jsonb_build_object('jsonValue',${col}) END`
    return [literal(field.name), value]
  })
  const row = 'to_jsonb(t)' + (replacements.length ? ` || jsonb_build_object(${replacements.join(',')})` : '')
  return `SELECT json_build_object('table',${literal(model.name)},'rows',COALESCE(jsonb_agg(${row}),'[]'::jsonb)) FROM ${identifier(model.dbName ?? model.name)} t;`
}

export function orderedModels(models) {
  const result = [], pending = new Map(models.map(model => [model.name, model]))
  while (pending.size) {
    const ready = [...pending.values()].filter(model => model.fields.filter(field => field.kind === 'object' && field.relationFromFields?.length && field.type !== model.name).every(field => !pending.has(field.type)))
    if (!ready.length) throw new Error('Cycle de clés étrangères : migration ordonnée à adapter avant transfert.')
    for (const model of ready) { result.push(model); pending.delete(model.name) }
  }
  return result
}
