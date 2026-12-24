/**
 * Icône de Sonde, l'agent de BLACK BARIL : une sonde qui descend vers un point et les ondes qui en remontent.
 * Dessinée pour l'outil (hors bibliothèque d'icônes) afin de ne pas ressembler aux « étincelles » des assistants génériques.
 */
export function SondeIcon({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 2.5v8.2" />
    <path d="M9.6 5.2 12 2.5l2.4 2.7" />
    <circle cx="12" cy="13.2" r="1.9" fill="currentColor" stroke="none" />
    <path d="M7.6 16.6a6.2 6.2 0 0 0 8.8 0" />
    <path d="M4.6 19.4a10.4 10.4 0 0 0 14.8 0" opacity=".55" />
  </svg>
}
