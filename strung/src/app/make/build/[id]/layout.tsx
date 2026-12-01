import type { Metadata } from 'next'

// Server layout so this client-rendered route can set its own <title>.
// Absolute: the parent make/layout.tsx sets a plain string title, which stops
// the root '%s · Strung' template reaching this segment.
export const metadata: Metadata = { title: { absolute: 'Build · Strung' } }

export default function BuildLayout({ children }: { children: React.ReactNode }) {
  return children
}
