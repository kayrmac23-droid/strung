import type { Metadata } from 'next'

// Server layout so this client-rendered route can set its own <title>.
export const metadata: Metadata = { title: 'Bench' }

export default function BenchLayout({ children }: { children: React.ReactNode }) {
  return children
}
