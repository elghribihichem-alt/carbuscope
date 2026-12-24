// Evaluate the supported Prisma read shapes AFTER applying private catalogue fields.
// This prevents filtering, counts and simulations from silently using the common value.
type Row = Record<string, any>
const array = (value: any): any[] => Array.isArray(value) ? value : [value]
const comparable = (value: any): any => value instanceof Date ? value.getTime() : value

function matches(value: any, condition: any): boolean {
  if (condition === null || typeof condition !== 'object' || condition instanceof Date) return comparable(value) === comparable(condition)
  for (const [key, expected] of Object.entries(condition) as [string,any][]) {
    if (key === 'AND') {if (!array(expected).every(c => matches(value,c))) return false}
    else if (key === 'OR') {if (!array(expected).some(c => matches(value,c))) return false}
    else if (key === 'NOT') {if (!array(expected).every(c => !matches(value,c))) return false}
    else if (key === 'equals') {if (!matches(value,expected)) return false}
    else if (key === 'not') {if (matches(value,expected)) return false}
    else if (key === 'in') {if (!expected.some((item:any)=>matches(value,item))) return false}
    else if (key === 'notIn') {if (expected.some((item:any)=>matches(value,item))) return false}
    else if (key === 'contains' || key === 'startsWith' || key === 'endsWith') {
      if (typeof value!=='string' || !value.toLocaleLowerCase('fr')[key](String(expected).toLocaleLowerCase('fr'))) return false
    }
    else if (key === 'lt') {if (!(comparable(value)<comparable(expected))) return false}
    else if (key === 'lte') {if (!(comparable(value)<=comparable(expected))) return false}
    else if (key === 'gt') {if (!(comparable(value)>comparable(expected))) return false}
    else if (key === 'gte') {if (!(comparable(value)>=comparable(expected))) return false}
    else if (key === 'some') {if (!Array.isArray(value)||!value.some(row=>matches(row,expected))) return false}
    else if (key === 'every') {if (!Array.isArray(value)||!value.every(row=>matches(row,expected))) return false}
    else if (key === 'none') {if (!Array.isArray(value)||value.some(row=>matches(row,expected))) return false}
    else if (key === 'is') {if (!matches(value,expected)) return false}
    else if (key === 'isNot') {if (matches(value,expected)) return false}
    else if (key === 'mode') continue
    else if (value===null || value===undefined || !matches(value[key],expected)) return false
  }
  return true
}

function orderValue(row:Row,order:Row):[any,string] {
  const [key,value]=Object.entries(order)[0]
  return typeof value==='string'?[row?.[key],value]:orderValue(row?.[key],value)
}
function project(row:Row,args:Row):Row {
  if(!args.select) return row
  return Object.fromEntries(Object.entries(args.select).filter(([,value])=>value).map(([key,selection])=>[
    key, typeof selection==='object' && row[key]!=null
      ? Array.isArray(row[key]) ? row[key].map((child:Row)=>project(child,selection as Row)) : project(row[key],selection as Row)
      : row[key],
  ]))
}
function aggregate(rows:Row[],args:Row):Row {
  const result:Row={}
  for(const op of ['_count','_sum','_avg','_min','_max'])if(args[op]){
    if(args[op]===true){result[op]=rows.length;continue}
    result[op]=Object.fromEntries(Object.keys(args[op]).map(key=>{
      const values=key==='_all'?rows:rows.map(row=>row[key]).filter(value=>value!=null)
      const value=op==='_count'?values.length:!values.length?null:op==='_sum'?values.reduce((a,b)=>a+b,0):op==='_avg'?values.reduce((a,b)=>a+b,0)/values.length:op==='_min'?Math.min(...values):Math.max(...values)
      return [key,value]
    }))
  }
  return result
}

export function queryCatalogRows(source:object[], operation:string,args:Row={}):any {
  if(args.cursor || args.having)throw new Error('Cette requête de catalogue doit utiliser une lecture explicitement tenant-aware.')
  let rows=(source as Row[]).filter(row=>!args.where || matches(row,args.where))
  if(operation==='groupBy'){
    const groups=new Map<string,Row[]>()
    for(const row of rows){const key=JSON.stringify(args.by.map((field:string)=>row[field]));groups.set(key,[...(groups.get(key)??[]),row])}
    rows=[...groups.values()].map(group=>({...Object.fromEntries(args.by.map((key:string)=>[key,group[0][key]])),...aggregate(group,args)}))
  }
  if(operation==='count')return args.select?aggregate(rows,{_count:args.select})._count:rows.length
  if(operation==='aggregate')return aggregate(rows,args)
  if(args.orderBy)rows.sort((a,b)=>{
    for(const order of array(args.orderBy)){const [av,dir]=orderValue(a,order);const [bv]=orderValue(b,order);const aa=comparable(av),bb=comparable(bv);const comparison=typeof aa==='string'?aa.localeCompare(bb??'','fr'):aa===bb?0:aa==null?-1:bb==null?1:aa<bb?-1:1;if(comparison)return comparison*(dir==='desc'?-1:1)}
    return String(a.id??'').localeCompare(String(b.id??''))
  })
  if(args.distinct){const seen=new Set();rows=rows.filter(row=>{const key=JSON.stringify(array(args.distinct).map(field=>row[field]));if(seen.has(key))return false;seen.add(key);return true})}
  rows=rows.slice(args.skip??0,args.take===undefined?undefined:(args.skip??0)+args.take)
  if(operation==='findUnique'||operation==='findFirst')return rows.length?project(rows[0],args):null
  if(operation==='findUniqueOrThrow'||operation==='findFirstOrThrow'){if(!rows.length)throw Object.assign(new Error('Introuvable'),{code:'P2025'});return project(rows[0],args)}
  if(operation==='findMany'||operation==='groupBy')return rows.map(row=>project(row,args))
  throw new Error('Opération de catalogue non prise en charge : '+operation)
}
