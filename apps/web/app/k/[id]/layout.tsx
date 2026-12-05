import type { Metadata } from 'next'

// The page is a client component; its metadata lives here. Knock links are private capabilities: keep them unindexed.
export const metadata: Metadata = { title: 'Your knock', robots: { index: false, follow: false } }

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
