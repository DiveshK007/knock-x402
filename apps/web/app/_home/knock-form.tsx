'use client'
// (g) Knock from the browser. Same wiring as before: connectWallet -> x402Signer -> knock(); the wallet signs one
// EIP-3009 authorization (no gas). The signer is wrapped only to learn when the wallet prompt opens and closes.
// Around it: a doorman status line, a read-only balance check before any signature, a receipt of what will be
// signed, and after paying, the real progress from GET {api}/knocks/:id.
import { fromJson } from '@knock/sdk/json'
import type { KnockResult } from '@knock/sdk/knock'
import { useEffect, useState } from 'react'
import type { Address } from 'viem'
import { DoormanStatus } from '../k/[id]/parts'
import {
  FAUCET,
  connectWallet,
  defaultName,
  explorerAddress,
  explorerTx,
  fmt,
  injectedWallet,
  short,
  tokenBalance,
  x402Signer,
  type Knock,
  type Resolved,
} from '../lib'
import { useNow } from '../ui'
import type { HomeData } from './data'

type Phase = 'idle' | 'connect' | 'terms' | 'sign' | 'send' | 'done'
const STEPS = ['connect', 'terms', 'sign', 'send'] as const
const SENT_KEY = 'knock:sent' // ids of knocks sent from this browser: the sender's only way back to /k/<id>
const SLOW_S = 5 // after this long waiting for the 402, explain the free-hosting wake-up

const statusUrl = (id: string, n: string) => `/k/${id}${n === defaultName ? '' : `?name=${encodeURIComponent(n)}`}`

