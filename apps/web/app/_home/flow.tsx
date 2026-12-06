'use client'
// How it works: the path of one knock, from a name to the owner's decision. Each step says what happens in plain words,
// shows the live value it uses, then names the standard. The line fills and a coin travels as you scroll (globals.css).
import { Icon, type IconName, code } from '../brand'
import { ensip, explorerAddress, fmt, short } from '../lib'
import { lockLabel, type HomeData } from './data'

type Std = [label: string, href?: string]
type Step = { icon: IconName; who: string; title: string; body: React.ReactNode; live: React.ReactNode; std: Std[] }

const host = (url: string) => {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

export function Flow({ name, r, feed, feedError, error, balance }: HomeData) {
  const n = (s: string) => feed?.filter((k) => k.status === s).length ?? 0
  const failed = !!error
  // A reading: key, raw value, what it means. Loading shows a bar; a failed lookup says so.
  const read = (k: string, v: React.ReactNode | undefined, means?: React.ReactNode, down = failed) => (
    <p className="readout mt-4">
      <span className="text-muted">{k}</span>
      {v ?? (down ? <span className="font-sans text-muted">not available</span> : <Bar />)}
      {v !== undefined && means && <span className="font-sans font-data">= {means}</span>}
    </p>
  )

  const steps: Step[] = [
    {
      icon: 'knocker',
      who: 'Sender',
      title: 'Starts with a name',
      body: 'A person on this page, or an agent in code. The ENS name is all it needs: no API key, no account.',
      live: read('name', name || undefined),
      std: [['CLI, MCP tool or plain HTTP']],
    },
    {
      icon: 'plate',
      who: 'ENS records',
      title: 'Looks up the terms',
      body: (
        <>
          It reads {name || 'the name'}&rsquo;s ENS records: where to send the knock, the price, the token and chain to
          pay in, and the vault that holds the fee.
        </>
      ),
      live: (
        <>
          {read('knock.price', r && String(r.price), r && fmt(r, r.price))}
          {read('endpoint', r && host(r.endpoint))}
        </>
      ),
      std: [
        ['ENSIP-26: agent records', ensip(26)],
        ['ENSIP-31: payment preference', ensip(31)],
        ['ENSIP-11: address per chain', ensip(11)],
      ],
    },
    {
      icon: 'nib',
      who: 'Payment',
      title: 'Pays with one signature',
      body: (
        <>
          The endpoint answers <span className="whitespace-nowrap">HTTP 402</span> (Payment Required) with its terms.
          The sender checks them against ENS and signs one transfer. Someone else submits it, so the sender pays no gas.
        </>
      ),
      live: read('amount', r && String(r.price), r && `${fmt(r, r.price)} on ${r.chain.name}`),
      std: [
        ['x402: payments over HTTP', 'https://www.x402.org'],
        ['EIP-3009: signed transfers', 'https://eips.ethereum.org/EIPS/eip-3009'],
      ],
    },
    {
      icon: 'vault',
      who: 'Vault',
      title: 'Holds the fee, refund filed',
      body: (
        <>
          The fee goes into a vault{r ? ` on ${r.chain.name}` : ''}, a Bloxchain smart account that only the
          owner&rsquo;s signatures can pay out of. The doorman, Knock&rsquo;s server, files a refund to the sender behind{' '}
          <span className="whitespace-nowrap">{lockLabel(feed)}</span>. It can file refunds, but it can&rsquo;t take
          the money.
        </>
      ),
      live: read(
        'vault',
        r && (
          <a href={explorerAddress(r, r.vault)} target="_blank" rel="noreferrer" title={r.vault}>
            {short(r.vault)}
          </a>
        ),
        r && balance !== undefined && `${fmt(r, balance)} held`,
      ),
      std: [['Bloxchain time lock', code('packages/sdk/vault.ts')]],
    },
    {
      icon: 'door',
      who: 'The owner',
      title: 'Reply or Ignore',
      body: (
        <>
          {name || 'The owner'} gets a Telegram message with a link. Knock sends the transactions and pays the gas
          either way.
        </>
      ),
      live: read(
        'feed',
        feed && `${feed.length} knocks`,
        feed && `${n('REPLIED')} replied, ${n('REFUNDED')} refunded, ${n('DELIVERED')} awaiting reply`,
        failed || feedError,
      ),
      std: [['Telegram, then a wallet signature']],
    },
  ]

  return (
    <section id="how" aria-labelledby="how-title" className="scroll-mt-16">
      <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-10 px-5 py-[clamp(4rem,8vw,7rem)] sm:px-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="lg:sticky lg:top-24">
            <h2 id="how-title" className="font-title text-[clamp(1.75rem,2.4vw+1rem,2.625rem)]">
              The path of one knock
            </h2>
            <p className="mt-4 max-w-[40ch] text-[1.125rem] leading-[1.5] text-ink-soft">
              Each step shows the value it is using right now, read by your browser from ENS and the chain.
            </p>
            <a href="#live" className="mt-5 inline-block text-[0.9375rem] underline">
              See every ENS record
            </a>
          </div>
        </div>

        <ol className="lg:col-span-8">
          {steps.map((s, i) => {
            const last = i === steps.length - 1
            return (
              <li key={s.who} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-5">
                <div aria-hidden="true" className="flex flex-col items-center">
                  <span className="path-node grid size-9 shrink-0 place-items-center rounded-full bg-door text-paper">
                    <Icon name={s.icon} />
                  </span>
                  {!last && (
                    // The fee waits in the vault until the owner decides: that last stretch is dashed, with no coin.
                    <span
                      className={`path-seg relative my-1.5 w-0.5 flex-1 ${i === 3 ? 'bg-[repeating-linear-gradient(var(--color-stone)_0_4px,transparent_4px_8px)]' : 'bg-stone'}`}
                    >
                      <span
                        className={`path-fill absolute inset-0 ${i === 3 ? 'bg-[repeating-linear-gradient(var(--color-door)_0_4px,transparent_4px_8px)]' : 'bg-door'}`}
                      />
                      {i < 3 && <Coin />}
                    </span>
                  )}
                </div>
                <div className={`min-w-0 ${last ? '' : 'pb-12'}`}>
                  <p className="label pt-2">{s.who}</p>
                  <h3 className="font-title mt-1 text-[1.375rem]">{s.title}</h3>
                  <p className="mt-2 max-w-[60ch] text-ink-soft">{s.body}</p>
                  {last && <Fork name={name} />}
                  {s.live}
                  <p className="label mt-3 flex flex-wrap gap-x-4 gap-y-1">
                    {s.std.map(([label, href]) =>
                      href ? (
                        <a key={label} href={href} target="_blank" rel="noreferrer" className="underline">
                          {label}
                        </a>
                      ) : (
                        <span key={label}>{label}</span>
                      ),
                    )}
                  </p>
                </div>
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}

// The two ways out of the vault, and what happens if neither is taken.
function Fork({ name }: { name: string }) {
  const who = name || 'the owner'
  return (
    <>
      <ul className="sheet mt-5 grid sm:grid-cols-2 sm:gap-x-8 sm:[&>*+*]:border-t-0">
        <li className="py-4">
          <p className="flex items-center gap-2 font-semibold">
            <Icon name="nib" className="size-4 text-ink-soft" />
            <Icon name="nib" className="-ml-2.5 size-4 text-ink-soft" />
            Reply, 2 signatures
          </p>
          <p className="mt-1 text-[0.9375rem] text-ink-soft">The refund is cancelled and the fee is paid to {who}.</p>
        </li>
        <li className="py-4">
          <p className="flex items-center gap-2 font-semibold">
            <Icon name="nib" className="size-4 text-ink-soft" />
            Ignore, 1 signature
          </p>
          <p className="mt-1 text-[0.9375rem] text-ink-soft">
            The refund goes back to the sender now, without waiting for the time lock.
          </p>
        </li>
      </ul>
      <p className="mt-3 flex gap-2 text-[0.9375rem] text-ink-soft">
        <Icon name="hourglass" className="mt-0.5 size-4 shrink-0" />
        <span>
          If {who} does neither, the fee stays in the vault with the refund filed. After the time lock the refund can be
          approved, but it never pays out by itself.
        </span>
      </p>
    </>
  )
}

// The fee, in brass, riding the line between two steps.
const Coin = () => (
  <svg viewBox="0 0 22 22" className="path-coin absolute left-1/2 size-[22px] -translate-x-1/2" aria-hidden="true">
    <defs>
      <linearGradient id="coin" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#e2c27a" />
        <stop offset="1" stopColor="#9c7428" />
      </linearGradient>
    </defs>
    <circle cx="11" cy="11" r="10" fill="url(#coin)" stroke="#7a5a1c" strokeWidth="1" />
    <circle cx="11" cy="11" r="6" fill="none" stroke="#3d2c0c" strokeOpacity=".35" strokeWidth="1" />
  </svg>
)

const Bar = () => <span className="inline-block h-3 w-24 max-w-full animate-pulse rounded-[2px] bg-ink/10" />
