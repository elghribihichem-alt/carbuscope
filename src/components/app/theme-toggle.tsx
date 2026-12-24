'use client'

// Un seul thème existe : « Nuit minérale » (src/styles/black-baril-jetons.css),
// forcé dans layout.tsx. Le sélecteur n'a plus rien à proposer et ne rend rien.
// Le composant reste exporté pour ne pas casser ses trois appels (en-têtes et
// écran de connexion). Version d'origine, à cinq thèmes, archivée dans
// local-recovery/themes-20261211/theme-toggle.tsx.
export function ThemeToggle(_props: { className?: string }) {
  return null
}
