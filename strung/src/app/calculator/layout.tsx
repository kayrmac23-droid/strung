import type { Metadata } from 'next'

// Server layout so this client-rendered route can set its own <title>.
export const metadata: Metadata = { title: 'Bead math' }

export default function BeadMathLayout({ children }: { children: React.ReactNode }) {
  return children
}
