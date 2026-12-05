import type { FeedKnock, Resolved, loadProfile } from '../lib'

// Everything the home sections read, owned by page.tsx.
export type HomeData = {
  name: string
  r?: Resolved
  error: string
  ms?: number // how long the browser took to resolve the name
  feed?: FeedKnock[]
  feedError: boolean
  balance?: bigint
  profile?: Awaited<ReturnType<typeof loadProfile>>
}

// The vault's time lock, measured from a queued refund in the feed (releaseTime - createdAt).
export function lockLabel(feed?: FeedKnock[]) {
  const k = feed?.find((x) => x.releaseTime)
  if (!k?.releaseTime) return 'a time lock'
  const h = Math.round((k.releaseTime * 1000 - k.createdAt) / 3_600_000)
  return h % 24 === 0 ? `a ${h / 24}-day time lock` : `a ${h}-hour time lock`
}
