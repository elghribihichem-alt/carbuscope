// Run from the project: node --test src/lib/calculations/__tests__/run.cjs
// TypeScript is transpiled only in memory; no database, network or business writes.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- This .cjs test bootstrap intentionally uses the Node CommonJS loader.
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module')
const root = path.resolve(__dirname, '../../../..'), native = Module.createRequire(path.join(root, 'package.json')), ts = native('typescript'), cache = new Map()
function load(file) {
  if (cache.has(file)) return cache.get(file).exports
  const unit = { exports: {} }; cache.set(file, unit)
  const localRequire = specifier => {
    if (!specifier.startsWith('.') && !specifier.startsWith('@/')) return native(specifier)
    const target = specifier.startsWith('@/') ? path.join(root, 'src', specifier.slice(2)) : path.resolve(path.dirname(file), specifier)
    for (const extension of ['.ts', '.tsx']) if (fs.existsSync(target + extension)) return load(target + extension)
    throw Error('Test dependency unavailable: ' + specifier)
  }
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
  new Function('require', 'module', 'exports', '__filename', '__dirname', code)(localRequire, unit, unit.exports, file, path.dirname(file))
  return unit.exports
}
load(path.join(__dirname, 'contract.test.ts'))
