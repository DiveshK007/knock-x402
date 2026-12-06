'use client'
// The doorman's public feed as a ledger: every paid knock with its transactions. Message and reply only when the
// owner replied and the sender opted in. No knock ids here: an id is the owner's approve link.
import { useEffect, useRef, useState } from 'react'
import { explorerAddress, explorerTx, fmt, short, type FeedKnock, type Status } from '../lib'
import { Countdown, STATUS, StatusBadge, Tx, ago, useNow } from '../ui'
import type { HomeData } from './data'

const FIRST = 6 // the rest behind a button: the feed returns up to 100 knocks
const FILTERS: (Status | 'ALL')[] = ['ALL', 'DELIVERED', 'REPLIED', 'REFUNDED']
const keyOf = (k: FeedKnock) => k.paymentTx ?? String(k.createdAt)

// Owner transactions in the order the approve page signs them (cancel, then release; or approve the refund).
const OWNER_TX: Partial<Record<Status, string[]>> = {
  REPLIED: ['Refund cancelled', 'Fee released'],
  REFUNDED: ['Refund sent'],
}

export function Feed({ name, r, feed, feedError, error }: HomeData) {
  const now = useNow(1000)
  const [all, setAll] = useState(false)
  const [only, setOnly] = useState<Status | 'ALL'>('ALL')
  const [at, setAt] = useState<number>()
  const [news, setNews] = useState('')
  const seen = useRef<Set<string>>(null)
  const fresh = useRef(new Set<string>())

  // Each successful poll hands over a new array: note when, and which knocks arrived during this visit.
  useEffect(() => {
    if (!feed) return
    setAt(Date.now())
    if (!seen.current) {
      seen.current = new Set(feed.map(keyOf))
      return
    }
    const arrived = feed.filter((k) => !seen.current!.has(keyOf(k)))
    for (const k of arrived) {
      seen.current.add(keyOf(k))
      fresh.current.add(keyOf(k))
    }
    if (arrived[0]) setNews(`New knock from ${arrived[0].senderEns ?? short(arrived[0].sender)}`)
  }, [feed])

  const count = (s: Status | 'ALL') => (s === 'ALL' ? feed?.length : feed?.filter((k) => k.status === s).length)
  const shown = feed?.filter((k) => only === 'ALL' || k.status === only) ?? []
  const secs = at ? Math.max(0, Math.round((now - at) / 1000)) : undefined

  return (
    <section aria-labelledby="feed-title">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="feed-title" className="font-title text-[clamp(1.5rem,1.6vw+1rem,2rem)]">
          Recent knocks{name ? ` on ${name}` : ''}
        </h2>
        {feed && secs !== undefined && (
          <p className="label flex items-center gap-2">
            <span key={at} className="tick inline-block size-2 rounded-full bg-brass" aria-hidden="true" />
            Updated {secs < 2 ? 'just now' : `${secs} s ago`}
          </p>
        )}
      </div>
      <p className="mt-2 max-w-[60ch] text-[0.9375rem] text-ink-soft">
        Every paid knock from the doorman&rsquo;s public feed, newest first. A message shows only if the sender chose
        to share it and the owner replied.
      </p>
      <p className="sr-only" aria-live="polite">
        {news}
      </p>

      {feed && feed.length > 0 && (
        <div role="group" aria-label="Show knocks by status" className="mt-6 flex flex-wrap gap-2">
          {FILTERS.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={only === s}
              onClick={() => setOnly(s)}
              className={`rounded-[2px] px-2.5 py-1 text-[0.875rem] font-semibold transition-colors ${
                only === s ? 'bg-ink text-paper' : 'shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-ink/5'
              }`}
            >
              {s === 'ALL' ? 'All' : STATUS[s].label} <span className="font-data opacity-70">{count(s)}</span>
            </button>
          ))}
        </div>
      )}

      {error && !feed && (
        <p role="status" className="sheet mt-6 py-5 text-ink-soft">
          No knocks to show. The doorman&rsquo;s address comes from {name || 'the name'}&rsquo;s ENS records, and that
          lookup failed.
        </p>
      )}
      {feedError && !feed && !error && (
        <p role="status" className="sheet mt-6 py-5 text-[0.9375rem] text-ink-soft">
          The doorman didn&rsquo;t answer. It runs on a free server that sleeps when idle and can take up to a minute
          to wake. This list tries again every 10 s.
        </p>
      )}
      {!feed && !feedError && !error && (
        <ul className="sheet mt-6" aria-busy="true" aria-label="Loading knocks">
          {[0, 1, 2].map((i) => (
            <li key={i} className="space-y-2.5 py-4">
              <span className="block h-4 w-3/5 animate-pulse rounded-[2px] bg-ink/8" />
              <span className="block h-3 w-2/5 animate-pulse rounded-[2px] bg-ink/6" />
            </li>
          ))}
        </ul>
      )}
      {feed && feed.length === 0 && <p className="sheet mt-6 py-5">No knocks yet. Yours would be the first.</p>}
      {r && feed && feed.length > 0 && (
        <ol className="sheet mt-4">
          {(all ? shown : shown.slice(0, FIRST)).map((k) => (
            <Row key={keyOf(k)} k={k} r={r} now={now} fresh={fresh.current.has(keyOf(k))} />
          ))}
          {shown.length === 0 && <li className="py-5 text-ink-soft">None with this status right now.</li>}
        </ol>
      )}
      {shown.length > FIRST && (
        <button type="button" className="btn btn-ghost mt-4 w-full" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? 'Show fewer' : `Show all ${shown.length}`}
        </button>
      )}
    </section>
  )
}

