'use client'

import { useEffect, useMemo, useState } from 'react'

/** Only the draft matching the current signed identity and context can be rendered. */
export function useRadarDraft<T>(key: string | null, decode: (value: unknown) => T) {
  const [record, setRecord] = useState<{ key: string; value: T } | null>(null)
  const value = useMemo(() => record?.key === key ? record!.value : decode(null), [record, key, decode])

  useEffect(() => {
    if (!key) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      let stored: unknown = null
      try {
        const raw = sessionStorage.getItem(key)
        stored = raw ? JSON.parse(raw) : null
      } catch { /* Storage may be disabled or contain an invalid draft. */ }
      setRecord(current => current?.key === key ? current : { key, value: decode(stored) })
    })
    return () => { active = false }
  }, [key, decode])

  const save = (next: T) => {
    if (!key) return
    setRecord({ key, value: next })
    try { sessionStorage.setItem(key, JSON.stringify(next)) } catch { /* Keep the in-memory draft. */ }
  }

  const reset = () => {
    if (!key) return
    setRecord({ key, value: decode(null) })
    try { sessionStorage.removeItem(key) } catch { /* The current draft is already cleared. */ }
  }

  return { value, save, reset }
}
