'use client'

import { ThemeProvider as NextThemesProvider } from 'next-themes'

/**
 * Thème unique. Les couleurs sont dans le :root de
 * src/styles/black-baril-jetons.css, sans aucune variante.
 */
export const THEMES = ['light'] as const
export type ThemeName = (typeof THEMES)[number]

export function ThemeProvider(props: React.ComponentProps<typeof NextThemesProvider>) {
  return <NextThemesProvider themes={[...THEMES]} {...props} />
}
