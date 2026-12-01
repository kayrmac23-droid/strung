import type { Metadata } from 'next'

// Server layout so this client-rendered route can set its own <title>.
export const metadata: Metadata = { title: 'How it works' }

export default function HowItWorksLayout({ children }: { children: React.ReactNode }) {
  return children
}
