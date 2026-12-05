import type { Metadata } from 'next'

// The page is a client component; its metadata lives here. Approve links are the owner's: keep them unindexed.
export const metadata: Metadata = { title: 'Decide on a knock', robots: { index: false, follow: false } }

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
