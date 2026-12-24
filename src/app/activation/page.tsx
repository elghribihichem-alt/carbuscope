import type { Metadata } from 'next'
import { ActivationForm } from './activation-form'

export const metadata: Metadata = { title: 'Activation du compte — BLACK BARIL', robots: { index: false, follow: false }, referrer: 'no-referrer' }

export default function ActivationPage() {
  return <main className="mx-auto flex min-h-dvh max-w-lg items-center px-5 py-10"><ActivationForm/></main>
}
