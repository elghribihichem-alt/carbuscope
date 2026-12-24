'use client'
import { createContext } from 'react'

/** Optional shared horizontal status row; other maps keep their existing controls. */
export const MapStatusHostContext = createContext<HTMLElement | null>(null)
