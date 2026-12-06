'use client'
// Pieces shared by the sender's status page (/k), the owner's approve page and the knock form: the knock's on-chain
// timeline, the doorman status line, the door glyph, a copy-link button and small icons.
// Lean: nothing here loads three.js or Lenis.
import { useEffect, useState } from 'react'
import { explorerAddress, explorerTx, fmt, short, type Knock, type Resolved } from '../../lib'
import { Tx, ago, left, useNow } from '../../ui'

export function CheckIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M5 12.5l4.2 4.2L19 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function LockIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="5" y="10.5" width="14" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  )
}

// Skeleton block; the pulse stops under prefers-reduced-motion.
export const Bone = ({ className }: { className: string }) => (
  <div className={`rounded bg-ink/8 motion-safe:animate-pulse ${className}`} />
)

export function CopyLink({ href }: { href?: string }) {
  const [state, setState] = useState<'' | 'done' | 'failed'>('')
  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard.writeText(href ? new URL(href, location.href).href : location.href).then(
          () => setState('done'),
          () => setState('failed'), // insecure context or denied: the address bar still has it
        )
      }
      onBlur={() => setState('')}
      className="btn btn-ghost shrink-0 px-3.5 py-2 text-[0.9375rem]"
    >
      {state === 'done' && <CheckIcon className="size-4" />}
      <span aria-live="polite">
        {state === 'done' ? 'Link copied' : state === 'failed' ? 'Copy the address bar' : 'Copy link'}
      </span>
    </button>
  )
}

// The doorman runs on free hosting that sleeps when idle: ping /health so a slow wake-up is explained, not silent.
export function useDoorman(api?: string) {
  const [s, setS] = useState<{ up?: boolean; ms?: number; since?: number }>({})
  useEffect(() => {
    if (!api) return
    let gone = false
    const check = () => {
      const t0 = performance.now()
      setS((x) => (x.up ? x : { since: Date.now() }))
      fetch(`${api}/health`, { cache: 'no-store', signal: AbortSignal.timeout(90_000) })
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
        })
        .then(
          () => gone || setS({ up: true, ms: Math.round(performance.now() - t0) }),
          () => gone || setS({ up: false }),
        )
    }
    check()
    const t = setInterval(() => document.hidden || check(), 60_000)
    return () => {
      gone = true
      clearInterval(t)
    }
  }, [api])
  return s
}

export function DoormanStatus({ api, className = '' }: { api?: string; className?: string }) {
  const s = useDoorman(api)
  const now = useNow(1000)
  if (!api) return null
  const waited = s.since ? Math.round((now - s.since) / 1000) : 0
  const [state, dot, text] =
    s.up === true
      ? ['Doorman online', 'bg-moss', `Doorman (Knock's server) online · ${s.ms} ms`]
      : s.up === false
        ? [
            'Doorman not answering',
            'bg-door',
            "The doorman (Knock's server) is not answering. Knocks already paid stay in the vault. Try again in a minute.",
          ]
        : waited >= 2
          ? [
              'Waking the doorman',
              'bg-brass motion-safe:animate-pulse',
              `Waking the doorman (Knock's server) · ${waited} s. It runs on free hosting that sleeps when idle; waking takes up to a minute.`,
            ]
          : ['Checking the doorman', 'bg-ink/30', "Checking the doorman (Knock's server)…"]
  return (
    <p className={`flex items-start gap-2 text-[0.875rem] text-muted ${className}`}>
      <span aria-hidden="true" className={`mt-[0.45em] size-2 shrink-0 rounded-full ${dot}`} />
      <span role="status" className="sr-only">
        {state}
      </span>
      <span aria-hidden="true" className="tabular-nums">
        {text}
      </span>
    </p>
  )
}

