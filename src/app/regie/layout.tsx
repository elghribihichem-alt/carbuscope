/** Page des régies (/regie) : une campagne, leurs faces, rien d'autre. Hors des comptes et du menu de l'enseigne. */
import type { Metadata, Viewport } from 'next'
import '@/styles/black-baril-terrain.css'
import '@/styles/black-baril-regie.css'

export const metadata: Metadata = { title: 'BLACK BARIL Régies', robots: { index: false, follow: false } }
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#14181f' }
export default function RegieLayout({ children }: { children: React.ReactNode }) { return <div className="tx">{children}</div> }
