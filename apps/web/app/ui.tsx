'use client'
// Small shared pieces for every page. Nothing here may import three.js or Lenis (the approve page stays lean).
import { useEffect, useRef, useState } from 'react'
import { DoorGlyph, External, REPO } from './brand'
import type { Status } from './lib'

export function useNow(everyMs = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(t)
  }, [everyMs])
  return now
}

// 86399 -> "23h 59m 59s"; under an hour drops the hours.
export function left(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const pad = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}h ${pad(m)}m ${pad(s % 60)}s` : `${m}m ${pad(s % 60)}s`
}

export function ago(ms: number, now: number) {
  const s = Math.max(0, Math.round((now - ms) / 1000))
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

// One vocabulary everywhere. Marks are a small glyph plus the label (globals.css .mark-*), not pills.
export const STATUS: Record<Status, { label: string; className: string }> = {
  PAID: { label: 'Paid', className: 'mark' },
  DELIVERED: { label: 'Awaiting reply', className: 'mark mark-pending' },
  REPLYING: { label: 'Reply in progress', className: 'mark mark-replying' },
  REFUNDED: { label: 'Refunded', className: 'mark mark-refunded' },
  REPLIED: { label: 'Replied', className: 'mark mark-replied' },
}

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status as Status] ?? { label: status, className: 'mark' }
  return <span className={s.className}>{s.label}</span>
}

// The queued refund's time lock, ticking. It ends the wait; it does not pay anything out by itself.
export function Countdown({ until }: { until: number }) {
  const now = useNow()
  const s = until - now / 1000
  return s > 0 ? <span className="tabular-nums">time lock: {left(s)} left</span> : <span>time lock over</span>
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [state, setState] = useState<'Copied' | 'Copy failed, select the text'>()
  // The clipboard API is missing on insecure origins and can be refused by the browser: say so instead of nothing.
  const copy = () =>
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(text))
      .then(
        () => 'Copied' as const,
        () => 'Copy failed, select the text' as const,
      )
      .then((s) => {
        setState(s)
        setTimeout(() => setState(undefined), s === 'Copied' ? 1500 : 4000)
      })
  return (
    <button
      type="button"
      onClick={copy}
      className="min-w-[5.5rem] rounded-[2px] border border-paper/30 bg-ink px-2 py-1 text-xs font-semibold text-paper transition-colors hover:bg-paper hover:text-ink"
    >
      <span aria-live="polite">{state ?? label}</span>
    </button>
  )
}

// Narrow pages (/k, /approve): room for the absolute site header, mobile-first width.
export function Narrow({ children }: { children: React.ReactNode }) {
  return (
    <main id="main" className="mx-auto max-w-xl px-5 pt-24 pb-16 sm:pt-28">
      {children}
    </main>
  )
}

export function Tx({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="tx whitespace-nowrap underline"
    >
      {children}
      <External />
    </a>
  )
}

const NAV = [
  ['How it works', '/#how'],
  ['ENS records', '/#live'],
  ['For agents', '/#agents'],
] as const

// The site header. At the top it sits on the hero; while the hero scrolls away it steps aside; after the hero it
// comes back as a compact bar, so the sections and the knock button stay one tap away on a long page.
export function SiteHeader() {
  const [mode, setMode] = useState<'top' | 'hidden' | 'bar'>('top')
  const [name, setName] = useState('')
  const menu = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    // Whose door this is, as the home page reads it (?name= overrides the configured name).
    setName(new URLSearchParams(location.search).get('name') || process.env.NEXT_PUBLIC_KNOCK_NAME || '')
    const on = () => {
      const y = window.scrollY
      setMode(y < 24 ? 'top' : y < window.innerHeight * 0.9 ? 'hidden' : 'bar')
    }
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  const bar = mode !== 'top'
  return (
    <header data-mode={mode} className="site-header fixed inset-x-0 top-0 z-40">
      <nav
        aria-label="Site"
        className={`mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 text-[0.9375rem] sm:px-8 ${bar ? 'py-2' : 'py-4'}`}
      >
        <a href="/" className="flex items-center gap-2 font-display text-xl no-underline">
          <DoorGlyph className={bar ? 'h-5 w-auto' : 'h-6 w-auto'} />
          Knock
        </a>
        {bar && name && <span className="plate mr-auto hidden lg:inline-block">{name}</span>}
        <div className="flex items-center gap-5">
          {NAV.map(([label, href]) => (
            <a key={href} href={href} className="hidden no-underline hover:underline md:inline">
              {label}
            </a>
          ))}
          <a href={REPO} className="hidden no-underline hover:underline md:inline">
            GitHub
          </a>
          <a href="/#knock" className={`btn btn-door ${bar ? 'px-3.5 py-1.5' : 'px-4 py-2'}`}>
            Send a knock
          </a>
          {/* Phones: a native disclosure, keyboard reachable without script; closes when a link is followed. */}
          <details
            ref={menu}
            className="relative md:hidden"
            onClick={(e) => (e.target as HTMLElement).closest('a') && menu.current?.removeAttribute('open')}
          >
            <summary className="btn btn-ghost cursor-pointer px-3 py-1.5">Menu</summary>
            <ul className="panel absolute top-full right-0 mt-2 w-56 p-2">
              {[...NAV, ['GitHub', REPO] as const].map(([label, href]) => (
                <li key={href}>
                  <a href={href} className="block rounded-[2px] px-3 py-2.5 no-underline hover:bg-ink/5">
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </details>
        </div>
      </nav>
    </header>
  )
}
