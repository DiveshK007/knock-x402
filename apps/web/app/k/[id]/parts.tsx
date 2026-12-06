'use client'
// Pieces shared by the sender's status page (/k) and the owner's approve page: the knock's on-chain timeline,
// a copy-link button for paper backgrounds, and small icons. Lean: nothing here loads three.js or Lenis.
import { useState } from 'react'
import { explorerAddress, explorerTx, fmt, short, type Knock, type Resolved } from '../../lib'
import { Countdown, Tx, ago } from '../../ui'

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

export function CopyLink() {
  const [state, setState] = useState<'' | 'done' | 'failed'>('')
  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard.writeText(location.href).then(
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

type Step = { title: string; state: 'done' | 'now' | 'todo'; body: React.ReactNode; txs: [string, string][] }

// Paid -> Refund queued (time lock) -> Replied / Refunded, worded for the sender ("you") or the owner.
function knockSteps(r: Resolved, k: Knock, view: 'owner' | 'sender'): Step[] {
  const amount = fmt(r, k.amount)
  const sender = view === 'sender'
  const owner = r.name
  const payer = (
    <>
      {sender ? 'you' : 'the payer'} (<Tx href={explorerAddress(r, k.sender)}>{short(k.sender)}</Tx>)
    </>
  )
  const ownerTxs = k.actionTxs.map((h, i): [string, string] => [`Owner tx ${i + 1}`, h])
  const final: Step =
    k.status === 'REFUNDED'
      ? {
          title: 'Refunded',
          state: 'done',
          body: (
            <>
              {sender ? `${owner} passed: your` : 'The refund was approved: the'} {amount} went back to {payer}.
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
                <>They reply and keep the fee, or ignore it and your {amount} comes back at once.</>
              ) : (
                <>Reply and keep the fee, or ignore it and refund the sender now.</>
              ),
              txs: [],
            }
  return [
    {
      title: `Paid ${amount}`,
      state: 'done',
      body: (
        <>
          One x402 signature (EIP-3009, no gas), settled into vault{' '}
          <Tx href={explorerAddress(r, r.vault)}>{short(r.vault)}</Tx> {ago(k.createdAt, Date.now())}.
        </>
      ),
      txs: k.paymentTx ? [['Payment tx', k.paymentTx]] : [],
    },
    {
      title: 'Refund queued',
      state: k.refundRequestTx ? 'done' : 'now',
      body: k.refundRequestTx ? (
        <>
          Refund #{k.refundTxId} of {amount} to {payer} {k.status === 'DELIVERED' ? 'waits' : 'was queued'} in the vault
          behind a time lock.
          {k.status === 'DELIVERED' && k.releaseTime ? (
            <span className="mt-1.5 flex flex-wrap items-center gap-x-2 font-semibold text-brass-ink">
              <Countdown until={k.releaseTime} />
              <span className="font-normal text-muted">
                ({new Date(k.releaseTime * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                )
              </span>
            </span>
          ) : null}
          {k.status === 'DELIVERED' && !sender && (
            <span className="mt-1 block">Your signed decision is not time-locked.</span>
          )}
        </>
      ) : (
        <>The doorman is queueing the refund in the vault and notifying {owner}.</>
      ),
      txs: k.refundRequestTx ? [['Refund request tx', k.refundRequestTx]] : [],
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
