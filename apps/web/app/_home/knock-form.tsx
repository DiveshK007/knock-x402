'use client'
// (g) Knock from the browser. Same wiring as before: connectWallet -> x402Signer -> knock(); the wallet signs one
// EIP-3009 authorization (no gas). The signer is wrapped only to learn when the signature is done.
import type { KnockResult } from '@knock/sdk/knock'
import { useEffect, useState } from 'react'
import { connectWallet, defaultName, explorerTx, fmt, x402Signer } from '../lib'
import type { HomeData } from './data'

type Phase = 'idle' | 'connect' | 'sign' | 'send' | 'done'
const STEPS = ['connect', 'sign', 'send'] as const
const SENT_KEY = 'knock:sent' // ids of knocks sent from this browser: the sender's only way back to /k/<id>

export function KnockForm({ name, r, error: loadError }: HomeData) {
  const [form, setForm] = useState({ message: '', fromName: '', replyTo: '', public: false })
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState('')
  const [sent, setSent] = useState<KnockResult>()
  const [mine, setMine] = useState<{ id: string; name: string; at: number }[]>([])
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SENT_KEY) ?? '[]')
      if (Array.isArray(saved)) setMine(saved)
    } catch {} // storage blocked or edited by hand: start with no list rather than break the page
  }, [])

  const price = r ? fmt(r, r.price) : 'the fee'
  const busy = phase !== 'idle' && phase !== 'done'
  const statusUrl = (id: string, n: string) => `/k/${id}${n === defaultName ? '' : `?name=${encodeURIComponent(n)}`}`

  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (!r) return
    setError('')
    setSent(undefined)
    let at: Phase = 'connect'
    const go = (p: Phase) => setPhase((at = p))
    try {
      go('connect')
      const w = await connectWallet(r.chain)
      go('sign')
      const signer = x402Signer(w)
      const { knock } = await import('@knock/sdk/knock') // x402 libraries load only when someone pays
      const res = await knock(
        r.name,
        {
          from: w.account.address,
          message: form.message,
          fromName: form.fromName || undefined,
          replyTo: form.replyTo || undefined,
          public: form.public,
        },
        {
          ...signer,
          signTypedData: async (m) => {
            const sig = await signer.signTypedData(m)
            go('send')
            return sig
          },
        },
        { rpcUrl: process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || undefined },
      )
      setSent(res)
      setPhase('done')
      setForm({ message: '', fromName: '', replyTo: '', public: false })
      const next = [{ id: res.id, name: r.name, at: Date.now() }, ...mine].slice(0, 5)
      setMine(next)
      try {
        localStorage.setItem(SENT_KEY, JSON.stringify(next))
      } catch {} // the knock is paid either way; the link above still works
    } catch (e) {
      setError(explain((e as Error).message, at))
      setPhase('idle')
    }
  }

  // Plain-language errors; the raw message stays visible underneath for anything unexpected.
  function explain(msg: string, at: Phase) {
    if (/reject|denied|cancel|4001/i.test(msg)) return 'You declined in your wallet. Nothing was paid.'
    if (/HTTP 402|insufficient|balance/i.test(msg))
      return `The payment was not accepted. Most often the wallet has less than ${price} of test ${r?.symbol ?? 'tokens'}${r ? ` on ${r.chain.name}` : ''}. Nothing was charged. (${msg})`
    if (/Failed to fetch|NetworkError|load failed/i.test(msg))
      return `The doorman did not answer. Nothing was charged. Try again in a minute. (${msg})`
    return at === 'connect' ? msg : `The knock did not go through: ${msg}`
  }

  const stepState = (s: (typeof STEPS)[number]) => {
    const i = STEPS.indexOf(s)
    const now = phase === 'done' ? 3 : phase === 'idle' ? -1 : STEPS.indexOf(phase)
    return i < now ? 'done' : i === now ? 'active' : 'todo'
  }
  const stepText = {
    connect: ['Connect your wallet', r ? `It switches to ${r.chain.name} if needed.` : 'Your browser wallet.'],
    sign: [`Sign the ${price} payment`, 'One EIP-3009 signature. No gas: the x402 facilitator submits it.'],
    send: ['Deliver the knock', 'The fee lands in the vault and a refund to you is queued.'],
  }

  return (
    <div>
      <h2 id="knock-title" className="font-display text-[clamp(2.2rem,5vw,3.75rem)]">
        Knock on {name || 'a name'}.
      </h2>
      <p className="mt-5 max-w-[48ch] text-lg text-ink/85">
        {r
          ? `${price}, held in the vault. If ${name} ignores you, it comes back to you.`
          : loadError
            ? 'This name cannot be knocked right now.'
            : 'Reading the price from ENS…'}
      </p>

      <form onSubmit={send} className="panel mt-8 space-y-5 p-5 sm:p-7" aria-describedby="knock-progress">
        <div>
          <label htmlFor="message" className="block font-semibold">
            Message
          </label>
          <textarea
            id="message"
            required
            maxLength={1000}
            rows={4}
            value={form.message}
            onChange={(e) => setForm({ ...form, message: e.target.value })}
            placeholder={`What do you want ${name || 'them'} to know?`}
            className="field mt-1.5 resize-y"
          />
          <p className="mt-1 text-right text-[0.8125rem] text-muted tabular-nums">{form.message.length} / 1000</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="fromName" className="block text-[0.9375rem] font-semibold">
              Your name <span className="font-normal text-muted">(optional)</span>
            </label>
            <input
              id="fromName"
              maxLength={100}
              autoComplete="name"
              value={form.fromName}
              onChange={(e) => setForm({ ...form, fromName: e.target.value })}
              className="field mt-1.5"
            />
          </div>
          <div>
            <label htmlFor="replyTo" className="block text-[0.9375rem] font-semibold">
              Reply to <span className="font-normal text-muted">(optional)</span>
            </label>
            <input
              id="replyTo"
              maxLength={200}
              placeholder="email, handle or name.eth"
              value={form.replyTo}
              onChange={(e) => setForm({ ...form, replyTo: e.target.value })}
              className="field mt-1.5"
            />
          </div>
        </div>
        <label className="flex items-start gap-3 text-[0.9375rem]">
          <input
            type="checkbox"
            checked={form.public}
            onChange={(e) => setForm({ ...form, public: e.target.checked })}
            className="mt-1 size-4 accent-door"
          />
          <span>If {name || 'they'} replies, show my message and the reply on the public feed.</span>
        </label>

        <button type="submit" disabled={!r || busy} className="btn btn-door w-full py-3.5 text-[1.0625rem]">
          {busy
            ? 'Knocking…'
            : r
              ? `Pay ${price} and knock`
              : loadError
                ? 'This name cannot be knocked'
                : 'Reading ENS…'}
        </button>

        <ol id="knock-progress" className="space-y-3" aria-live="polite">
          {STEPS.map((s, i) => {
            const st = stepState(s)
            return (
              <li key={s} className="flex gap-3" aria-current={st === 'active' ? 'step' : undefined}>
                <span
                  className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border text-[0.8125rem] font-bold tabular-nums ${
                    st === 'done'
                      ? 'border-moss bg-moss text-paper'
                      : st === 'active'
                        ? 'border-door bg-door text-paper'
                        : 'border-ink/25 text-muted'
                  }`}
                >
                  {st === 'done' ? <Check /> : i + 1}
                  <span className="sr-only">{st === 'done' ? ' done' : st === 'active' ? ' in progress' : ''}</span>
                </span>
                <span className="text-[0.9375rem]">
                  <span className={`font-semibold ${st === 'todo' ? 'text-muted' : ''}`}>
                    {stepText[s][0]}
                    {st === 'active' && <span className="ml-2 font-normal text-door">now</span>}
                  </span>
                  <span className="block text-muted">{stepText[s][1]}</span>
                </span>
              </li>
            )
          })}
        </ol>

        {error && (
          <p role="alert" className="rounded-lg border border-door/40 bg-door/5 p-3.5 text-[0.9375rem] text-door-deep">
            {error}
          </p>
        )}
        {sent && r && phase === 'done' && (
          <div className="rounded-lg border border-moss/40 bg-moss/8 p-4">
            <p className="font-semibold text-moss">Knock delivered to {r.name}.</p>
            <p className="mt-1 text-[0.9375rem]">
              Your {price} is in the vault with a refund to you queued. Keep this link to follow it.
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <a href={statusUrl(sent.id, r.name)} className="btn btn-door px-4 py-2">
                Follow your knock
              </a>
              {sent.paymentTx && (
                <a
                  className="btn btn-ghost px-4 py-2"
                  href={explorerTx(r, sent.paymentTx)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Payment transaction
                </a>
              )}
            </div>
          </div>
        )}
      </form>

      {mine.length > 0 && (
        <div className="mt-6">
          <h3 className="font-semibold">Knocks from this browser</h3>
          <ul className="mt-2 space-y-1 text-[0.9375rem]">
            {mine.map((m) => (
              <li key={m.id}>
                <a className="underline" href={statusUrl(m.id, m.name)}>
                  {m.name}, {new Date(m.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-6 max-w-[56ch] text-[0.9375rem] text-muted">
        Need test funds? The payment is only a signature, so you need test {r?.symbol ?? 'USDC'}
        {r ? ` on ${r.chain.name}` : ''}, not ETH:{' '}
        <a className="underline" href="https://faucet.circle.com" target="_blank" rel="noreferrer">
          Circle faucet
        </a>
        . Some wallets still want a little ETH to switch networks:{' '}
        <a
          className="underline"
          href="https://portal.cdp.coinbase.com/products/faucet"
          target="_blank"
          rel="noreferrer"
        >
          Coinbase faucet
        </a>
        .
      </p>
    </div>
  )
}

const Check = () => (
  <svg viewBox="0 0 12 12" className="size-3" aria-hidden="true">
    <path d="M2 6.5 5 9l5-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
)
