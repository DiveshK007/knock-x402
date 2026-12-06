'use client'
// Home-page motion. The only scroll smoothing on the page is Lenis (created in page.tsx, lazily, never with
// prefers-reduced-motion); the story reads its scroll position from here so nothing is damped twice.
import type Lenis from 'lenis'

export const lenisRef: { current?: Lenis } = {}

// Live numbers show their real value at once: nothing counts up from zero (that would be motion that is not data).
export function CountUp({
  value,
  format,
  fallback,
}: {
  value?: number
  format: (n: number) => string
  fallback: React.ReactNode
}) {
  return value === undefined ? <>{fallback}</> : <span>{format(value)}</span>
}
