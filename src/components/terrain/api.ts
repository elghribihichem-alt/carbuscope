'use client'
export type TReponse<T> = ({ ok: true } & T) | { ok: false; error: string; code?: string }
export async function tapi<T = Record<string, unknown>>(url: string, init?: RequestInit): Promise<TReponse<T>> {
  try {
    const r = await fetch(url, { cache: 'no-store', credentials: 'same-origin', ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } })
    const j = await r.json().catch(() => ({ ok: false, error: 'Réponse illisible.' }))
    return j as TReponse<T>
  } catch { return { ok: false, error: 'Pas de réseau : vérifiez votre connexion et réessayez.' } }
}
