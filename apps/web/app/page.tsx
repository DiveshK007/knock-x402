'use client'
// Issue 7: knock on a name from the browser. Everything about the recipient is resolved live from ENS;
// the browser wallet signs the x402 payment (EIP-3009), no gas needed.
import { knock, type KnockResult } from '@knock/sdk'
import { useEffect, useState } from 'react'
import {
  connectWallet,
  defaultName,
  explorerAddress,
  explorerTx,
  fmt,
  load,
  short,
  x402Signer,
  type Resolved,
} from './lib'

type FeedKnock = {
  sender: string
  amount: string
  status: string
  paymentTx: string | null
  refundRequestTx: string | null
  actionTxs: string[]
  createdAt: number
  message?: string
  reply?: string
}

const STATUS: Record<string, string> = {
  PAID: 'paid',
  DELIVERED: 'delivered · refund queued',
  REPLYING: 'reply in progress',
  REFUNDED: 'ignored · refunded',
  REPLIED: 'replied',
}

export default function Home() {
  const [name, setName] = useState(defaultName)
  const [r, setR] = useState<Resolved>()
  const [feed, setFeed] = useState<FeedKnock[]>([])
  const [form, setForm] = useState({ message: '', fromName: '', replyTo: '', public: false })
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [sent, setSent] = useState<KnockResult>()

  // ?name=other.eth knocks any name that publishes the records.
  useEffect(() => {
    const n = new URLSearchParams(window.location.search).get('name') || defaultName
    setName(n)
    if (n) load(n).then(setR, (e) => setError(e.message))
  }, [])
  useEffect(() => {
    if (!r) return
    const get = () =>
      fetch(`${r.api}/knocks`)
        .then((x) => x.json())
        .then(setFeed, () => {})
    get()
    const t = setInterval(get, 10_000)
    return () => clearInterval(t)
  }, [r])

  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (!r) return
    setError('')
    setSent(undefined)
    try {
      setBusy('Connecting wallet…')
      const w = await connectWallet(r.chain)
      setBusy(`Sign the ${fmt(r, r.price)} payment in your wallet…`)
      const res = await knock(
        r.name,
        {
          from: w.account.address,
          message: form.message,
          fromName: form.fromName || undefined,
          replyTo: form.replyTo || undefined,
          public: form.public,
        },
        x402Signer(w),
        { rpcUrl: process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || undefined, log: (l) => setBusy(l) },
      )
      setSent(res)
      setForm({ message: '', fromName: '', replyTo: '', public: false })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="space-y-10">
      <header className="space-y-2">
        <h1 className="font-display text-5xl">Knock on {name || '…'}</h1>
        <p className="text-muted">
          Pay to message. If the message gets ignored, the fee goes back to the sender. A reply keeps it.
        </p>
      </header>

      {!name && <p role="alert">Set NEXT_PUBLIC_KNOCK_NAME or open this page with ?name=yourname.eth</p>}
      {r && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-mono text-xs text-muted">
          <dt>price</dt>
          <dd>{fmt(r, r.price)}</dd>
          <dt>endpoint</dt>
          <dd className="break-all">{r.endpoint}</dd>
          <dt>held by</dt>
          <dd>
            <a className="underline" href={explorerAddress(r, r.vault)}>
              {short(r.vault)}
            </a>{' '}
            (governed vault, chain {r.chainId})
          </dd>
        </dl>
      )}

      <form onSubmit={send} className="space-y-3">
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
          className="w-full rounded-lg border border-ink/30 bg-white p-3"
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            Your name (optional)
            <input
              maxLength={100}
              value={form.fromName}
              onChange={(e) => setForm({ ...form, fromName: e.target.value })}
              className="mt-1 w-full rounded-lg border border-ink/30 bg-white p-2"
            />
          </label>
          <label className="text-sm">
            Reply to (optional)
            <input
              maxLength={200}
              value={form.replyTo}
              onChange={(e) => setForm({ ...form, replyTo: e.target.value })}
              className="mt-1 w-full rounded-lg border border-ink/30 bg-white p-2"
            />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.public}
            onChange={(e) => setForm({ ...form, public: e.target.checked })}
          />
          Show my message and the reply on the public feed if I get a reply
        </label>
        <button
          disabled={!r || !!busy}
          className="w-full rounded-lg bg-door px-4 py-3 font-semibold text-paper hover:opacity-90 focus-visible:outline-2 disabled:opacity-50"
        >
          {r ? `Pay ${fmt(r, r.price)} and knock` : error ? 'This name cannot be knocked' : 'Resolving name…'}
        </button>
        <div aria-live="polite" className="text-sm">
          {busy && <p>{busy}</p>}
          {error && (
            <p role="alert" className="text-door">
              {error}
            </p>
          )}
          {sent && r && (
            <p>
              Knocked: {sent.id.slice(0, 8)} ({sent.status}).{' '}
              {sent.paymentTx && (
                <a className="underline" href={explorerTx(r, sent.paymentTx)}>
                  Payment tx
                </a>
              )}
            </p>
          )}
        </div>
      </form>

      <section className="text-sm text-muted">
        <h2 className="font-semibold text-ink">Need test funds?</h2>
        <p>
          You only need test USDC (the payment is a signature; the facilitator pays gas):{' '}
          <a className="underline" href="https://faucet.circle.com">
            Circle USDC faucet
          </a>{' '}
          (pick Base Sepolia). Base Sepolia ETH, if your wallet wants some:{' '}
          <a className="underline" href="https://portal.cdp.coinbase.com/products/faucet">
            Coinbase faucet
          </a>
          .
        </p>
      </section>

      <section>
        <h2 className="mb-3 font-display text-2xl">Recent knocks</h2>
        {!feed.length && <p className="text-sm text-muted">No knocks yet.</p>}
        <ul className="divide-y divide-ink/10">
          {r &&
            feed.map((k) => (
              <li key={k.paymentTx ?? k.createdAt} className="py-3 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-mono">{short(k.sender)}</span>
                  <span className="text-muted">{new Date(k.createdAt).toLocaleString()}</span>
                </div>
                <div className="flex flex-wrap gap-3">
                  <span>
                    {fmt(r, k.amount)} · {STATUS[k.status] ?? k.status}
                  </span>
                  {k.paymentTx && (
                    <a className="underline" href={explorerTx(r, k.paymentTx)}>
                      payment
                    </a>
                  )}
                  {k.refundRequestTx && (
                    <a className="underline" href={explorerTx(r, k.refundRequestTx)}>
                      refund request
                    </a>
                  )}
                  {k.actionTxs.map((h, i) => (
                    <a key={h} className="underline" href={explorerTx(r, h)}>
                      owner tx {i + 1}
                    </a>
                  ))}
                </div>
                {k.message && (
                  <p className="mt-1">
                    “{k.message}” → {k.reply}
                  </p>
                )}
              </li>
            ))}
        </ul>
      </section>
    </div>
  )
}
