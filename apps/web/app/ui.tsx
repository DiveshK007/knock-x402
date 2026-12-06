'use client'
// Small shared pieces for every page. Nothing here may import three.js or Lenis (the approve page stays lean).
import { useEffect, useState } from 'react'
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

export const STATUS: Record<Status, { label: string; className: string }> = {
  PAID: { label: 'Paid', className: 'border-ink/40 text-ink' },
  DELIVERED: { label: 'Refund queued', className: 'border-brass/70 bg-brass/15 text-brass-ink' },
  REPLYING: { label: 'Reply in progress', className: 'border-door/50 text-door' },
  REFUNDED: { label: 'Refunded', className: 'border-moss/40 bg-moss/10 text-moss' },
  REPLIED: { label: 'Replied', className: 'border-door bg-door text-paper' },
}

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status as Status] ?? { label: status, className: 'border-ink/30' }
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[0.8125rem] font-semibold whitespace-nowrap ${s.className}`}
    >
      {s.label}
    </span>
  )
}

// The queued refund's time lock, ticking.
export function Countdown({ until }: { until: number }) {
  const now = useNow()
  const s = until - now / 1000
  return s > 0 ? <span className="tabular-nums">unlocks in {left(s)}</span> : <span>time lock passed</span>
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
      className="rounded border border-paper/30 bg-ink px-2 py-1 text-xs font-semibold text-paper hover:bg-paper hover:text-ink"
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
      className="underline decoration-ink/30 whitespace-nowrap hover:decoration-ink"
    >
      {children}
    </a>
  )
}
