'use client'
// The sender's status page: where their knock (and their money) is now. Polls GET /knocks/:id every 10 s.
// Lean on purpose: no three.js, no smooth scroll. The id is the capability; only its holder sees the message.
import { fromJson } from '@knock/sdk/json'
import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { defaultName, fmt, load, short, type Knock, type Resolved } from '../../lib'
import { Countdown, Narrow, StatusBadge, ago, useNow } from '../../ui'
import { Bone, CopyLink, Timeline } from './parts'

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

  // Links home keep a non-default name (the home page reads ?name=).
  const home = r && r.name !== defaultName ? `/?name=${encodeURIComponent(r.name)}` : '/'
  if (missing)
    return (
      <Narrow>
        <h1 className="font-display text-[clamp(2.2rem,8vw,3rem)]">No knock behind this link.</h1>
        <p className="mt-5 text-lg text-ink/80">
          The doorman{r ? ` for ${r.name}` : ''} has no paid knock with this id. Check that the link is complete: it is
          the one shown after you paid.
        </p>
        <a href={`${home}#knock`} className="btn btn-door mt-8">
          Knock on {r?.name ?? 'a name'}
        </a>
      </Narrow>
    )
  if (!r || !k)
    return (
      <Narrow>
        {error ? (
          <>
            <h1 className="font-display text-[clamp(2.2rem,8vw,3rem)]">Your knock is out of reach.</h1>
            <p role="alert" className="mt-5 rounded-lg border border-door/40 bg-door/5 p-4 break-words text-door-deep">
              {error}
            </p>
            <p className="mt-4 text-ink/80">
              Your payment is safe in the vault either way.{' '}
              {r ? 'This page retries every 10 s.' : 'Reload the page to try again.'}
            </p>
          </>
        ) : (
          <div aria-busy="true">
            <p className="text-[0.9375rem] text-muted">Finding your knock through ENS and the doorman…</p>
            <Bone className="mt-3 h-12 w-52" />
            <Bone className="mt-4 h-10 w-32 rounded-md" />
            <Bone className="mt-6 h-32 rounded-[10px]" />
            <Bone className="mt-4 h-24 rounded-[10px]" />
            <div className="mt-10 space-y-7">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex gap-4">
                  <Bone className="size-8 shrink-0 rounded-full" />
                  <div className="flex-1 space-y-2 pt-1">
                    <Bone className="h-5 w-40" />
                    <Bone className="h-4 w-full" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Narrow>
    )

  const amount = fmt(r, k.amount)
  const owner = r.name
  const replied = k.status === 'REPLIED' && !!k.reply
  const next: React.ReactNode =
    k.status === 'REPLIED' ? (
      `Nothing. ${owner} answered and kept the ${amount} fee for it.`
    ) : k.status === 'REFUNDED' ? (
      `Nothing. ${owner} passed, and your ${amount} is back in your wallet ${short(k.sender)}.`
    ) : k.status === 'REPLYING' ? (
      `${owner} is replying: the refund is cancelled and their reply appears here in a moment.`
    ) : k.status === 'DELIVERED' ? (
      <>
        {owner} has a Telegram ping. If they reply, the answer appears here and they keep the fee. If they ignore it,
        your {amount} comes back at once. If they do neither, the refund can be approved after the time lock
        {k.releaseTime ? (
          <>
            {' '}
            (<Countdown until={k.releaseTime} />)
          </>
        ) : null}
        .
      </>
    ) : (
      `The doorman is queueing your refund in the vault and pinging ${owner}. This takes a few seconds.`
    )

  return (
    <Narrow>
      <p className="text-[0.9375rem] text-muted">
        Your knock on {owner} · {ago(k.createdAt, now)}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="font-display text-[clamp(2.2rem,8vw,3.25rem)]">{amount}</h1>
        <StatusBadge status={k.status} />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <CopyLink />
        <p className="text-[0.875rem] text-muted">The link is your only way back.</p>
      </div>

      {replied && (
        <figure className="mt-6 rounded-lg border-l-4 border-door bg-white/70 p-5 shadow-[0_1px_0_rgb(0_0_0/0.06)] sm:p-6">
          <figcaption className="text-[0.875rem] font-semibold text-door">{owner} replied</figcaption>
          <blockquote className="mt-2 text-[1.375rem] leading-snug font-medium break-words whitespace-pre-wrap">
            {k.reply}
          </blockquote>
        </figure>
      )}
      <figure className={replied ? 'mt-5 px-1' : 'panel mt-6 p-5 sm:p-6'}>
        <figcaption className="text-[0.875rem] text-muted">
          You wrote{k.fromName ? `, as ${k.fromName}` : ''}
          {k.senderEns ? `, from ${k.senderEns} (verified)` : ''}
        </figcaption>
        <p className={`mt-2 break-words whitespace-pre-wrap ${replied ? 'text-ink/80' : 'text-lg'}`}>{k.message}</p>
      </figure>

      <section aria-labelledby="next" className="mt-6 rounded-[10px] bg-paper-deep p-5 sm:p-6">
        <h2 id="next" className="text-[0.9375rem] font-bold">
          What happens next
        </h2>
        <p className="mt-1.5 text-[0.9375rem] text-ink/85">{next}</p>
      </section>

      <section aria-labelledby="where" className="mt-12">
        <h2 id="where" className="font-display text-[1.75rem]">
          Where your knock is
        </h2>
        <Timeline r={r} k={k} view="sender" />
      </section>

      <p className="mt-12 border-t border-ink/15 pt-5 text-[0.875rem] break-words text-muted">
        Updates every 10 s{error ? ` (last try failed: ${error})` : ''}.{' '}
        <a href={`${home}#knock`} className="underline">
          Knock on {owner} again
        </a>
      </p>
    </Narrow>
  )
}