export function KnockForm({ name, r, error: loadError }: HomeData) {
  const [form, setForm] = useState({ message: '', fromName: '', replyTo: '', public: false })
  const [phase, setPhase] = useState<Phase>('idle')
  const [phaseAt, setPhaseAt] = useState(0)
  const [error, setError] = useState('')
  const [sent, setSent] = useState<KnockResult>()
  const [mine, setMine] = useState<{ id: string; name: string; at: number; tx?: string }[]>([])
  const [wallet, setWallet] = useState<boolean>() // undefined until mounted: wallets inject into window
  const [low, setLow] = useState<{ address: Address; balance: bigint; checking?: boolean }>()
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SENT_KEY) ?? '[]')
      if (Array.isArray(saved)) setMine(saved)
    } catch {} // storage blocked or edited by hand: start with no list rather than break the page
    setWallet(!!injectedWallet())
  }, [])

  const busy = phase !== 'idle' && phase !== 'done'
  const now = useNow(busy ? 1000 : 60_000)
  const price = r ? fmt(r, r.price) : 'the fee'

  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (!r) return
    setError('')
    setSent(undefined)
    setLow(undefined)
    let at: Phase = 'connect'
    const go = (p: Phase) => {
      setPhase((at = p))
      setPhaseAt(Date.now())
    }
    try {
      go('connect')
      const w = await connectWallet(r.chain)
      setWallet(true) // a wallet that injected after mount is here now
      // Read-only check before any signature: a short wallet would sign an authorization the facilitator rejects.
      // If the read itself fails (RPC hiccup), go on: the facilitator checks the balance anyway.
      const balance = await tokenBalance(r, w.account.address).catch(() => undefined)
      if (balance !== undefined && balance < r.price) {
        setLow({ address: w.account.address, balance })
        setPhase('idle')
        return
      }
      go('terms')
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
            go('sign') // the 402 is in and its terms matched ENS: the wallet prompt opens now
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
      const next = [{ id: res.id, name: r.name, at: Date.now(), tx: res.paymentTx }, ...mine].slice(0, 5)
      setMine(next)
      try {
        localStorage.setItem(SENT_KEY, JSON.stringify(next))
      } catch {} // the knock is paid either way; the link above still works
    } catch (e) {
      setError(explain((e as Error).message, at))
      setPhase('idle')
    }
  }

  async function recheck() {
    if (!r || !low) return
    setLow({ ...low, checking: true })
    const balance = await tokenBalance(r, low.address).catch(() => low.balance)
    setLow({ address: low.address, balance })
  }

  const noWallet =
    "No browser wallet found. Install MetaMask, Rabby or Coinbase Wallet, or open this page in your phone wallet's browser."
  // Plain-language errors; the raw message stays visible underneath for anything unexpected.
  function explain(msg: string, at: Phase) {
    if (/No wallet found/i.test(msg))
      return wallet === false ? 'No browser wallet found. The options are listed above the button.' : noWallet
    if (/reject|denied|cancel|4001/i.test(msg)) return 'You declined in your wallet. Nothing was paid.'
    if (/do not match the ENS records/i.test(msg))
      return `The doorman asked for terms that differ from ${r?.name ?? 'the name'}'s ENS records, so nothing was signed or paid.`
    if (/HTTP 402|insufficient|balance/i.test(msg))
      return `The payment was not accepted, and nothing was charged. Usually the wallet holds less than ${price}${r ? ` on ${r.chain.name}` : ''}. Get test ${r?.symbol ?? 'tokens'} from the Circle faucet and try again.`
    if (/Failed to fetch|NetworkError|load failed|timed? ?out/i.test(msg))
      return `The doorman did not answer. It runs on free hosting that sleeps when idle and can take up to a minute to wake. Nothing was charged; try again. (${msg})`
    return at === 'connect' ? msg : `The knock did not go through: ${msg}`
  }

  const stepState = (s: (typeof STEPS)[number]) => {
    const i = STEPS.indexOf(s)
    const cur = phase === 'done' ? STEPS.length : phase === 'idle' ? -1 : STEPS.indexOf(phase)
    return i < cur ? 'done' : i === cur ? 'active' : 'todo'
  }
  const elapsed = Math.max(0, Math.round((now - phaseAt) / 1000))
  const stepText: Record<(typeof STEPS)[number], [string, string]> = {
    connect: [
      'Connect your wallet',
      r ? `It switches to ${r.chain.name} if needed. Then this page reads your ${r.symbol} balance.` : 'Your browser wallet.',
    ],
    terms: [
      'Get the price from the doorman',
      phase === 'terms' && elapsed >= SLOW_S
        ? 'The doorman runs on free hosting that sleeps when idle. Waking it takes up to a minute; keep this page open.'
        : 'It answers HTTP 402 with its terms; they must match the ENS records.',
    ],
    sign: [`Sign ${price} in your wallet`, 'One signature (EIP-3009). No gas: the x402 facilitator submits it.'],
    send: ['Deliver the knock', 'The fee goes into the vault and a refund to you is filed.'],
  }

  return (
    <div>
      <h2 id="knock-title" className="font-display text-[clamp(2rem,4vw,2.75rem)]">
        Send a knock to {name || 'a name'}
      </h2>
      <p className="mt-5 max-w-[50ch] text-lg text-ink/85">
        {r
          ? `Costs ${price} on ${r.chain.name}, a test network. The fee waits in the vault: if ${name} replies, they keep it; if they tap Ignore, it comes back to you at once.`
          : loadError
            ? `${name || 'This name'} can't receive knocks right now.`
            : 'Reading the price from ENS…'}
      </p>
      <DoormanStatus api={r?.api} className="mt-3" />

      <form onSubmit={send} className="panel mt-6 space-y-5 p-5 sm:p-7" aria-describedby="knock-progress">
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

        {r && <Receipt r={r} />}

        {wallet === false ? (
          <div className="text-[0.9375rem] text-ink/85">
            <p>
              {noWallet} Without a wallet, Recent knocks shows real ones, and{' '}
              <a className="underline" href="#agents">
                For agents
              </a>{' '}
              sends from the command line.
            </p>
            <PhoneWallets />
          </div>
        ) : (
          r && (
            <p className="text-[0.9375rem] text-ink/85">
              You need a browser wallet holding {price} on {r.chain.name}. Test {r.symbol} is free from the{' '}
              <a className="underline" href={FAUCET} target="_blank" rel="noreferrer">
                Circle faucet
              </a>
              . No ETH is needed to pay. If your wallet won&rsquo;t switch networks without ETH, the{' '}
              <a
                className="underline"
                href="https://portal.cdp.coinbase.com/products/faucet"
                target="_blank"
                rel="noreferrer"
              >
                Coinbase faucet
              </a>{' '}
              has test ETH.
            </p>
          )
        )}

        {low && r && (
          <div role="alert" className="rounded-lg border border-brass/60 bg-brass/10 p-4 text-[0.9375rem]">
            {low.balance < r.price ? (
              <>
                <p className="font-semibold">
                  Wallet <span className="font-mono">{short(low.address)}</span> has {fmt(r, low.balance)} on{' '}
                  {r.chain.name}. This knock costs {price}.
                </p>
                <p className="mt-1 text-ink/85">
                  Nothing was signed. Get free test {r.symbol} from the Circle faucet (choose {r.chain.name}), paste
                  your address, then check again. No ETH is needed.
                </p>
              </>
            ) : (
              <p className="font-semibold">
                Wallet <span className="font-mono">{short(low.address)}</span> now has {fmt(r, low.balance)}. Press
                Pay to send.
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <a className="btn btn-ghost px-3.5 py-2" href={FAUCET} target="_blank" rel="noreferrer">
                Open Circle faucet
              </a>
              <CopyAddress address={low.address} />
              <button type="button" className="btn btn-ghost px-3.5 py-2" onClick={recheck} disabled={low.checking}>
                {low.checking ? 'Checking…' : 'Check again'}
              </button>
            </div>
          </div>
        )}

        <button type="submit" disabled={!r || busy} className="btn btn-door w-full py-3.5 text-[1.0625rem]">
          {busy
            ? 'Sending…'
            : r
              ? `Pay ${price} and send`
              : loadError
                ? `${name || 'This name'} can't receive knocks`
                : 'Reading ENS…'}
        </button>

        <ol id="knock-progress" className="space-y-3" aria-live="polite">
          {phase !== 'idle' &&
            STEPS.map((s, i) => {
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
                      {st === 'active' && (
                        <span className="ml-2 font-normal text-muted tabular-nums" aria-hidden="true">
                          {elapsed} s
                        </span>
                      )}
                    </span>
                    <span className="block text-muted">{stepText[s][1]}</span>
                  </span>
                </li>
              )
            })}
        </ol>

        {error && (
          <p role="alert" className="rounded-lg border border-door/40 bg-door/5 p-3.5 text-[0.9375rem] break-words text-door-deep">
            {error}
          </p>
        )}
        {sent && r && phase === 'done' && <Sent r={r} sent={sent} />}
      </form>

      {mine.length > 0 && (
        <div className="mt-6">
          <h3 className="font-semibold">Your knocks from this browser</h3>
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
    </div>
  )
}

// Exactly what the wallet will be asked to sign, read from the name's ENS records on this visit.
function Receipt({ r }: { r: Resolved }) {
  const rows: [string, React.ReactNode][] = [
    ['Amount', `${fmt(r, r.price)} (knock.price = ${r.price} base units)`],
    [
      'Token',
      <a key="t" className="underline" href={explorerAddress(r, r.token)} target="_blank" rel="noreferrer">
        {r.symbol} <span className="font-mono text-[0.8125rem]">{short(r.token)}</span>
      </a>,
    ],
    ['Network', `${r.chain.name} (chain ${r.chainId})`],
    [
      'Pay to',
      <a key="v" className="underline" href={explorerAddress(r, r.vault)} target="_blank" rel="noreferrer">
        vault <span className="font-mono text-[0.8125rem]">{short(r.vault)}</span>
      </a>,
    ],
    ['Gas', 'None. You sign once; the x402 facilitator submits it.'],
  ]
  return (
    <div className="sheet border-y border-ink/12 py-3">
      <p className="label text-[0.8125rem] font-semibold text-muted">What you will sign</p>
      <dl className="mt-2 grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[0.9375rem]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="min-w-0 break-words">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[0.8125rem] text-muted">
        Read from {r.name}&rsquo;s ENS records just now. If the doorman&rsquo;s terms differ, nothing is signed.
      </p>
    </div>
  )
}

// No injected wallet: open this same page inside a phone wallet's browser.
function PhoneWallets() {
  const [href, setHref] = useState<string>()
  useEffect(() => setHref(location.href.split('#')[0] + '#knock'), [])
  if (!href) return null
  const u = new URL(href)
  const links = [
    ['Open in Phantom', `https://phantom.com/ul/browse/${encodeURIComponent(href)}?ref=${encodeURIComponent(u.origin)}`],
    ['Open in MetaMask', `https://metamask.app.link/dapp/${u.host}${u.pathname}${u.search}`],
    ['Open in Coinbase Wallet', `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(href)}`],
  ]
  return (
    <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
      {links.map(([label, url]) => (
        <a key={label} className="underline" href={url}>
          {label}
        </a>
      ))}
    </p>
  )
}

// After paying: the real progress from GET {api}/knocks/:id, polled until the refund is filed and the owner pinged.
function Sent({ r, sent }: { r: Resolved; sent: KnockResult }) {
  const [k, setK] = useState<Knock>()
  const [note, setNote] = useState('')
  useEffect(() => {
    const t0 = Date.now()
    let gone = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      try {
        const res = await fetch(`${r.api}/knocks/${encodeURIComponent(sent.id)}`, { cache: 'no-store' })
        if (gone) return
        if (res.status === 404)
          // The row stays hidden until the payment settles.
          setNote(
            Date.now() - t0 < 30_000
              ? 'Settling the payment…'
              : 'The doorman has not recorded it yet; your status link still works.',
          )
        else if (res.ok) {
          const v = fromJson<Knock>(await res.text())
          if (gone) return
          setK(v)
          setNote('')
          if (v.refundRequestTx && v.notifiedAt) return // both events in: stop polling
        }
      } catch {
        if (!gone) setNote('Could not reach the doorman just now; retrying.')
      }
      if (!gone && Date.now() - t0 < 120_000) timer = setTimeout(tick, 2000)
    }
    tick()
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [r, sent.id])

  const paymentTx = k?.paymentTx ?? sent.paymentTx
  const rows: { done: boolean; text: React.ReactNode }[] = [
    {
      done: true,
      text: (
        <>
          Paid {fmt(r, r.price)}
          {paymentTx && (
            <>
              {' · '}
              <a className="underline" href={explorerTx(r, paymentTx)} target="_blank" rel="noreferrer">
                Payment
              </a>
            </>
          )}
        </>
      ),
    },
    {
      done: !!k?.refundRequestTx,
      text: k?.refundRequestTx ? (
        <>
          Refund filed #{k.refundTxId} ·{' '}
          <a className="underline" href={explorerTx(r, k.refundRequestTx)} target="_blank" rel="noreferrer">
            Transaction
          </a>
        </>
      ) : (
        'Filing your refund in the vault…'
      ),
    },
    {
      done: !!k?.notifiedAt,
      text: k?.notifiedAt
        ? `${r.name} notified on Telegram, ${((k.notifiedAt - k.createdAt) / 1000).toFixed(1)} s after the payment`
        : `Notifying ${r.name}…`,
    },
  ]
  return (
    <div className="rounded-lg border border-moss/40 bg-moss/8 p-4">
      <p className="font-semibold text-moss">Delivered to {r.name}</p>
      <p className="mt-1 text-[0.9375rem]">
        Your {fmt(r, r.price)} is in the vault with a refund to you filed. Save the status link: it is the only way
        back to this knock.
      </p>
      <ul className="mt-3 space-y-1.5 text-[0.9375rem]" aria-live="polite">
        {rows.map((x, i) => (
          <li key={i} className="flex items-start gap-2.5">
            <span
              className={`mt-1 grid size-4 shrink-0 place-items-center rounded-full ${x.done ? 'bg-moss text-paper' : 'border border-ink/30'}`}
            >
              {x.done ? <Check /> : <span className="size-1.5 rounded-full bg-ink/40 motion-safe:animate-pulse" />}
              <span className="sr-only">{x.done ? 'Done: ' : 'In progress: '}</span>
            </span>
            <span>{x.text}</span>
          </li>
        ))}
      </ul>
      {note && <p className="mt-2 text-[0.875rem] text-muted">{note}</p>}
      {k?.notifiedAt && (
        <p className="mt-2 text-[0.9375rem] text-ink/85">
          Now it is up to {r.name}: a reply shows on the status page, or Ignore sends your {fmt(r, r.price)} back.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-3">
        <a href={statusUrl(sent.id, r.name)} className="btn btn-door px-4 py-2">
          Open status page
        </a>
      </div>
    </div>
  )
}

function CopyAddress({ address }: { address: string }) {
  const [state, setState] = useState('')
  const copy = () =>
    navigator.clipboard.writeText(address).then(
      () => setState('Copied'),
      () => setState('Copy failed: select the address above'), // insecure context or refused
    )
  return (
    <button type="button" className="btn btn-ghost min-w-[8.5rem] px-3.5 py-2" onClick={copy} onBlur={() => setState('')}>
      <span aria-live="polite">{state || 'Copy address'}</span>
    </button>
  )
}

const Check = () => (
  <svg viewBox="0 0 12 12" className="size-3" aria-hidden="true">
    <path d="M2 6.5 5 9l5-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
)
