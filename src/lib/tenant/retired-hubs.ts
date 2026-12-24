import {NextResponse} from 'next/server'
import {withMatrix} from './matrix-route-guard'
/** Retire incompatible generations explicitly; never mutate through their old contracts. */
export const retiredHubsRoute=withMatrix(async(_req:Request)=>NextResponse.json({error:'Cet ancien parcours Hubs a été remplacé par le registre des sites et ateliers.',replacement:'/api/hubs/workspace'},{status:410}))
