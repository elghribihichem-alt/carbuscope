/** Application terrain BLACK BARIL (/terrain) : web mobile, hors du menu du SaaS, thème clair lisible au soleil. */
import type { Metadata, Viewport } from 'next'
import '@/styles/black-baril-terrain.css'

export const metadata: Metadata = { title: 'BLACK BARIL Terrain', description: 'Missions de contrôle des stations-service', robots: { index: false, follow: false } }
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#14181f' }

export default function TerrainLayout({ children }: { children: React.ReactNode }) {
  return <div className="tx">{children}</div>
}
