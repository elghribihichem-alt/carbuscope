/** CSV lu par Excel en français : point-virgule, accents, et une cellule qui commence par une formule reste du texte. */
const cellule = (v: string | number) => {
  const t = String(v), sur = typeof v === 'string' && /^[=+\-@\t\r]/.test(t) ? `'${t}` : t
  return /[";\r\n]/.test(sur) ? `"${sur.replace(/"/g, '""')}"` : sur
}
export const enCsv = (lignes: (string | number)[][]) => '\ufeff' + lignes.map(l => l.map(cellule).join(';')).join('\r\n')
export function telechargerCsv(texte: string, nom: string) {
  const url = URL.createObjectURL(new Blob([texte], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a')
  a.href = url; a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}
