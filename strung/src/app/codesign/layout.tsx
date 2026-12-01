import type { Metadata } from 'next'

// Server layout so this client-rendered route can set its own <title>.
export const metadata: Metadata = { title: 'Co-design' }

export default function CoDesignLayout({ children }: { children: React.ReactNode }) {
  return children
}
