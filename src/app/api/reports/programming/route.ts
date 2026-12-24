import { NextResponse } from 'next/server'
import { z, ZodError } from 'zod'
import { getSessionUser } from '@/lib/auth'
import { reportPlanInput } from '@/lib/report-programming'
import { withMatrix } from '@/lib/tenant/matrix-route-guard'
import { withTenantErrors } from '@/lib/tenant/route-errors'
import { ReportConflict } from '@/lib/tenant/report-center'
import { readProgramming, saveProgram, testProgram, toggleProgram } from '@/lib/tenant/report-programming'

export const dynamic='force-dynamic'
const id=z.string().uuid(), version=z.number().int().positive()
const create=z.discriminatedUnion('action',[
  z.object({action:z.literal('create'),input:reportPlanInput}).strict(),
  z.object({action:z.literal('test'),id}).strict(),
])
const update=z.discriminatedUnion('action',[
  z.object({action:z.literal('save'),id,version,input:reportPlanInput}).strict(),
  z.object({action:z.literal('toggle'),id,version,active:z.boolean()}).strict(),
])

async function handle(request:Request){
  try {
    const actor=await getSessionUser()
    if(!actor)return NextResponse.json({error:'Connexion requise.'},{status:401})
    if(request.method==='GET')return NextResponse.json(await readProgramming(actor))
    const body:unknown=await request.json()
    if(request.method==='POST'){
      const command=create.parse(body)
      return NextResponse.json(command.action==='create'?{plan:await saveProgram(actor,command.input)}:{run:await testProgram(actor,command.id)},{status:201})
    }
    const command=update.parse(body)
    return NextResponse.json({plan:command.action==='save'?await saveProgram(actor,command.input,command.id,command.version):await toggleProgram(actor,command.id,command.version,command.active)})
  }catch(error){
    if(error instanceof ReportConflict)return NextResponse.json({error:error.message},{status:409})
    if(error instanceof ZodError||error instanceof SyntaxError)return NextResponse.json({error:error instanceof ZodError?error.issues[0]?.message:'Données invalides.'},{status:400})
    throw error
  }
}
export const GET=withMatrix(withTenantErrors(handle))
export const POST=withMatrix(withTenantErrors(handle))
export const PATCH=withMatrix(withTenantErrors(handle))
