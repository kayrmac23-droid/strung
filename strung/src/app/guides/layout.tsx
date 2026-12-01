import type { Metadata } from 'next'

// Server layout so this client-rendered route can set its own <title>.
export const metadata: Metadata = { title: 'Learn' }

export default function LearnLayout({ children }: { children: React.ReactNode }) {
  return children
}
