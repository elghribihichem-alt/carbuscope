import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import ts from 'typescript'
const methods=new Set(['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS'])
const missing:string[]=[];let routes=0,handlers=0
function walk(directory:string){for(const entry of fs.readdirSync(directory,{withFileTypes:true})){const file=path.join(directory,entry.name);if(entry.isDirectory()){if(entry.name!=='super')walk(file);continue}if(entry.name!=='route.ts')continue;routes++;const source=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true)
 const shadowWrapper=source.statements.some(node=>ts.isImportDeclaration(node)&&ts.isStringLiteral(node.moduleSpecifier)&&node.moduleSpecifier.text==='@/lib/shadow-v2/route'&&node.importClause?.namedBindings&&ts.isNamedImports(node.importClause.namedBindings)&&node.importClause.namedBindings.elements.some(binding=>binding.name.text==='shadowRoute'))
 for(const node of source.statements){if(!ts.canHaveModifiers(node)||!ts.getModifiers(node)?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword))continue
  if(ts.isFunctionDeclaration(node)&&node.name&&methods.has(node.name.text)){missing.push(file+':'+node.name.text);handlers++}
  if(ts.isVariableStatement(node))for(const declaration of node.declarationList.declarations){const name=declaration.name.getText(source);if(!methods.has(name))continue;handlers++;if(!declaration.initializer||!ts.isCallExpression(declaration.initializer)||!['withMatrix',...(shadowWrapper?['shadowRoute']:[])].includes(declaration.initializer.expression.getText(source)))missing.push(file+':'+name)}
 }
}}
walk('src/app/api');assert.deepEqual(missing,[],'Chaque handler hors espace plateforme doit passer par le garde audité.')
console.log(JSON.stringify({routes,handlers,missing,scope:'Routes API hors /api/super ; aucun engagement sur les tâches externes ou clics locaux.'}))
