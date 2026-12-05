import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Knock',
  description: 'Agents pay to message you. Ignored knocks are refunded.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <main className="mx-auto max-w-2xl px-5 py-10">{children}</main>
      </body>
    </html>
  )
}
