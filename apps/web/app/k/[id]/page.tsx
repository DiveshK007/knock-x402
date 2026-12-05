'use client'
// The sender's status page: where their knock (and their money) is now. Polls GET /knocks/:id every 10 s.
// Lean on purpose: no three.js, no smooth scroll. The id is the capability; only its holder sees the message.
import { fromJson } from '@knock/sdk/json'
import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { defaultName, explorerAddress, explorerTx, fmt, load, short, type Knock, type Resolved } from '../../lib'
import { Countdown, Narrow, StatusBadge, Tx, ago, useNow } from '../../ui'

type Step = { title: string; state: 'done' | 'now' | 'todo' | 'end'; body: React.ReactNode }

export default function KnockStatus() {
  const { id } = useParams<{ id: string }>()
  const [r, setR] = useState<Resolved>()
  const [k, setK] = useState<Knock>()
  const [error, setError] = useState('')
  const [missing, setMissing] = useState(false)
  const now = useNow(30_000)

  useEffect(() => {
    const name = new URLSearchParams(location.search).get('name') || defaultName
    let t: ReturnType<typeof setInterval> | undefined
    let gone = false // unmounted (or id changed) before ENS answered: start no poll
    load(name).then(
      (res) => {
        if (gone) return
        setR(res)
        const get = () =>
          fetch(`${res.api}/knocks/${encodeURIComponent(id)}`)
            .then(async (x) => {
              if (gone) return
              if (x.status === 404) {
                clearInterval(t) // runs after the first fetch resolves, so t is already set
                return setMissing(true)
              }
              if (!x.ok) throw new Error(`The doorman answered HTTP ${x.status}`)
              setK(fromJson<Knock>(await x.text()))
              setError('')
            })
            .catch((e) => gone || setError(e.message))
        get()
        t = setInterval(get, 10_000)
      },
      (e) => gone || setError(e.message),
    )
    return () => {
      gone = true
      clearInterval(t)
    }
  }, [id])

  if (missing)
    return (
      <Narrow>
        <h1 className="font-display text-4xl">No knock behind this link.</h1>
        <p className="mt-4 text-lg text-ink/80">
          The doorman{r ? ` for ${r.name}` : ''} has no paid knock with this id. Check that the link is complete: it is
          the one shown after you paid.
        </p>
        <a href="/#knock" className="btn btn-door mt-8">
          Knock on {r?.name ?? 'a name'}
        </a>
      </Narrow>
    )
  if (!r || !k)
    return (
      <Narrow>
        {error ? (
          <>
            <h1 className="font-display text-4xl">Your knock is out of reach.</h1>
            <p role="alert" className="mt-4 rounded-lg border border-door/40 bg-door/5 p-4 text-door-deep">
              {error}
            </p>
            <p className="mt-4 text-ink/80">
              Your payment is safe in the vault either way.{' '}
              {r ? 'This page retries every 10 s.' : 'Reload the page to try again.'}
            </p>
          </>
        ) : (
          <div aria-busy="true">
            <p className="text-muted">Finding your knock through ENS and the doorman…</p>
            <div className="mt-6 h-10 w-3/4 animate-pulse rounded bg-ink/8" />
            <div className="mt-8 space-y-4">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-16 animate-pulse rounded bg-ink/6" />
              ))}
            </div>
          </div>
        )}
      </Narrow>
    )

  const amount = fmt(r, k.amount)
  const owner = r.name
  const ownerTxs = k.actionTxs.map((h, i) => (
    <Tx key={h} href={explorerTx(r, h)}>
      Owner signature tx {i + 1}
    </Tx>
  ))
  const final: Step =
    k.status === 'REFUNDED'
      ? {
          title: 'Refunded',
          state: 'end',
          body: (
            <>
              <p>
                {owner} passed. Your {amount} went back to{' '}
                <Tx href={explorerAddress(r, k.sender)}>{short(k.sender)}</Tx>.
              </p>
              <p className="mt-1.5 flex flex-wrap gap-x-4">{ownerTxs}</p>
            </>
          ),
        }
      : k.status === 'REPLIED'
        ? {
            title: `${owner} replied`,
            state: 'end',
            body: (
              <>
                {k.reply && (
                  <blockquote className="mt-1 rounded-lg border-l-4 border-door bg-white/60 p-4 text-lg whitespace-pre-wrap text-ink">
                    {k.reply}
                  </blockquote>
                )}
                <p className="mt-2">They kept the {amount} fee for answering.</p>
                <p className="mt-1.5 flex flex-wrap gap-x-4">{ownerTxs}</p>
              </>
            ),
          }
        : k.status === 'REPLYING'
          ? {
              title: `${owner} is replying`,
              state: 'now',
              body: <p>The refund is cancelled on chain; the fee&rsquo;s release to them is going through.</p>,
            }
          : {
              title: `Waiting for ${owner}`,
              state: k.status === 'DELIVERED' ? 'now' : 'todo',
              body: (
                <p>
                  They reply and keep the fee, or ignore it and your {amount} comes back at once. If they do neither,
                  the refund can be approved after the time lock.
                </p>
              ),
            }

  const steps: Step[] = [
    {
      title: `Paid ${amount}`,
      state: 'done',
      body: (
        <p>
          One x402 signature, settled into vault <Tx href={explorerAddress(r, r.vault)}>{short(r.vault)}</Tx>{' '}
          {ago(k.createdAt, now)}. {k.paymentTx && <Tx href={explorerTx(r, k.paymentTx)}>Payment tx</Tx>}
        </p>
      ),
    },
    {
      title: 'Delivered, refund queued',
      state: k.refundRequestTx ? 'done' : 'now',
      body: k.refundRequestTx ? (
        <p>
          {owner} has your message. Refund #{k.refundTxId} to you sits in the vault behind a time lock
          {k.status === 'DELIVERED' && k.releaseTime ? (
            <>
              {' '}
              (<Countdown until={k.releaseTime} />)
            </>
          ) : null}
          . <Tx href={explorerTx(r, k.refundRequestTx)}>Refund request tx</Tx>
        </p>
      ) : (
        <p>The doorman is queueing your refund in the vault and notifying {owner}.</p>
      ),
    },
    final,
  ]

  return (
    <Narrow>
      <p className="text-[0.9375rem] text-muted">Your knock on {owner}</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-[clamp(2.2rem,8vw,3.25rem)]">{amount}</h1>
        <StatusBadge status={k.status} />
      </div>

      <figure className="panel mt-6 p-5">
        <figcaption className="text-[0.875rem] text-muted">
          You wrote{k.fromName ? `, as ${k.fromName}` : ''}
        </figcaption>
        <p className="mt-2 text-lg whitespace-pre-wrap">{k.message}</p>
      </figure>

      <ol className="mt-10" aria-label="Where your knock is">
        {steps.map((s, i) => (
          <li
            key={s.title}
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
                s.state === 'done' || s.state === 'end'
                  ? 'border-moss bg-moss text-paper'
                  : s.state === 'now'
                    ? 'border-door bg-paper text-door'
                    : 'border-ink/20 bg-paper text-muted'
              }`}
            >
              {s.state === 'done' || s.state === 'end' ? '✓' : i + 1}
              <span className="sr-only">
                {s.state === 'now' ? ', in progress' : s.state === 'todo' ? ', to come' : ', done'}
              </span>
            </span>
            <div className="min-w-0 pt-0.5">
              <h2 className={`text-lg font-semibold ${s.state === 'todo' ? 'text-muted' : ''}`}>{s.title}</h2>
              <div className="mt-1 text-[0.9375rem] text-ink/80">{s.body}</div>
            </div>
          </li>
        ))}
      </ol>

      <p className="mt-10 border-t border-ink/15 pt-5 text-[0.875rem] text-muted">
        Updates every 10 s{error ? ` (last try failed: ${error})` : ''}. Bookmark this page: the link is the only way
        back to your knock.
      </p>
    </Narrow>
  )
}
