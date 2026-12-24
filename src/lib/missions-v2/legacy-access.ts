import {getSessionUser} from '@/lib/auth'
import {managesCampaigns} from './access'
import {TenantScopeError} from '@/lib/tenant/prisma-scope'
export async function requireLegacyMissionPilot(){const actor=await getSessionUser();if(actor?.role!=='SUPER_ADMIN'&&(!actor||!managesCampaigns(actor)))throw new TenantScopeError('Le module historique est réservé au pilotage Missions. Utilisez vos affectations dans l’espace agent V2.')}
