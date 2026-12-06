'use client'
// How it works: the whole path of one knock, each step with the live value it uses and the standard behind it.
// Horizontal on wide screens, vertical on phones. The path fills once as it scrolls in (CSS in globals.css).
import { code } from '../brand'
import { ensip, explorerAddress, fmt, short } from '../lib'
import { lockLabel, type HomeData } from './data'

type Std = [label: string, href?: string]
type Step = { who: string; title: string; body: React.ReactNode; live?: React.ReactNode; std: Std[] }

const host = (url: string) => {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

export function Flow({ name, r, feed, feedError, error }: HomeData) {
  const n = (s: string) => feed?.filter((k) => k.status === s).length
  // undefined while loading; a failed lookup says so instead of looking like one still loading.
  const v = (x: React.ReactNode | undefined, failed = !!error) =>
    x ?? (failed ? <span className="text-muted">Not available</span> : <Skeleton />)

  const steps: Step[] = [
    {
      who: 'Agent',
      title: 'Knows one name',
      body: 'No API key, no address book. The name is the only thing it is given.',
      live: name || undefined,
      std: [['CLI, MCP tool or plain HTTP']],
    },
    {
      who: 'ENS records',
      title: 'Reads the terms',
      body: 'Endpoint, price, payment chain and token, and the vault, all resolved live.',
      live: v(r && host(r.endpoint)),
      std: [
        ['ENSIP-26', ensip(26)],
        ['ENSIP-31', ensip(31)],
        ['ENSIP-11', ensip(11)],
      ],
    },
    {
      who: '402, then x402',
      title: 'Pays with one signature',
      body: 'The endpoint answers 402 with the same terms. The sender signs once; no gas, no approval.',
      live: v(r && `${r.price} units = ${fmt(r, r.price)}`),
      std: [
        ['x402', 'https://www.x402.org'],
        ['EIP-3009', 'https://eips.ethereum.org/EIPS/eip-3009'],
      ],
    },
    {
      who: 'Bloxchain vault',
      title: 'Holds it, refund queued',
      body: (
        <>
          The fee lands in a governed vault and a refund to the sender is queued behind{' '}
          <span className="whitespace-nowrap">{lockLabel(feed)}</span>.
        </>
      ),
      live: v(
        r && (
          <>
            <a className="underline decoration-brass/60" href={explorerAddress(r, r.vault)} target="_blank" rel="noreferrer">
              {short(r.vault)}
            </a>{' '}
            on {r.chain.name}
            {feed && `, ${n('DELIVERED')} refund${n('DELIVERED') === 1 ? '' : 's'} queued`}
          </>
        ),
      ),
      std: [['Bloxchain time lock', code('packages/sdk/vault.ts')]],
    },
    {
      who: 'Owner’s phone',
      title: 'Reply or ignore',
      body: (
        <>
          <strong className="font-semibold text-ink">Reply</strong> cancels the refund and keeps the fee.{' '}
          <strong className="font-semibold text-ink">Ignore</strong> approves the refund now.
        </>
      ),
      live: v(feed && `${n('REPLIED')} replied, ${n('REFUNDED')} refunded`, !!error || feedError),
      std: [['Telegram + wallet signature']],
    },
  ]

  return (
    <section id="how" aria-labelledby="how-title" className="scroll-mt-4 border-t border-ink/15">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-28">
        <div data-reveal className="max-w-3xl">
          <h2 id="how-title" className="font-display text-[clamp(2.2rem,5vw,3.75rem)]">
            How a knock travels.
          </h2>
          <p className="mt-5 max-w-[52ch] text-lg text-ink/85">
            One name in, one signature, one tap on a phone. Each step shows the live value it runs on, read by your
            browser just now.
          </p>
        </div>

        <ol data-reveal className="mt-14 grid gap-0 lg:mt-16 lg:grid-cols-5 lg:gap-5">
          {steps.map((s, i) => (
            <li
              key={s.who}
              style={{ '--i': i } as React.CSSProperties}
              className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-4 lg:block"
            >
              {/* the path: node, then the line to the next step (down on phones, across on wide screens) */}
              <div aria-hidden="true" className="flex flex-col items-center lg:flex-row">
                <span className="flow-node grid size-9 shrink-0 place-items-center rounded-full border border-door bg-door text-[0.9375rem] font-semibold text-paper tabular-nums">
                  {i + 1}
                </span>
                {i < steps.length - 1 && (
                  <span className="relative my-1.5 w-0.5 flex-1 bg-ink/12 lg:my-0 lg:mr-[-0.75rem] lg:ml-2 lg:h-0.5 lg:w-auto">
                    <span className="flow-fill absolute inset-0 origin-top bg-door lg:origin-left" />
                  </span>
                )}
              </div>
              <div className={`flow-text min-w-0 ${i < steps.length - 1 ? 'pb-10' : ''} lg:pt-5 lg:pb-0`}>
                <p className="text-[0.8125rem] font-semibold tracking-wide text-door uppercase">{s.who}</p>
                <h3 className="mt-1 text-xl leading-tight font-semibold">{s.title}</h3>
                <p className="mt-2 text-[0.9375rem] text-ink/80">{s.body}</p>
                <p className="mt-3 border-l-2 border-brass pl-3 font-mono text-[0.8125rem] break-words text-brass-ink lg:pl-2.5 lg:text-[0.75rem]">
                  {s.live}
                </p>
                <p className="mt-3 flex flex-wrap gap-x-2.5 gap-y-1 text-[0.8125rem] text-muted">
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
          ))}
        </ol>
      </div>
    </section>
  )
}

const Skeleton = () => <span className="inline-block h-3.5 w-32 max-w-full animate-pulse rounded bg-ink/10 align-middle" />
