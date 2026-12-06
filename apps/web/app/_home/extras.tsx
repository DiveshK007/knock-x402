'use client'
// (i) Check any ENS name, (j) For agents, (k) Built with, (l) Replay of one real knock.
import { fromJson } from '@knock/sdk/json'
import { KEYS, encodeEvmAsset, ensClient, getEnsData, parsePaymentPreference } from '@knock/sdk/resolve'
import { useEffect, useState } from 'react'
import { getAddress, isAddress, isAddressEqual, type Address, type Hex } from 'viem'
import { normalize, toCoinType } from 'viem/ens'
import { PROOF, REPO, code } from '../brand'
import {
  apiOf,
  chainClient,
  defaultName,
  demoKnocks,
  ensApp,
  explorerTx,
  fmt,
  load,
  short,
  type Knock,
  type Resolved,
} from '../lib'
import { CopyButton } from '../ui'
import type { HomeData } from './data'

// (i) Check any ENS name record by record: what it has, what is missing, and what to set it to.
type Row = { key: string; ok: boolean; value?: React.ReactNode; set: React.ReactNode }
type Checked = { name: string; rows: Row[]; ready?: { price: string; chain: string; vault: string } }

export function AnyName({ r: given }: Partial<HomeData> = {}) {
  const [input, setInput] = useState('')
  const [state, setState] = useState<{ busy?: boolean; done?: Checked; error?: string; name?: string }>({})

  async function check(e: React.FormEvent) {
    e.preventDefault()
    let name = input.trim().toLowerCase()
    if (!name) return
    try {
      name = normalize(name)
    } catch {
      return setState({ name, error: `${name} is not a valid ENS name.` })
    }
    setState({ busy: true, name })
    try {
      const c = ensClient(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || undefined)
      const [endpoint, price, pref, ref] = await Promise.all([
        c.getEnsText({ name, key: KEYS.endpoint }).catch(() => null),
        c.getEnsText({ name, key: KEYS.price }).catch(() => null),
        getEnsData(c, name, KEYS.payment).catch(() => null),
        given ?? load(defaultName).catch(() => undefined), // reference values for "set to", read live
      ])
      let asset: { chainId?: number; token?: Address } | undefined
      let prefBad = false
      try {
        asset = pref ? parsePaymentPreference(pref).find((x) => x.token) : undefined
      } catch {
        prefBad = true
      }
      const chainId = asset?.chainId ?? ref?.chainId
      const [vault, up] = await Promise.all([
        chainId
          ? c.getEnsAddress({ name, coinType: toCoinType(chainId) }).then((a) => a && getAddress(a), () => null)
          : null,
        endpoint
          ? fetch(`${apiOf(endpoint)}/health`, { cache: 'no-store', signal: AbortSignal.timeout(70_000) }).then(
              (x) => x.ok,
              () => false,
            )
          : false,
      ])
      const priceOk = !!price && /^\d+$/.test(price) && BigInt(price) > 0n
      const sameToken = !!ref && !!asset?.token && isAddressEqual(asset.token, ref.token)
      const coinType = chainId ? String(toCoinType(chainId)) : '<payment chain>'
      const rows: Row[] = [
        {
          key: KEYS.endpoint,
          ok: !!endpoint && /^https?:\/\//.test(endpoint),
          value: endpoint,
          set: "Text record: your doorman's URL followed by /knock. Each name runs its own doorman.",
        },
        {
          key: KEYS.price,
          ok: priceOk,
          value: price && (priceOk && sameToken && ref ? `${price} = ${fmt(ref, price)}` : price),
          set: ref
            ? `Text record: the price in token base units. ${ref.name} uses ${ref.price} = ${fmt(ref, ref.price)}.`
            : 'Text record: the price in token base units.',
        },
        {
          key: KEYS.payment,
          ok: !!asset?.token,
          value: asset?.token
            ? `${ref && sameToken ? ref.symbol : short(asset.token)} on chain ${asset.chainId}`
            : prefBad
              ? 'set, but not a valid ENSIP-31 record'
              : pref
                ? 'set, but names no EVM token'
                : null,
          set: ref ? (
            <>
              Data record (ENSIP-31) naming the token and chain. For {ref.symbol} on {ref.chain.name}:{' '}
              <span className="font-mono break-all">{encodeEvmAsset(ref.chainId, ref.token)}</span>
            </>
          ) : (
            'Data record (ENSIP-31) naming the token and chain.'
          ),
        },
        {
          key: `address, coinType ${coinType}`,
          ok: !!vault,
          value: vault && short(vault),
          set: 'Address record (ENSIP-11) for the payment chain: your Bloxchain vault, where fees wait.',
        },
        {
          key: 'doorman answers',
          ok: up,
          value: endpoint ? (up ? `${apiOf(endpoint)}/health` : 'no answer') : 'no endpoint to ask',
          set: 'GET /health on the endpoint’s server. Free hosting can take a minute to wake; check again if it was asleep.',
        },
      ]
      const ready =
        rows.every((x) => x.ok) && ref && sameToken && price && vault
          ? { price: fmt(ref, price), chain: ref.chain.name, vault: short(vault) }
          : undefined
      setState({ name, done: { name, rows, ready } })
    } catch (err) {
      setState({ error: (err as Error).message.split('\n')[0], name })
    }
  }

  const d = state.done
  const passing = d?.rows.filter((x) => x.ok).length ?? 0
  return (
    <section id="any" aria-labelledby="any-title" className="scroll-mt-4 border-t border-ink/15">
      <div data-reveal className="mx-auto grid max-w-6xl gap-10 px-5 py-20 sm:px-8 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:py-24">
        <div>
          <h2 id="any-title" className="font-display text-[clamp(2rem,4vw,2.75rem)]">
            Check any ENS name
          </h2>
          <p className="mt-5 text-lg text-ink/85">
            A name can receive knocks when it has four records ({KEYS.endpoint}, {KEYS.price}, {KEYS.payment} and a
            vault address on the payment chain) and a doorman that answers. Type a name and your browser checks each
            one.
          </p>
        </div>
        <div className="min-w-0">
          <form onSubmit={check} className="flex flex-col gap-3 sm:flex-row">
            <label htmlFor="any-name" className="sr-only">
              ENS name
            </label>
            <input
              id="any-name"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="name.eth"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="field font-mono text-base"
            />
            <button className="btn btn-door shrink-0" disabled={state.busy || !input.trim()}>
              {state.busy ? 'Reading ENS…' : 'Check records'}
            </button>
          </form>
          {!state.name && defaultName && (
            <p className="mt-3 text-[0.9375rem] text-muted">
              Try{' '}
              <button type="button" className="font-mono text-ink underline" onClick={() => setInput(defaultName)}>
                {defaultName}
              </button>
              , or any name you own.
            </p>
          )}
          <div aria-live="polite" className="mt-5">
            {state.busy && <p className="text-[0.9375rem] text-muted">Reading {state.name}&rsquo;s records…</p>}
            {d && (
              <>
                <p className={`font-semibold ${d.ready ? 'text-moss' : ''}`}>
                  {d.ready
                    ? `${d.name} can receive knocks: ${d.ready.price} on ${d.ready.chain} into vault ${d.ready.vault}.`
                    : `${d.name} can't receive knocks yet: ${passing} of ${d.rows.length} checks pass.`}
                </p>
                <ul className="mt-3 divide-y divide-ink/12 border-y border-ink/12">
                  {d.rows.map((x) => (
                    <li key={x.key} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2 py-3">
                      <span
                        className={`mt-0.5 grid size-5 place-items-center rounded-full text-paper ${x.ok ? 'bg-moss' : 'bg-door'}`}
                      >
                        {x.ok ? <Tick /> : <Cross />}
                        <span className="sr-only">{x.ok ? 'Set: ' : 'Missing: '}</span>
                      </span>
                      <div className="min-w-0 text-[0.9375rem]">
                        <p className="font-mono text-[0.8125rem] font-semibold">{x.key}</p>
                        <p className="mt-0.5 font-mono text-[0.8125rem] break-all text-ink/80">
                          {x.value || <span className="font-sans text-muted">not set</span>}
                        </p>
                        {!x.ok && <p className="mt-1 text-ink/85">{x.set}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex flex-wrap gap-3">
                  {d.ready && (
                    <a className="btn btn-door px-4 py-2" href={`/?name=${encodeURIComponent(d.name)}#knock`}>
                      Send a knock to {d.name}
                    </a>
                  )}
                  <a className="btn btn-ghost px-4 py-2" href={ensApp(d.name)} target="_blank" rel="noreferrer">
                    {d.ready ? 'See its records' : 'Edit records in the ENS app'}
                  </a>
                </div>
                {!d.ready && (
                  <div className="mt-6 text-[0.9375rem]">
                    <h3 className="font-semibold">What it takes to receive knocks (about 30 minutes)</h3>
                    <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-ink/85">
                      <li>
                        Deploy a Bloxchain vault: <code className="font-mono text-[0.8125rem]">pnpm setup-vault</code>{' '}
                        (one deploy and two signatures).
                      </li>
                      <li>
                        Run your own doorman: <code className="font-mono text-[0.8125rem]">apps/doorman</code> with the
                        Dockerfile; Render&rsquo;s free tier works.
                      </li>
                      <li>
                        Create a Telegram bot for the owner&rsquo;s pings:{' '}
                        <code className="font-mono text-[0.8125rem]">pnpm telegram:setup</code>.
                      </li>
                      <li>
                        Set the four records in one transaction:{' '}
                        <code className="font-mono text-[0.8125rem]">pnpm set-records</code> (
                        <a className="underline" href={code('scripts/set-records.ts')}>
                          set-records.ts
                        </a>
                        ), or one by one in the ENS app.
                      </li>
                    </ol>
                    <p className="mt-2 text-muted">
                      Steps and settings:{' '}
                      <a className="underline" href={`${REPO}#readme`}>
                        README
                      </a>
                      .
                    </p>
                  </div>
                )}
              </>
            )}
            {state.error && state.name && (
              <p role="alert" className="rounded-lg border border-door/40 bg-door/5 p-4 break-words text-door-deep">
                Could not check {state.name}: {state.error}
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

const Tick = () => (
  <svg viewBox="0 0 12 12" className="size-3" aria-hidden="true">
    <path d="M2 6.5 5 9l5-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
)
const Cross = () => (
  <svg viewBox="0 0 12 12" className="size-2.5" aria-hidden="true">
    <path d="M3 3l6 6M9 3l-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
)

type Probe = { status: number; ms: number; terms?: Terms; raw?: unknown; error?: string }
type Terms = {
  scheme?: string
  network?: string
  amount?: string
  asset?: string
  payTo?: string
  maxTimeoutSeconds?: number
  extra?: { name?: string; version?: string }
}

// The unpaid request: the doorman answers 402 with a base64 PAYMENT-REQUIRED header (x402 v2).
export function useProbe(r?: Resolved) {
  const [probe, setProbe] = useState<Probe>()
  const [busy, setBusy] = useState(false)
  async function fire() {
    if (!r) return
    setBusy(true)
    const t0 = performance.now()
    try {
      const res = await fetch(r.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: PROBE_BODY,
      })
      const header = res.headers.get('payment-required')
      const raw = header ? JSON.parse(atob(header)) : undefined
      setProbe({ status: res.status, ms: Math.round(performance.now() - t0), terms: raw?.accepts?.[0], raw })
    } catch (e) {
      setProbe({ status: 0, ms: Math.round(performance.now() - t0), error: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }
  return { probe, busy, fire }
}
const PROBE_BODY = `{"from":"agent.eth","message":"Hello from my agent"}`

const TABS = ['CLI', 'MCP', 'HTTP', 'SDK'] as const

// (j) For agents: setup, one console with tabs, how to read the reply, and the unpaid request checked against ENS.
export function Agents({ name, r }: HomeData) {
  const n = name || 'name.eth'
  const endpoint = r?.endpoint ?? '<agent-endpoint[x402] of the name>'
  const api = r?.api ?? '<doorman>'
  const [tab, setTab] = useState<(typeof TABS)[number]>('CLI')
  const tabs: Record<(typeof TABS)[number], { code: string; note: React.ReactNode }> = {
    CLI: {
      code: `pnpm cli resolve ${n}   # the records it pays by\npnpm cli send ${n} "Hello from my agent"`,
      note: (
        <>
          Resolves {n} from ENS, pays{r ? ` ${fmt(r, r.price)}` : ''}, and prints the knock id and the transactions.
          With <code className="font-mono">UNISWAP_API_KEY</code> set, it first buys any missing {r?.symbol ?? 'USDC'}{' '}
          with ETH on Uniswap.
        </>
      ),
    },
    MCP: {
      code: `pnpm mcp:config   # prints the Claude Desktop entry\n\n# then the agent calls the one tool:\nknock({ name: "${n}", message: "Hello from my agent" })`,
      note: (
        <>
          One tool for Claude Desktop and any MCP client. <code className="font-mono">MCP_MAX_PRICE</code> (base units)
          caps what it may pay per knock.
        </>
      ),
    },
    HTTP: {
      code: `# 1. Ask without paying: 402 and the terms in the PAYMENT-REQUIRED header\ncurl -i -X POST ${endpoint} \\\n  -H 'content-type: application/json' \\\n  -d '${PROBE_BODY}'\n\n# 2. Pay: an x402 client signs the terms and sends the same request again\n#    -> 200 {"id":"<id>","status":"PAID"}\n\n# 3. Read the reply\ncurl ${api}/knocks/<id>`,
      note: (
        <>
          No SDK needed: any x402 v2 client can pay, for example <code className="font-mono">@x402/fetch</code>{' '}
          (<code className="font-mono">wrapFetchWithPayment</code> with the exact EVM scheme). Compare the 402 terms with
          the ENS records before signing, as the SDK does.
        </>
      ),
    },
    SDK: {
      code: `import { knock } from '@knock/sdk/knock'\nimport { privateKeyToAccount } from 'viem/accounts'\n\nconst account = privateKeyToAccount(process.env.SENDER_KEY)\nconst { id, paymentTx } = await knock(\n  '${n}',\n  { from: account.address, message: 'Hello from my agent' },\n  account,\n)`,
      note: (
        <>
          <code className="font-mono">knock()</code> reads the records, refuses terms that differ from them, signs once
          and returns the id. <code className="font-mono">resolveKnock()</code> alone returns the records.
        </>
      ),
    },
  }
  const { probe, busy, fire } = useProbe(r)
  const t = probe?.terms
  const same = (x?: string, y?: string) => !!x && !!y && isAddress(x) && isAddressEqual(x as Address, y as Address)
  // Every field of the 402 terms; the four that money depends on are checked against ENS.
  const rows: [string, string, boolean | undefined, string][] =
    r && t
      ? [
          ['scheme', String(t.scheme), undefined, 'Pay exactly this amount'],
          ['network', String(t.network), t.network === `eip155:${r.chainId}`, `${r.chain.name}, from payment-preference`],
          ['amount', String(t.amount), t.amount === String(r.price), `${fmt(r, r.price)}, from knock.price`],
          ['asset', String(t.asset), same(t.asset, r.token), `${r.symbol}, from payment-preference`],
          ['payTo', String(t.payTo), same(t.payTo, r.vault), 'The vault, from the address record for this chain'],
          [
            'maxTimeoutSeconds',
            String(t.maxTimeoutSeconds),
            undefined,
            t.maxTimeoutSeconds ? `A signature is valid for ${Math.round(t.maxTimeoutSeconds / 60)} minutes` : '',
          ],
          ['extra', `${t.extra?.name} v${t.extra?.version}`, undefined, "The token's signing domain (EIP-712)"],
        ]
      : []
  const checked = rows.filter((x) => x[2] !== undefined)
  const matched = checked.filter((x) => x[2]).length

  const onKey = (e: React.KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    const next = TABS[(TABS.indexOf(tab) + d + TABS.length) % TABS.length]
    setTab(next)
    document.getElementById(`tab-${next}`)?.focus()
  }

  return (
    <section id="agents" aria-labelledby="agents-title" className="scroll-mt-4 border-t border-ink/15">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 sm:px-8 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:py-24">
        <div data-reveal>
          <h2 id="agents-title" className="font-display text-[clamp(2rem,4vw,2.75rem)]">
            For agents
          </h2>
          <p className="mt-5 text-lg text-ink/85">
            Give your agent the name {n}. It reads the endpoint and price from ENS and pays with one signature, no gas.
            The examples use {n}&rsquo;s current records.
          </p>
          <h3 className="mt-8 font-semibold">Setup</h3>
          <p className="mt-1 text-[0.9375rem] text-ink/85">
            The SDK, CLI and MCP server live in the repository; they are not on npm. Clone it once:
          </p>
          <Code text={`git clone ${REPO}\ncd knock-x402 && pnpm install`} />
          <p className="mt-3 text-[0.9375rem] text-ink/85">
            Then give it a key that holds test {r?.symbol ?? 'USDC'}
            {r ? ` on ${r.chain.name}` : ''} (no ETH needed):
          </p>
          <Code text={`echo "SENDER_KEY=0x…" >> .env`} />
          <h3 className="mt-8 font-semibold">Read the reply</h3>
          <p className="mt-1 text-[0.9375rem] text-ink/85">
            The paid request returns an id. <code className="font-mono text-[0.875rem]">GET {api}/knocks/&lt;id&gt;</code>{' '}
            returns the status (DELIVERED while awaiting a reply, then REPLIED or REFUNDED) and the reply once the owner
            answers.
          </p>
          <p className="mt-6 text-[0.9375rem]">
            Full reference:{' '}
            <a className="underline" href="/docs">
              Docs
            </a>{' '}
            ·{' '}
            <a className="underline" href="/llms.txt">
              llms.txt
            </a>{' '}
            for agents that read the site first.
          </p>
        </div>

        <div data-reveal className="min-w-0">
          <div className="overflow-hidden rounded-[6px] bg-ink text-paper">
            <div className="flex items-center justify-between gap-3 border-b border-paper/12 pr-3">
              <div role="tablist" aria-label="Ways to knock from code" className="flex" onKeyDown={onKey}>
                {TABS.map((x) => (
                  <button
                    key={x}
                    id={`tab-${x}`}
                    type="button"
                    role="tab"
                    aria-selected={tab === x}
                    aria-controls="agents-panel"
                    tabIndex={tab === x ? 0 : -1}
                    onClick={() => setTab(x)}
                    className={`border-b-2 px-4 py-3 font-mono text-[0.875rem] font-semibold focus-visible:-outline-offset-4 ${
                      tab === x ? 'border-brass text-paper' : 'border-transparent text-paper/65 hover:text-paper'
                    }`}
                  >
                    {x}
                  </button>
                ))}
              </div>
              <div className="flex min-w-[5.5rem] justify-end">
                <CopyButton text={tabs[tab].code.replace(/ \\\n\s+/g, ' ')} />
              </div>
            </div>
            <div id="agents-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} tabIndex={0} className="p-4 sm:p-5">
              <pre className="overflow-x-auto font-mono text-[0.8125rem] leading-relaxed whitespace-pre-wrap text-[#f3e3bf] [overflow-wrap:anywhere]">
                <code>{tabs[tab].code}</code>
              </pre>
              <p className="mt-4 border-t border-paper/12 pt-3 text-[0.875rem] text-paper/75">{tabs[tab].note}</p>
            </div>
          </div>

          <div id="probe" className="panel mt-6 scroll-mt-24 p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h3 className="text-lg font-semibold">Try the endpoint without paying</h3>
                <p className="mt-1 max-w-[56ch] text-[0.9375rem] text-ink/80">
                  Sends step 1 of the HTTP example from your browser, with no payment. The endpoint answers 402 with its
                  terms, and the table compares each one with {n}&rsquo;s ENS records. Nothing is charged.
                </p>
              </div>
              <button type="button" onClick={fire} disabled={!r || busy} className="btn btn-ghost shrink-0">
                {busy ? 'Sending…' : 'Send without paying'}
              </button>
            </div>
            <div aria-live="polite">
              {probe && (
                <div className="mt-5 border-t border-ink/12 pt-4">
                  <p className="text-[0.9375rem]">
                    {probe.error ? (
                      <span className="text-door-deep">
                        No answer after {probe.ms} ms: {probe.error}. The doorman may be waking up (free hosting
                        sleeps when idle); try again in a minute.
                      </span>
                    ) : (
                      <>
                        <span className="font-mono font-semibold">HTTP {probe.status}</span>{' '}
                        {probe.status === 402 ? 'Payment Required' : '(expected 402)'} · {probe.ms} ms
                        {checked.length > 0 && (
                          <strong className={`ml-2 font-semibold ${matched === checked.length ? 'text-moss' : 'text-door-deep'}`}>
                            {matched} of {checked.length} terms match ENS
                          </strong>
                        )}
                      </>
                    )}
                  </p>
                  {rows.length > 0 && (
                    <table className="mt-3 w-full text-left text-[0.875rem]">
                      <caption className="sr-only">Payment terms from the 402, compared with the ENS records</caption>
                      <thead className="text-muted">
                        <tr>
                          <th scope="col" className="py-1.5 pr-3 font-normal">
                            Term
                          </th>
                          <th scope="col" className="py-1.5 pr-3 font-normal">
                            Value<span className="sm:hidden"> and meaning</span>
                          </th>
                          <th scope="col" className="hidden py-1.5 font-normal sm:table-cell">
                            Meaning
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(([field, value, ok, means]) => {
                          const meaning = (
                            <>
                              {ok !== undefined && (
                                <span className={`font-semibold ${ok ? 'text-moss' : 'text-door-deep'}`}>
                                  {ok ? 'Matches' : 'Does not match'}:{' '}
                                </span>
                              )}
                              {means}
                            </>
                          )
                          return (
                            <tr key={field} className="border-t border-ink/10 align-top">
                              <th scope="row" className="py-2 pr-3 font-mono font-normal [overflow-wrap:anywhere]">
                                {field}
                              </th>
                              <td className="py-2 pr-3">
                                <span className="font-mono break-all">{value}</span>
                                <span className="mt-1 block sm:hidden">{meaning}</span>
                              </td>
                              <td className="hidden py-2 sm:table-cell">{meaning}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  )}
                  {probe.raw !== undefined && (
                    <details className="mt-3 text-[0.875rem]">
                      <summary className="cursor-pointer text-muted">Raw PAYMENT-REQUIRED header, decoded</summary>
                      <pre className="mt-2 overflow-x-auto rounded bg-ink/5 p-3 font-mono text-[0.75rem] leading-relaxed">
                        {JSON.stringify(probe.raw, null, 2)}
                      </pre>
                    </details>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

// A short copyable command on paper.
function Code({ text }: { text: string }) {
  return (
    <div className="mt-2 flex items-start justify-between gap-3 rounded-[4px] bg-ink px-3 py-2.5 text-paper">
      <pre className="min-w-0 overflow-x-auto font-mono text-[0.8125rem] leading-relaxed whitespace-pre-wrap text-[#f3e3bf] [overflow-wrap:anywhere]">
        <code>{text}</code>
      </pre>
      <CopyButton text={text} />
    </div>
  )
}

// (k) One line per sponsor technology, each with the code that uses it.
export function BuiltWith({ name }: HomeData) {
  const rows = [
    {
      what: 'ENS',
      line: `The name is the only input. ${name || 'The name'} publishes its endpoint (ENSIP-26), price, payment chain and token (ENSIP-31) and vault (ENSIP-11); every client reads them live through the Universal Resolver.`,
      links: [
        ['packages/sdk/resolve.ts', 'resolve.ts'],
        ['scripts/set-records.ts', 'set-records.ts'],
      ],
    },
    {
      what: 'x402',
      line: 'The doorman answers 402 with terms built from its own ENS records. The sender signs one EIP-3009 authorization and the public facilitator settles it, so the sender pays no gas.',
      links: [
        ['apps/doorman/app.ts', 'app.ts'],
        ['packages/sdk/knock.ts', 'knock.ts'],
      ],
    },
    {
      what: 'Bloxchain (ParticleCS)',
      line: 'The fee lands in a governed BasicAccount. The doorman may only queue a time-locked refund; only the owner’s signatures approve, cancel or release, and the doorman paying itself reverts on chain.',
      links: [
        ['packages/sdk/vault.ts', 'vault.ts'],
        ['apps/doorman/approve.ts', 'approve.ts'],
        ['scripts/negative-test.ts', 'negative-test.ts'],
      ],
    },
    {
      what: 'Uniswap',
      line: 'A sender with no USDC buys exactly the missing amount with ETH through the Uniswap API, then pays. Wired into the CLI.',
      links: [
        ['packages/sdk/swap.ts', 'swap.ts'],
        ['packages/cli/index.ts', 'cli/index.ts'],
      ],
    },
  ]
  return (
    <section id="built" aria-labelledby="built-title" className="scroll-mt-4">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-28">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <h2 id="built-title" className="font-display text-[clamp(2rem,4.4vw,3.25rem)]">
            Built with
          </h2>
          <a className="btn btn-ghost self-start sm:self-auto" href={PROOF}>
            All transactions: docs/proof.md
          </a>
        </div>
        <dl data-reveal className="mt-10 divide-y divide-ink/12 border-y border-ink/12">
          {rows.map((x) => (
            <div key={x.what} className="grid gap-x-10 gap-y-2 py-6 md:grid-cols-[14rem_minmax(0,1fr)_auto]">
              <dt className="font-display text-2xl">{x.what}</dt>
              <dd className="max-w-[62ch] text-ink/85">{x.line}</dd>
              <dd className="flex flex-wrap gap-x-4 gap-y-1 text-[0.9375rem] md:flex-col md:items-end">
                {x.links.map(([path, label]) => (
                  <a key={path} className="font-mono text-[0.8125rem] underline" href={code(path)}>
                    {label}
                  </a>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

// (l) One real knock, start to finish: the builder's own demo knock (NEXT_PUBLIC_DEMO_KNOCKS), replayed from the
// doorman's record and the block times of its transactions. Hidden when the variable is unset.
type Beat = { label: string; at?: number; tx?: string; clock: 'block' | 'doorman' }

const dur = (s: number) =>
  s < 10
    ? `${s.toFixed(1)} s`
    : s < 90
      ? `${Math.round(s)} s`
      : s < 5400
        ? `${Math.round(s / 60)} min`
        : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`

export function Replay({ r }: HomeData) {
  const demo = demoKnocks()
  const id = demo.replied ?? demo.refunded
  const [k, setK] = useState<Knock>()
  const [beats, setBeats] = useState<Beat[]>()
  const [failed, setFailed] = useState(false)
  const [shown, setShown] = useState(Infinity) // how many beats are visible; Play counts up from 0
  const [motion, setMotion] = useState(false)

  useEffect(() => setMotion(!matchMedia('(prefers-reduced-motion: reduce)').matches), [])
  useEffect(() => {
    if (!r || !id) return
    let gone = false
    ;(async () => {
      const res = await fetch(`${r.api}/knocks/${encodeURIComponent(id)}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const v = fromJson<Knock>(await res.text())
      if (gone) return
      setK(v)
      const pc = chainClient(r.chain)
      // Block time of each transaction; a failed read leaves that beat without a time instead of guessing one.
      const when = (hash: string | null) =>
        hash
          ? pc
              .getTransactionReceipt({ hash: hash as Hex })
              .then((x) => pc.getBlock({ blockNumber: x.blockNumber }))
              .then((b) => Number(b.timestamp) * 1000, () => undefined)
          : Promise.resolve(undefined)
      const [paid, filed, ...acts] = await Promise.all([
        when(v.paymentTx),
        when(v.refundRequestTx),
        ...v.actionTxs.map(when),
      ])
      const actNames = v.status === 'REFUNDED' ? ['Ignore: refund sent'] : ['Reply: refund cancelled', 'Fee released to the owner']
      if (gone) return
      setBeats([
        { label: `Paid ${fmt(r, v.amount)}`, at: paid, tx: v.paymentTx ?? undefined, clock: 'block' },
        { label: `Refund filed #${v.refundTxId}`, at: filed, tx: v.refundRequestTx ?? undefined, clock: 'block' },
        { label: `${r.name} notified on Telegram`, at: v.notifiedAt ?? undefined, clock: 'doorman' },
        ...v.actionTxs.map((tx, i): Beat => ({ label: actNames[i] ?? `Owner tx ${i + 1}`, at: acts[i], tx, clock: 'block' })),
      ])
    })().catch(() => gone || setFailed(true))
    return () => {
      gone = true
    }
  }, [r, id])

  useEffect(() => {
    if (!beats || shown >= beats.length) return
    const t = setTimeout(() => setShown((n) => n + 1), 600)
    return () => clearTimeout(t)
  }, [shown, beats])

  if (!id) return null
  const t0 = beats?.[0]?.at ?? k?.createdAt
  const status = k?.status === 'REPLIED' ? 'replied' : 'refunded'
  return (
    <section id="replay" aria-labelledby="replay-title" className="scroll-mt-4 border-t border-ink/15">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-24">
        <h2 id="replay-title" className="font-display text-[clamp(2rem,4vw,2.75rem)]">
          One real knock, start to finish
        </h2>
        <p className="mt-5 max-w-[62ch] text-lg text-ink/85">
          {k && r
            ? `A knock from ${k.senderEns ?? short(k.sender)} to ${r.name}, who ${status === 'replied' ? 'replied' : 'tapped Ignore'}. Rebuilt from the doorman's record and the block time of each transaction. Play shows the steps in order, faster than they happened; the times are the real ones.`
            : 'Rebuilt from the doorman’s record and the block time of each transaction.'}
        </p>
        {failed && !beats && (
          <p role="status" className="mt-6 rounded-lg border border-ink/15 p-4 text-[0.9375rem]">
            Could not load this knock right now. The doorman runs on free hosting that sleeps when idle; reload in a
            minute.
          </p>
        )}
        {!failed && !beats && (
          <div className="mt-8 grid gap-3" aria-busy="true" aria-label="Loading the knock">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-12 rounded bg-ink/6 motion-safe:animate-pulse" />
            ))}
          </div>
        )}
        {k && r && beats && (
          <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)] lg:items-start">
            <figure className="panel p-5">
              <figcaption className="text-[0.875rem] text-muted">
                From {k.senderEns ? <strong className="font-semibold text-moss">{k.senderEns} (verified)</strong> : short(k.sender)}
              </figcaption>
              <p className="mt-2 text-lg break-words whitespace-pre-wrap">{k.message}</p>
            </figure>

            <div>
              {motion && (
                <button
                  type="button"
                  className="btn btn-ghost mb-4 px-4 py-2"
                  onClick={() => setShown(0)}
                  disabled={shown < beats.length}
                >
                  {shown < beats.length ? 'Playing…' : 'Play'}
                </button>
              )}
              <ol className="border-l-2 border-ink/15" aria-live="polite">
                {beats.map((b, i) => (
                  <li
                    key={i}
                    className={`relative pb-5 pl-5 transition-[opacity,translate] duration-500 last:pb-0 ${i < shown ? 'opacity-100' : 'translate-y-1 opacity-0'}`}
                    aria-hidden={i >= shown}
                  >
                    <span aria-hidden="true" className="absolute top-1.5 -left-[0.4375rem] size-3 rounded-full border-2 border-paper bg-moss" />
                    <p className="font-semibold">{b.label}</p>
                    <p className="text-[0.875rem] text-muted tabular-nums">
                      {b.at === undefined || t0 === undefined
                        ? 'time unavailable'
                        : i === 0
                          ? `0 s · ${new Date(b.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`
                          : `+${dur(Math.max(0, (b.at - t0) / 1000))}${b.clock === 'doorman' ? " (doorman's clock)" : ''}`}
                      {b.tx && (
                        <>
                          {' · '}
                          <a className="underline" href={explorerTx(r, b.tx)} target="_blank" rel="noreferrer">
                            Transaction
                          </a>
                        </>
                      )}
                    </p>
                  </li>
                ))}
              </ol>
            </div>

            {k.status === 'REPLIED' && k.reply ? (
              <figure className={`rounded-lg border-l-4 border-door bg-white/70 p-5 transition-opacity duration-500 ${shown >= beats.length ? 'opacity-100' : 'opacity-0'}`}>
                <figcaption className="text-[0.875rem] font-semibold text-door">{r.name} replied</figcaption>
                <blockquote className="mt-2 text-lg break-words whitespace-pre-wrap">{k.reply}</blockquote>
              </figure>
            ) : (
              <p className={`text-[0.9375rem] text-ink/85 transition-opacity duration-500 ${shown >= beats.length ? 'opacity-100' : 'opacity-0'}`}>
                {r.name} tapped Ignore: the {fmt(r, k.amount)} went back to {short(k.sender)}.
              </p>
            )}
          </div>
        )}
        {k && r && (
          <p className="mt-8 flex flex-wrap gap-3">
            <a className="btn btn-door px-4 py-2" href={`/k/${id}`}>
              Open its status page
            </a>
            {k.paymentTx && (
              <a className="btn btn-ghost px-4 py-2" href={explorerTx(r, k.paymentTx)} target="_blank" rel="noreferrer">
                Payment on {r.chain.blockExplorers?.default.name ?? 'the explorer'}
              </a>
            )}
          </p>
        )}
      </div>
    </section>
  )
}
