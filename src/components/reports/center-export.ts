'use client'

export async function exportCenterPdf(id: string) {
  const response = await fetch(`/api/reports/center?download=${encodeURIComponent(id)}`, {cache:'no-store'})
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.error ?? 'Export refusé ou indisponible.')
  }
  const url = URL.createObjectURL(await response.blob())
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `black-baril-rapport-${id}.pdf`
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
