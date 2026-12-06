'use client'
// ENS records: every record the page used, read from ENS by this browser, as one spec sheet (the payment records first,
// the registered-agent row, then the profile records on request). Beside it, the vault right now: its token balance
// read on chain and the knocks the doorman reports.
import { KEYS } from '@knock/sdk/resolve'
import { useState } from 'react'
import { formatUnits } from 'viem'
import { toCoinType } from 'viem/ens'
import { External } from '../brand'
import { ensApp, ensip, explorerAddress, fmt, short } from '../lib'
import type { HomeData } from './data'
import { AgentRow } from './identity'

type Row = { k: string; std: string; href?: string; value?: string | null; means?: React.ReactNode; link?: string }
const ROW = 'grid gap-x-6 gap-y-1.5 py-4 sm:grid-cols-[13rem_minmax(0,1fr)]'

export function Live({ name, r, error, ms, profile, feed, balance, feedError }: HomeData) {
  const [more, setMore] = useState(false)
  const loading = !r && !error
  const p = profile ?? undefined
  const pay: Row[] = [
    {
      k: KEYS.endpoint,
      std: 'ENSIP-26',
      href: ensip(26),
      value: r?.endpoint,
      means: 'Where a knock is sent. It answers HTTP 402 with the terms below.',
    },
    {
      k: KEYS.price,
      std: 'Custom text record',
      value: r && String(r.price),
      means: r && (
        <>
          {fmt(r, r.price)} per knock, in the token&rsquo;s smallest units ({r.decimals} decimals, read from the token).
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
      means: 'The vault the fee is paid into, on the chain the preference names.',
      link: r && explorerAddress(r, r.vault),
    },
  ]
  const extra: Row[] = [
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
  const none = error || feedError ? '–' : undefined // a failed lookup must not look like one still loading

  return (
    <section id="live" aria-labelledby="live-title" className="scroll-mt-16 bg-paper-deep">
      <div className="mx-auto max-w-6xl px-5 py-[clamp(3.5rem,7vw,6rem)] sm:px-8">
        <div className="grid gap-x-12 gap-y-6 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-7">
            <h2 id="live-title" className="font-title text-[clamp(1.75rem,2.4vw+1rem,2.625rem)]">
              ENS records{name ? ` for ${name}` : ''}
            </h2>
            <p className="mt-4 max-w-[58ch] text-[1.125rem] leading-[1.5] text-ink-soft">
              The site is set up with one value, the name {name || '…'}. Your browser read everything below from ENS on
              Sepolia. Change a record, and the site, the CLI and the MCP tool use the new value on their next lookup.
            </p>
          </div>
          <div className="flex flex-col gap-3 lg:col-span-5 lg:items-end">
            {ms !== undefined && (
              <p className="readout">
                <span className="text-muted">resolved</span>
                {name}
                <span className="font-sans font-data">in {(ms / 1000).toFixed(1)} s</span>
              </p>
            )}
            <p className="flex flex-wrap gap-x-5 gap-y-1 text-[0.9375rem]">
              {name && (
                <a href={ensApp(name)} target="_blank" rel="noreferrer" className="underline">
                  {name} in the ENS app
                  <External />
                </a>
              )}
              {r && (
                <a href={explorerAddress(r, r.vault)} target="_blank" rel="noreferrer" className="underline">
                  Vault on {r.chain.blockExplorers?.default.name ?? 'the explorer'}
                  <External />
                </a>
              )}
            </p>
          </div>
        </div>

        <div className="mt-10 grid gap-x-12 gap-y-10 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-8">
            {error ? (
              <p role="alert" className="sheet py-5 break-words text-door-deep">
                Can&rsquo;t read {name || 'this name'}&rsquo;s records right now. {error.split('\n')[0]} Reload the page
                to try again.
              </p>
            ) : (
              <>
                <dl className="sheet" aria-busy={loading}>
                  {pay.map((row) => (
                    <Record key={row.k} row={row} />
                  ))}
                  <AgentRow className={ROW} />
                  {more && extra.map((row) => <Record key={row.k} row={row} />)}
                </dl>
                <button
                  type="button"
                  className="btn btn-ghost mt-4 px-4 py-2"
                  aria-expanded={more}
                  onClick={() => setMore(!more)}
                >
                  {more ? 'Show fewer records' : `Show ${extra.length} more records`}
                </button>
              </>
            )}
          </div>

          <aside aria-labelledby="vault-title" className="lg:col-span-4">
            <div className="bg-hall rounded-[4px] p-6 text-paper sm:p-7 lg:sticky lg:top-24">
              <h3 id="vault-title" className="text-[0.9375rem] font-semibold text-paper/80">
                Held in the vault
              </h3>
              <p className="font-data mt-2 text-[clamp(2.5rem,3vw+1rem,3.5rem)] leading-none text-brass" aria-live="polite">
                {r && balance !== undefined ? (
                  <>
                    {formatUnits(balance, r.decimals)}{' '}
                    <span className="text-[0.42em] font-medium text-paper/70">{r.symbol}</span>
                  </>
                ) : error ? (
                  '–'
                ) : (
                  <span className="inline-block h-[0.8em] w-32 animate-pulse rounded-[2px] bg-paper/10" />
                )}
              </p>
              <p className="mt-3 text-[0.875rem] text-paper/70">
                {r ? (
                  <>
                    The vault&rsquo;s {r.symbol} balance, read on {r.chain.name} by your browser every 10 s. Vault{' '}
                    <a href={explorerAddress(r, r.vault)} target="_blank" rel="noreferrer" className="font-mono whitespace-nowrap underline">
                      {short(r.vault)}
                    </a>
                    .
                  </>
                ) : error ? (
                  'The vault address comes from ENS, and that lookup failed.'
                ) : (
                  'Waiting for the vault address from ENS.'
                )}
              </p>
              <dl className="mt-6 grid grid-cols-2 border-t border-paper/12">
                {(
                  [
                    ['Knocks paid', feed?.length],
                    ['Awaiting reply', count('DELIVERED')],
                    ['Replied, fee kept', count('REPLIED')],
                    ['Ignored, refunded', count('REFUNDED')],
                  ] as const
                ).map(([label, n], i) => (
                  <div key={label} className={`border-b border-paper/12 py-3 ${i % 2 ? 'pl-4' : 'border-r pr-4'}`}>
                    <dt className="text-[0.8125rem] text-paper/70">{label}</dt>
                    <dd className="font-data mt-0.5 text-[1.75rem] leading-tight">
                      {n ?? none ?? <span className="inline-block h-5 w-8 animate-pulse rounded-[2px] bg-paper/10" />}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 text-[0.875rem] text-paper/70">
                {error
                  ? 'No doorman to ask without the ENS records.'
                  : feedError
                    ? 'The doorman isn’t answering right now. The balance above is still read from the chain.'
                    : 'Counted from the doorman’s public feed. Each knock and its transactions are listed under Recent knocks.'}
              </p>
            </div>
          </aside>
        </div>
      </div>
    </section>
  )
}

function Record({ row }: { row: Row }) {
  return (
    <div className={ROW}>
      <dt>
        <code className="font-mono text-[0.8125rem] font-semibold break-words text-ink">{row.k}</code>
        <span className="label mt-1 block">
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
          <p className="font-mono text-[0.8125rem] break-all text-ink">
            {row.link ? (
              <a href={row.link} target="_blank" rel="noreferrer" className="underline">
                {row.value}
              </a>
            ) : (
              row.value
            )}
          </p>
        ) : (
          <p className="text-[0.9375rem] text-muted">
            {row.value === undefined ? (
              <span className="inline-block h-4 w-48 max-w-full animate-pulse rounded-[2px] bg-ink/10" />
            ) : (
              'not set'
            )}
          </p>
        )}
        {row.means && <p className="mt-1 text-[0.9375rem] text-ink-soft">{row.means}</p>}
      </dd>
    </div>
  )
}
