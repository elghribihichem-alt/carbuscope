import {Prisma} from '@prisma/client'
import {TENANT_PRIVATE_MODELS,PLATFORM_REFERENCE_MODELS,LEGACY_TENANT_KEYS,PLATFORM_ONLY_MODELS,SHARED_INTAKE_MODELS,TENANT_REPOSITORY_MODELS} from '../src/lib/tenant/models'
const known=new Set<string>(['User','Station','MediaFace',...TENANT_PRIVATE_MODELS,...PLATFORM_REFERENCE_MODELS,...Object.keys(LEGACY_TENANT_KEYS),...PLATFORM_ONLY_MODELS,...SHARED_INTAKE_MODELS,...TENANT_REPOSITORY_MODELS])
const missing=Prisma.dmmf.datamodel.models.map(model=>model.name).filter(model=>!known.has(model))
if(missing.length)throw new Error('Modèles à classifier avant accès client : '+missing.join(', '))
console.log(JSON.stringify({models:Prisma.dmmf.datamodel.models.length,unclassified:missing,policy:'Nouveau modèle non classifié : accès client refusé par défaut'}))
