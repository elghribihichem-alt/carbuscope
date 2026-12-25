export async function envoyer(url: string, method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', corps?: unknown): Promise<unknown> {
  const r = await fetch(url, { method, cache: 'no-store', ...(corps ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) } : {}) }), d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error ?? 'Enregistrement indisponible.')
  return d
}
