import type { Metadata, Viewport } from 'next'
import { Archivo, Martian_Mono } from 'next/font/google'
import { DoorGlyph, External, PROOF, REPO, SECURITY } from './brand'
import { SiteHeader } from './ui'
import './globals.css'

const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--font-archivo' })
// Machine values only: addresses, hashes, record keys, code (Tailwind font-mono).
const martian = Martian_Mono({ subsets: ['latin'], axes: ['wdth'], variable: '--font-martian' })

// Absolute URLs for the Open Graph image: Vercel's production domain at build time, Next's default elsewhere.
const site = process.env.VERCEL_PROJECT_PRODUCTION_URL

export const metadata: Metadata = {
  metadataBase: site ? new URL(`https://${site}`) : undefined,
  title: { default: 'Knock: paid messages to an ENS name', template: '%s · Knock' },
  description:
    'Send a message to an ENS name for a small fee in test USDC. The fee waits in a vault with a refund to you already filed. If the owner replies, they keep it; if they tap Ignore, it goes back to you. Testnets only.',
  openGraph: { title: 'Knock: paid messages to an ENS name', type: 'website' },
  twitter: { card: 'summary_large_image' },
}
export const viewport: Viewport = { themeColor: '#f5f0e6' }

const SECTIONS = [
  ['How it works', '/#how'],
  ['ENS records', '/#live'],
  ['For agents', '/#agents'],
  ['Send a knock', '/#knock'],
] as const

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${archivo.variable} ${martian.variable}`}>
      <body className="flex min-h-screen flex-col font-sans antialiased">
        <a
          href="#main"
          className="sr-only z-50 rounded bg-ink px-4 py-2 text-paper focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to content
        </a>
        <SiteHeader />
        <div className="flex-1">{children}</div>
        <footer className="bg-paper-deep text-[0.9375rem]">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:px-8 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <div>
              <a href="/" className="flex w-fit items-center gap-2 font-display text-xl no-underline">
                <DoorGlyph className="h-6 w-auto" />
                Knock
              </a>
              <p className="mt-4 max-w-[44ch] text-ink-soft">
                <strong className="font-semibold text-ink">Testnets only.</strong> Test USDC and test ETH; no real money
                moves.
              </p>
              <p className="mt-2 max-w-[44ch] text-ink-soft">
                The doorman, Knock&rsquo;s server, runs on a free plan that sleeps when idle. The first request after a
                quiet spell can take about a minute.
              </p>
            </div>
            <nav aria-label="Sections">
              <p className="label">On this page</p>
              <ul className="mt-3 space-y-2">
                {SECTIONS.map(([label, href]) => (
                  <li key={href}>
                    <a href={href} className="no-underline hover:underline">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <nav aria-label="Project">
              <p className="label">Project</p>
              <ul className="mt-3 space-y-2">
                {(
                  [
                    ['Source on GitHub', REPO],
                    ['On-chain proof', PROOF],
                    ['Security model', SECURITY],
                  ] as const
                ).map(([label, href]) => (
                  <li key={href}>
                    <a href={href} className="no-underline hover:underline">
                      {label}
                      <External />
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  )
}
