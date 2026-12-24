import {NextResponse} from 'next/server'
import {ZodError} from 'zod'
import {CalculationContractError} from './rules'
export async function calculationResponse(work:()=>Promise<Response>){try{return await work()}catch(e){if(e instanceof ZodError||e instanceof SyntaxError||e instanceof URIError)return NextResponse.json({error:e instanceof ZodError?e.issues[0]?.message:'Requête de calcul invalide.'},{status:400});if(e instanceof CalculationContractError){const status=e.code==='FORBIDDEN'?403:e.code==='NOT_FOUND'?404:['VERSION_CONFLICT','STALE_RESULT','CHANGED_RESULT'].includes(e.code)?409:422;return NextResponse.json({error:e.message,code:e.code},{status})}throw e}}