// The door, in the knock's state: closed (awaiting reply), ajar (reply in progress), open with lamplight (replied),
// closed with a coin on the step (refunded). Decorative: the status label beside it carries the meaning.
export function KnockDoor({ status, className }: { status: string; className?: string }) {
  const arch = 'M7 34V13a9 9 0 0 1 18 0v21z'
  const lit = status === 'REPLIED' || status === 'REPLYING'
  return (
    <svg viewBox="0 0 32 36" className={className} aria-hidden="true">
      <path d={arch} fill={lit ? '#f6c983' : '#2a1d14'} />
      {status === 'REPLIED' ? (
        <path d="M7 34V13l5-3.2V36z" fill="var(--color-door-deep)" />
      ) : (
        <g transform={status === 'REPLYING' ? 'translate(7 0) scale(.78 1) translate(-7 0)' : undefined}>
          <path d={arch} fill="var(--color-door)" />
          <rect x="9.5" y="15" width="5" height="7" rx=".6" fill="#000" opacity=".16" />
          <rect x="17.5" y="15" width="5" height="7" rx=".6" fill="#000" opacity=".16" />
          <rect x="9.5" y="25" width="5" height="7" rx=".6" fill="#000" opacity=".16" />
          <rect x="17.5" y="25" width="5" height="7" rx=".6" fill="#000" opacity=".16" />
          <circle cx="16" cy="19.5" r="1.8" fill="none" stroke="var(--color-brass)" strokeWidth="1.1" />
        </g>
      )}
      <path d="M4.5 34.2V13a11.5 11.5 0 0 1 23 0v21.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M1.5 34.8h29" stroke="currentColor" strokeWidth="1.4" />
      {status === 'REFUNDED' && <circle cx="28" cy="31.6" r="2.4" fill="var(--color-brass)" />}
    </svg>
  )
}

// The queued refund's time lock, worded so nobody reads it as an automatic payout.
export function LockLeft({ until }: { until: number }) {
  const now = useNow()
  const s = until - now / 1000
  return <span className="tabular-nums">{s > 0 ? `time lock: ${left(s)} left` : 'time lock over'}</span>
}

// Owner transactions in the order the doorman sends them (Reply: cancel, release; Ignore: approve).
export function ownerTxLabel(k: Knock, i: number) {
  const names =
    k.status === 'REFUNDED' ? ['Refund sent'] : k.status === 'REPLIED' || k.status === 'REPLYING' ? ['Refund cancelled', 'Fee released'] : []
  return names[i] ?? `Owner tx ${i + 1}`
}

type Step = { title: string; state: 'done' | 'now' | 'todo'; body: React.ReactNode; txs: [string, string][] }

