'use client'
// (h) The doorman's public feed: every paid knock with its transactions. Message and reply only when the owner
// replied and the sender opted in. No knock ids here: an id is the owner's approve link.
import { useState } from 'react'
import { explorerAddress, explorerTx, fmt, short, type FeedKnock } from '../lib'
import { Countdown, StatusBadge, Tx, ago, useNow } from '../ui'
import type { HomeData } from './data'

const FIRST = 6 // the rest behind a button: the feed returns up to 100 knocks

export function Feed({ name, r, feed, feedError, error }: HomeData) {
  const now = useNow(30_000)
  const [all, setAll] = useState(false)
  return (
    <section aria-labelledby="feed-title">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="feed-title" className="font-display text-[clamp(1.6rem,3vw,2.25rem)]">
          At the door
        </h2>
        {feed && <p className="text-[0.9375rem] text-muted">Refreshes every 10 s</p>}
      </div>
      <p className="mt-2 text-[0.9375rem] text-muted">
        Every paid knock, straight from the doorman. Messages stay private unless the sender opted in and got a reply.
      </p>

      {error && !feed && (
        <p role="status" className="mt-6 rounded-lg border border-dashed border-ink/25 p-6">
          No feed to show: {name || 'this name'} does not point to a doorman this page can reach.
        </p>
      )}
      {feedError && !feed && !error && (
        <p role="status" className="mt-6 rounded-lg border border-ink/15 p-4 text-[0.9375rem]">
          The doorman is not answering right now, so the feed is empty. The ENS records and the vault balance above are
          read without it.
        </p>
      )}
      {!feed && !feedError && !error && (
        <ul className="mt-6 space-y-3" aria-busy="true" aria-label="Loading knocks">
          {[0, 1, 2].map((i) => (
            <li key={i} className="h-24 animate-pulse rounded-lg bg-ink/6" />
          ))}
        </ul>
      )}
      {feed && feed.length === 0 && (
        <p className="mt-6 rounded-lg border border-dashed border-ink/25 p-6 text-center">
          No knocks yet. The form is right here: be the first.
        </p>
      )}
      {r && feed && feed.length > 0 && (
        <ol className="mt-6 space-y-3">
          {(all ? feed : feed.slice(0, FIRST)).map((k) => (
            <Item key={k.paymentTx ?? k.createdAt} k={k} r={r} now={now} />
          ))}
        </ol>
      )}
      {feed && feed.length > FIRST && (
        <button type="button" className="btn btn-ghost mt-4 w-full" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? 'Show fewer' : `Show all ${feed.length} knocks`}
        </button>
      )}
    </section>
  )
}

function Item({ k, r, now }: { k: FeedKnock; r: NonNullable<HomeData['r']>; now: number }) {
  return (
    <li className="rounded-lg border border-ink/12 bg-white/45 p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <StatusBadge status={k.status} />
        <span className="font-semibold tabular-nums">{fmt(r, k.amount)}</span>
        <span className="text-[0.9375rem] text-muted">
          from{' '}
          <a
            href={explorerAddress(r, k.sender)}
            target="_blank"
            rel="noreferrer"
            className="text-ink underline decoration-ink/30"
            title={k.sender}
          >
            {k.senderEns ?? short(k.sender)}
          </a>
          {k.senderEns && (
            <span className="ml-1.5 text-[0.8125rem] text-moss" title="This ENS name resolves to the wallet that paid">
              verified
            </span>
          )}
        </span>
        <span className="ml-auto text-[0.875rem] text-muted">
          <time dateTime={new Date(k.createdAt).toISOString()}>{ago(k.createdAt, now)}</time>
        </span>
      </div>
      {k.status === 'DELIVERED' && k.releaseTime && (
        <p className="mt-2 text-[0.9375rem] text-brass-ink">
          Refund to the sender queued: <Countdown until={k.releaseTime} />, or sooner if ignored.
        </p>
      )}
      {k.message && (
        <blockquote className="mt-3 border-l-2 border-ink/20 pl-3 text-[0.9375rem]">
          <p>&ldquo;{k.message}&rdquo;</p>
          {k.reply && (
            <p className="mt-1.5 text-door-deep">
              <span className="font-semibold">Reply:</span> {k.reply}
            </p>
          )}
        </blockquote>
      )}
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[0.875rem]">
        {k.paymentTx && <Tx href={explorerTx(r, k.paymentTx)}>Payment</Tx>}
        {k.refundRequestTx && <Tx href={explorerTx(r, k.refundRequestTx)}>Refund request #{k.refundTxId ?? '?'}</Tx>}
        {k.actionTxs.map((h, i) => (
          <Tx key={h} href={explorerTx(r, h)}>
            Owner signature tx {i + 1}
          </Tx>
        ))}
      </p>
    </li>
  )
}