function Row({ k, r, now, fresh }: { k: FeedKnock; r: NonNullable<HomeData['r']>; now: number; fresh: boolean }) {
  const owner = OWNER_TX[k.status]
  return (
    <li className={`py-4 ${fresh ? 'row-new' : ''}`}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1">
        <p className="min-w-0 truncate">
          <a href={explorerAddress(r, k.sender)} target="_blank" rel="noreferrer" title={k.sender} className="no-underline hover:underline">
            {k.senderEns ?? <span className="font-mono text-[0.875rem]">{short(k.sender)}</span>}
          </a>
          {k.senderEns && (
            <span className="mark mark-refunded ml-2 align-[0.05em] text-moss" title="This ENS name resolves to the wallet that paid">
              verified
            </span>
          )}
        </p>
        <p className="font-data text-brass-ink">{fmt(r, k.amount)}</p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <StatusBadge status={k.status} />
          <time className="label" dateTime={new Date(k.createdAt).toISOString()} title={new Date(k.createdAt).toLocaleString()}>
            {ago(k.createdAt, now)}
          </time>
        </p>
      </div>
      {k.status === 'DELIVERED' && k.releaseTime && (
        <p className="mt-1.5 text-[0.875rem] text-ink-soft">
          Refund filed. The owner sends it with Ignore; <Countdown until={k.releaseTime} />.
        </p>
      )}
      {k.message && (
        <blockquote className="mt-3 border-l border-stone pl-3 text-[0.9375rem]">
          <p>&ldquo;{k.message}&rdquo;</p>
          {k.reply && (
            <p className="mt-1.5 text-ink-soft">
              <span className="font-semibold text-ink">Reply:</span> {k.reply}
            </p>
          )}
        </blockquote>
      )}
      <p className="label mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {k.paymentTx && <Tx href={explorerTx(r, k.paymentTx)}>Payment</Tx>}
        {k.refundRequestTx && <Tx href={explorerTx(r, k.refundRequestTx)}>Refund #{k.refundTxId ?? '?'} filed</Tx>}
        {k.actionTxs.map((h, i) => (
          <Tx key={h} href={explorerTx(r, h)}>
            {owner?.[i] ?? `Owner tx ${i + 1}`}
          </Tx>
        ))}
      </p>
    </li>
  )
}
