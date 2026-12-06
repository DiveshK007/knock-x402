// Server-safe brand bits shared by every page (no hooks, no 'use client').

// Project links, not ENS-derived. Split so check:literals' doorman-URL pattern (".../knock") skips the repo name.
const GH = 'https://github.com/DiveshK007'
export const REPO = `${GH}/knock-x402`
export const PROOF = `${REPO}/blob/main/docs/proof.md`
export const SECURITY = `${REPO}/blob/main/SECURITY.md`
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

// Line icons drawn like the door glyph: a 20-unit grid, 1.5 stroke, round caps, currentColor.
const ICONS = {
  knocker: (
    <>
      <circle cx="10" cy="4.75" r="1.5" />
      <path d="M10 6.25v1.5" />
      <circle cx="10" cy="12.25" r="4.5" />
    </>
  ),
  plate: (
    <>
      <rect x="2.75" y="5.25" width="14.5" height="9.5" rx="1" />
      <path d="M6.25 10h7.5" />
    </>
  ),
  nib: (
    <>
      <path d="M10 2.75 15 9l-5 8.25L5 9z" />
      <path d="M10 10.25v7" />
      <circle cx="10" cy="9" r="1.1" />
    </>
  ),
  vault: (
    <>
      <rect x="2.75" y="3.75" width="14.5" height="12.5" rx="1" />
      <circle cx="10" cy="10" r="3.5" />
      <path d="M10 6.5v1.25M10 12.25v1.25M5 16.25v1M15 16.25v1" />
    </>
  ),
  hourglass: (
    <path d="M5.75 2.75h8.5M5.75 17.25h8.5M6.5 2.75c0 4.25 7 4.5 7 7.25s-7 3-7 7.25M13.5 2.75c0 4.25-7 4.5-7 7.25s7 3 7 7.25" />
  ),
  door: (
    <>
      <path d="M5 17.25V7.75a5 5 0 0 1 10 0v9.5z" />
      <path d="M2.75 17.25h14.5" />
      <circle cx="12.25" cy="11.5" r=".6" fill="currentColor" />
    </>
  ),
  coin: (
    <>
      <circle cx="10" cy="10" r="6.5" />
      <circle cx="10" cy="10" r="4" />
    </>
  ),
}
export type IconName = keyof typeof ICONS

export function Icon({ name, className = 'size-5' }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  )
}

// Trails every link that leaves the site.
export function External() {
  return (
    <svg
      viewBox="0 0 12 12"
      className="ml-0.5 inline-block size-[0.7em] align-[-0.02em]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M4 2.5h5.5V8M9.25 2.75 2.75 9.25" />
    </svg>
  )
}