// Paid -> Refund filed (time lock) -> Replied / Refunded, worded for the sender ("you") or the owner.
function knockSteps(r: Resolved, k: Knock, view: 'owner' | 'sender'): Step[] {
  const amount = fmt(r, k.amount)
  const sender = view === 'sender'
  const owner = r.name
  const payer = (
    <>
      {sender ? 'you' : 'the payer'} (<Tx href={explorerAddress(r, k.sender)}>{short(k.sender)}</Tx>)
    </>
  )
  const ownerTxs = k.actionTxs.map((h, i): [string, string] => [ownerTxLabel(k, i), h])
  const final: Step =
    k.status === 'REFUNDED'
      ? {
          title: 'Refunded',
          state: 'done',
          body: (
            <>
              {sender ? `${owner} tapped Ignore: your` : 'The refund was approved: the'} {amount} went back to {payer}.
            </>
          ),
          txs: ownerTxs,
        }
      : k.status === 'REPLIED'
        ? {
            title: sender ? `${owner} replied` : 'Replied',
            state: 'done',
            body: (
              <>
                The refund was cancelled and the {amount} fee released to {sender ? owner : 'you'}.
              </>
            ),
            txs: ownerTxs,
          }
        : k.status === 'REPLYING'
          ? {
              title: 'Reply in progress',
              state: 'now',
              body: <>The refund is cancelled on chain; the fee&rsquo;s release is still to go through.</>,
              txs: ownerTxs,
            }
          : {
              title: sender ? `Waiting for ${owner}` : 'Your decision',
              state: k.status === 'DELIVERED' ? 'now' : 'todo',
              body: sender ? (
                <>They reply and keep the fee, or tap Ignore and your {amount} comes back at once.</>
              ) : (
                <>Reply and keep the fee, or tap Ignore to refund the sender now.</>
              ),
              txs: [],
            }
  const notified =
    k.notifiedAt && k.notifiedAt >= k.createdAt
      ? ` ${owner} was notified on Telegram ${((k.notifiedAt - k.createdAt) / 1000).toFixed(1)} s after the payment.`
      : ''
  return [
    {
      title: `Paid ${amount}`,
      state: 'done',
      body: (
        <>
          One signature in {sender ? 'your' : 'the sender’s'} wallet, no gas (EIP-3009 over x402). Settled into vault{' '}
          <Tx href={explorerAddress(r, r.vault)}>{short(r.vault)}</Tx> {ago(k.createdAt, Date.now())}.
        </>
      ),
      txs: k.paymentTx ? [['Payment', k.paymentTx]] : [],
    },
    {
      title: 'Refund filed',
      state: k.refundRequestTx ? 'done' : 'now',
      body: k.refundRequestTx ? (
        <>
          Refund #{k.refundTxId} of {amount} to {payer} {k.status === 'DELIVERED' ? 'is filed' : 'was filed'} in the
          vault behind a time lock. Only the owner&rsquo;s signature sends it.{notified}
          {k.status === 'DELIVERED' && k.releaseTime ? (
            <span className="mt-1.5 flex flex-wrap items-center gap-x-2 font-semibold text-brass-ink">
              <LockLeft until={k.releaseTime} />
              <span className="font-normal text-muted">
                (until{' '}
                {new Date(k.releaseTime * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })})
              </span>
            </span>
          ) : null}
          {k.status === 'DELIVERED' && !sender && (
            <span className="mt-1 block">Your signed decision is not time-locked.</span>
          )}
        </>
      ) : (
        <>The doorman is filing the refund in the vault and notifying {owner}.</>
      ),
      txs: k.refundRequestTx ? [[`Refund filed #${k.refundTxId}`, k.refundRequestTx]] : [],
    },
    final,
  ]
}

export function Timeline({ r, k, view }: { r: Resolved; k: Knock; view: 'owner' | 'sender' }) {
  const steps = knockSteps(r, k, view)
  return (
    <ol className="mt-5">
      {steps.map((s, i) => (
        <li
          key={i}
          className="relative flex gap-4 pb-8 last:pb-0"
          aria-current={s.state === 'now' ? 'step' : undefined}
        >
          {i < steps.length - 1 && (
            <span
              aria-hidden="true"
              className={`absolute top-8 bottom-0 left-[0.9375rem] w-0.5 ${s.state === 'done' ? 'bg-moss' : 'bg-ink/15'}`}
            />
          )}
          <span
            className={`relative z-10 grid size-8 shrink-0 place-items-center rounded-full border-2 text-sm font-bold ${
              s.state === 'done'
                ? 'border-moss bg-moss text-paper'
                : s.state === 'now'
                  ? 'border-door bg-paper text-door'
                  : 'border-ink/20 bg-paper text-muted'
            }`}
          >
            {s.state === 'done' ? (
              <CheckIcon className="size-4" />
            ) : s.state === 'now' ? (
              <span className="size-2.5 rounded-full bg-door motion-safe:animate-pulse" aria-hidden="true" />
            ) : (
              i + 1
            )}
            <span className="sr-only">
              {s.state === 'now' ? 'In progress: ' : s.state === 'todo' ? 'To come: ' : 'Done: '}
            </span>
          </span>
          <div className="min-w-0 pt-0.5">
            <h3 className={`text-lg leading-snug font-semibold ${s.state === 'todo' ? 'text-muted' : ''}`}>
              {s.title}
            </h3>
            <p className="mt-1 text-[0.9375rem] break-words text-ink/80">{s.body}</p>
            {s.txs.length > 0 && (
              <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[0.9375rem]">
                {s.txs.map(([label, h]) => (
                  <Tx key={h} href={explorerTx(r, h)}>
                    {label}
                    <span aria-hidden="true"> ↗</span>
                  </Tx>
                ))}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}
