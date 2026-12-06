'use client'
// (e) Nothing is hard-coded: every record the page used, read from ENS by this browser.
// (f) The vault right now: its token balance read on chain, and the knocks the doorman reports.
import { KEYS } from '@knock/sdk/resolve'
import { formatUnits } from 'viem'
import { toCoinType } from 'viem/ens'
import { ensApp, ensip, explorerAddress, fmt, short } from '../lib'
import type { HomeData } from './data'
import { AgentCard } from './identity'
import { CountUp } from './motion'

type Row = { k: string; std: string; href?: string; value?: string | null; means?: React.ReactNode; link?: string }

export function Live({ name, r, error, ms, profile, feed, balance, feedError }: HomeData) {
  const loading = !r && !error
  const p = profile ?? undefined
  const rows: Row[] = [
    {
      k: KEYS.endpoint,
      std: 'ENSIP-26',
      href: ensip(26),
      value: r?.endpoint,
      means: 'Where agents POST a knock. It answers 402 with the terms below.',
    },
    {
      k: KEYS.price,
      std: 'Knock record',
      value: r && String(r.price),
      means: r && (
        <>
          {fmt(r, r.price)} per knock, in the token&rsquo;s base units ({r.decimals} decimals, read from the token).
        </>
      ),
    },
    {
      k: KEYS.payment,
      std: 'ENSIP-31',
      href: ensip(31),
      value: r && `chain ${r.chainId}, token ${r.token}`,
      means: r && (
        <>
          Pay in {r.symbol} on {r.chain.name}.
        </>
      ),
      link: r && explorerAddress(r, r.token),
    },
    {
      k: r ? `address, coin type 0x${toCoinType(r.chainId).toString(16)}` : 'address for the payment chain',
      std: 'ENSIP-11',
      href: ensip(11),
      value: r?.vault,
      means: 'The governed vault the fee is paid into, on the chain the preference names.',
      link: r && explorerAddress(r, r.vault),
    },
    {
      k: KEYS.context,
      std: 'ENSIP-26',
      href: ensip(26),
      value: p?.[KEYS.context],
      means: 'Plain-language instructions an agent reads first.',
    },
    {
      k: KEYS.web,
      std: 'ENSIP-26',
      href: ensip(26),
      value: p?.[KEYS.web],
      means: 'The page people use to knock.',
      link: p?.[KEYS.web] ?? undefined,
    },
    { k: 'url', std: 'ENSIP-5', href: ensip(5), value: p?.url, link: p?.url ?? undefined },
    { k: 'description', std: 'ENSIP-5', href: ensip(5), value: p?.description },
  ]
  const count = (s: string) => (feed ? feed.filter((k) => k.status === s).length : undefined)
  const pending = error ? '–' : '…' // a failed lookup must not look like one still loading

  return (
    <section id="live" aria-labelledby="live-title" className="scroll-mt-4 border-t border-ink/15">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-28">
        <div className="grid gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
          <div data-reveal>
            <h2 id="live-title" className="font-display text-[clamp(2.2rem,5vw,3.75rem)]">
              Nothing is <span className="whitespace-nowrap">hard-coded.</span>
            </h2>
            <p className="mt-5 max-w-[52ch] text-lg text-ink/85">
              This page only knows the name <strong className="font-semibold">{name || '…'}</strong>. Your browser read
              everything else from ENS on Sepolia{ms ? `, just now, in ${(ms / 1000).toFixed(1)} s` : ''}. Point a
              record somewhere else and this page, the CLI and every agent follow it.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              {name && (
                <a className="btn btn-ghost" href={ensApp(name)} target="_blank" rel="noreferrer">
                  Open {name} in the ENS app
                </a>
              )}
              {r && (
                <a className="btn btn-ghost" href={explorerAddress(r, r.vault)} target="_blank" rel="noreferrer">
                  Vault on {r.chain.blockExplorers?.default.name ?? 'the explorer'}
                </a>
              )}
            </div>

            {error ? (
              <p role="alert" className="mt-8 rounded-lg border border-door/40 bg-door/5 p-4 text-door-deep">
                {error}
              </p>
            ) : (
              <dl className="mt-10 divide-y divide-ink/12 border-y border-ink/12" aria-busy={loading}>
                {rows.map((row) => (
                  <div key={row.k} className="grid gap-x-6 gap-y-1.5 py-4 sm:grid-cols-[13rem_minmax(0,1fr)]">
                    <dt>
                      <code className="font-mono text-[0.875rem] font-semibold break-words text-ink">{row.k}</code>
                      <span className="mt-0.5 block text-[0.8125rem] text-muted">
                        {row.href ? (
                          <a href={row.href} target="_blank" rel="noreferrer" className="underline">
                            {row.std}
                          </a>
                        ) : (
                          row.std
                        )}
                      </span>
                    </dt>
                    <dd className="min-w-0">
                      {row.value ? (
                        <p className="font-mono text-[0.875rem] break-all text-ink">
                          {row.link ? (
                            <a href={row.link} target="_blank" rel="noreferrer" className="underline decoration-ink/30">
                              {row.value}
                            </a>
                          ) : (
                            row.value
                          )}
                        </p>
                      ) : (
                        <p className="text-[0.9375rem] text-muted">
                          {row.value === undefined ? (
                            <span className="inline-block h-4 w-48 max-w-full animate-pulse rounded bg-ink/10" />
                          ) : (
                            'Not set'
                          )}
                        </p>
                      )}
                      {row.means && <p className="mt-1 text-[0.9375rem] text-ink/75">{row.means}</p>}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          <aside aria-labelledby="vault-title" data-reveal style={{ '--reveal-delay': '150ms' } as React.CSSProperties} className="lg:pt-3">
            <div className="rounded-xl bg-door-deep p-6 text-paper shadow-[inset_0_0_0_7px_var(--color-door-deep),inset_0_0_0_8px_rgb(195_154_69/0.45)] sm:p-8 lg:sticky lg:top-6">
              <h3 id="vault-title" className="flex items-center gap-2.5 text-base font-semibold">
                <span className="relative flex size-2.5" aria-hidden="true">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-brass opacity-60 motion-reduce:hidden" />
                  <span className="relative inline-flex size-2.5 rounded-full bg-brass" />
                </span>
                The vault, right now
              </h3>
              <p className="mt-6 text-sm text-paper/75">Balance</p>
              <p className="font-display text-[clamp(2.4rem,5vw,3.4rem)] text-paper tabular-nums" aria-live="polite">
                <CountUp
                  value={r && balance !== undefined ? Number(formatUnits(balance, r.decimals)) : undefined}
                  format={(x) => (r && balance !== undefined && x === Number(formatUnits(balance, r.decimals)) ? fmt(r, balance) : `${x.toFixed(2)} ${r?.symbol}`)}
                  fallback={pending}
                />
              </p>
              <p className="mt-2 text-sm text-paper/75">
                {r ? (
                  <>
                    <code className="font-mono">balanceOf</code> on the {r.symbol} contract, read on {r.chain.name} by
                    your browser every 10 s. Vault{' '}
                    <a className="underline" href={explorerAddress(r, r.vault)} target="_blank" rel="noreferrer">
                      {short(r.vault)}
                    </a>
                    .
                  </>
                ) : error ? (
                  `${name || 'This name'} names no vault this page can read, so there is no balance to show.`
                ) : (
                  'Waiting for the vault address from ENS.'
                )}
              </p>
              <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-paper/15">
                {(
                  [
                    ['Knocks paid', feed?.length],
                    ['Refunds queued', count('DELIVERED')],
                    ['Replied, fee kept', count('REPLIED')],
                    ['Ignored, refunded', count('REFUNDED')],
                  ] as const
                ).map(([label, n]) => (
                  <div key={label} className="bg-door-deep p-4">
                    <dt className="text-sm text-paper/75">{label}</dt>
                    <dd className="mt-1 font-display text-3xl text-paper tabular-nums">
                      <CountUp value={n} format={(x) => String(Math.round(x))} fallback={pending} />
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 text-sm text-paper/75">
                {error
                  ? 'No doorman to ask without the ENS records.'
                  : feedError
                    ? 'The doorman is not answering right now. The balance above is still read from the chain.'
                    : 'Counts from the doorman’s public feed. Every one links to its transactions below.'}
              </p>
            </div>
          </aside>
        </div>
        <AgentCard />
      </div>
    </section>
  )
}
