import { platformDb } from '@/lib/db'
import { REGIE_COOKIE } from '@/lib/regie/acces'
import { fermerSession, thandle, tok } from '@/lib/terrain/session'

export const dynamic = 'force-dynamic'
export const POST = () => thandle(async () => { await fermerSession(platformDb.regieAcces, REGIE_COOKIE); return tok() })
