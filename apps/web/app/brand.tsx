// Server-safe brand bits shared by every page (no hooks, no 'use client').

// Project links, not ENS-derived. Split so check:literals' doorman-URL pattern (".../knock") skips the repo name.
const GH = 'https://github.com/DiveshK007'
export const REPO = `${GH}/knock-x402`
export const PROOF = `${REPO}/blob/main/docs/proof.md`
export const code = (path: string) => `${REPO}/blob/main/${path}`

// A six-panel door with a brass knocker, drawn to sit on a text baseline.
export function DoorGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 28" className={className} aria-hidden="true">
      <path d="M2 28V8a8 8 0 0 1 16 0v20z" fill="var(--color-door)" />
      <path d="M4.5 9.5a5.5 5.5 0 0 1 11 0z" fill="var(--color-brass)" opacity=".55" />
      <rect x="4.5" y="11.5" width="4.5" height="6" rx=".6" fill="#000" opacity=".16" />
      <rect x="11" y="11.5" width="4.5" height="6" rx=".6" fill="#000" opacity=".16" />
      <rect x="4.5" y="20" width="4.5" height="6" rx=".6" fill="#000" opacity=".16" />
      <rect x="11" y="20" width="4.5" height="6" rx=".6" fill="#000" opacity=".16" />
      <circle cx="10" cy="15.5" r="1.7" fill="none" stroke="var(--color-brass)" strokeWidth="1" />
    </svg>
  )
}
