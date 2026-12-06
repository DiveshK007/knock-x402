import type { Metadata, Viewport } from 'next'
import { Archivo } from 'next/font/google'
import { DoorGlyph, PROOF, REPO } from './brand'
import './globals.css'

const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--font-archivo' })

// Absolute URLs for the Open Graph image: Vercel's production domain at build time, Next's default elsewhere.
const site = process.env.VERCEL_PROJECT_PRODUCTION_URL

export const metadata: Metadata = {
  metadataBase: site ? new URL(`https://${site}`) : undefined,
  title: { default: 'Knock: agents pay to message you', template: '%s · Knock' },
  description:
    'Knock on an ENS name: the sender pays a small fee over x402, held in a governed vault with a refund already queued. Reply and keep it, or ignore and they are refunded.',
  openGraph: { title: 'Knock: agents pay to message you', type: 'website' },
  twitter: { card: 'summary_large_image' },
}
export const viewport: Viewport = { themeColor: '#f5f0e6' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body className="flex min-h-screen flex-col font-sans antialiased">
        <a
          href="#main"
          className="sr-only z-50 rounded bg-ink px-4 py-2 text-paper focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to content
        </a>
        <header className="absolute inset-x-0 top-0 z-30">
          <nav
            aria-label="Site"
            className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 text-[0.9375rem] sm:px-8"
          >
            <a href="/" className="flex items-center gap-2 font-display text-xl no-underline">
              <DoorGlyph className="h-6 w-auto" />
              Knock
            </a>
            <div className="flex items-center gap-5">
              <a href="/#how" className="hidden underline-offset-4 hover:underline md:inline">
                How it works
              </a>
              <a href="/#live" className="hidden underline-offset-4 hover:underline md:inline">
                Live records
              </a>
              <a href="/#agents" className="hidden underline-offset-4 hover:underline md:inline">
                For agents
              </a>
              <a href={REPO} className="underline-offset-4 hover:underline">
                GitHub
              </a>
              <a href="/#knock" className="btn btn-door px-4 py-2">
                Knock
              </a>
            </div>
          </nav>
        </header>
        <div className="flex-1">{children}</div>
        <footer className="border-t border-ink/15">
          <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <p>
              <strong className="font-semibold text-ink">Testnets only.</strong> Test USDC, test ETH, no real money.
            </p>
            <ul className="flex gap-5">
              <li>
                <a className="underline" href={REPO}>
                  GitHub
                </a>
              </li>
              <li>
                <a className="underline" href={PROOF}>
                  On-chain proof
                </a>
              </li>
              <li>
                <a className="underline" href={`${REPO}/blob/main/SECURITY.md`}>
                  Security model
                </a>
              </li>
            </ul>
          </div>
        </footer>
      </body>
    </html>
  )
}
