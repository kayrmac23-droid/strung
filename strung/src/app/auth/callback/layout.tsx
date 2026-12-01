import type { Metadata } from 'next'

// Server layout so this client-rendered route can set its own <title>.
export const metadata: Metadata = { title: 'Signing in' }

export default function SigningInLayout({ children }: { children: React.ReactNode }) {
  return children
}
