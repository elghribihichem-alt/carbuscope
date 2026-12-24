import type { Lecture } from '@/lib/gares-louages'
/** Hors de la carte (Leaflet ne se charge que dans le navigateur). */
export const COULEUR_LECTURE: Record<Lecture, string> = { ABSENTE: 'var(--c-terra)', DISPUTEE: 'var(--c-amber)', EN_TETE: 'var(--c-brown)', VIDE: 'var(--c-ink-muted)', NON_MESUREE: 'var(--c-paper)' }
