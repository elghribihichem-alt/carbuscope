import { NextResponse } from "next/server"
import { getSessionUser } from "@/lib/auth"
import { canWritePlatform } from "./platform-write-policy"

export function withPlatformWritePolicy<Args extends [Request, ...unknown[]], Result>(handler: (...args: Args) => Promise<Result>) {
  return async (...args: Args): Promise<Result | NextResponse> => {
    const actor = await getSessionUser()
    if (actor?.role === "SUPER_ADMIN" && !canWritePlatform(actor.platformMfa, args[0].url)) {
      return NextResponse.json({ error: "Activez la 2FA, puis reconnectez-vous pour modifier la plateforme." }, { status: 403 })
    }
    return handler(...args)
  }
}
