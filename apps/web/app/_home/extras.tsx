'use client'
// (i) Knock any name, (j) For agents, (k) Built with.
import { useState } from 'react'
import { isAddressEqual, type Address } from 'viem'
import { PROOF, code } from '../brand'
import { defaultName, ensApp, explorerAddress, fmt, load, short, type Resolved } from '../lib'
import { CopyButton } from '../ui'
import type { HomeData } from './data'

// (i) Resolve any ENS name in the browser and say whether it can be knocked on.
export function AnyName() {
  const [input, setInput] = useState('')
  const [state, setState] = useState<{ busy?: boolean; r?: Resolved; error?: string; name?: string }>({})

  async function check(e: React.FormEvent) {
    e.preventDefault()
    const name = input.trim().toLowerCase()
    if (!name) return
    setState({ busy: true, name })
    try {
      setState({ r: await load(name), name })
    } catch (err) {
      setState({ error: (err as Error).message.split('\n')[0], name })
    }
  }

  return (
    <section id="any" aria-labelledby="any-title" className="scroll-mt-4 border-t border-ink/15">
      <div data-reveal className="mx-auto grid max-w-6xl gap-10 px-5 py-20 sm:px-8 lg:grid-cols-2 lg:py-24">
        <div>
          <h2 id="any-title" className="font-display text-[clamp(2rem,4.4vw,3.25rem)]">
            Knock on any name.
          </h2>
          <p className="mt-5 max-w-[46ch] text-lg text-ink/85">
            Any ENS name with the three knock records can be knocked on, by this page or any agent. Type one and your
            browser checks its records live.
          </p>
        </div>
        <div>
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
            {state.r && state.name && (
              <div className="rounded-lg border border-moss/40 bg-moss/8 p-5">
                <p className="font-semibold text-moss">{state.name} can be knocked on.</p>
                <p className="mt-1.5 text-[0.9375rem]">
                  {fmt(state.r, state.r.price)} on {state.r.chain.name}, paid into vault{' '}
                  <a
                    className="underline"
                    href={explorerAddress(state.r, state.r.vault)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {short(state.r.vault)}
                  </a>
                  .
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <a className="btn btn-door px-4 py-2" href={`/?name=${encodeURIComponent(state.name)}#knock`}>
                    Knock on {state.name}
                  </a>
                  <a className="btn btn-ghost px-4 py-2" href={ensApp(state.name)} target="_blank" rel="noreferrer">
                    See its records
                  </a>
                </div>
              </div>
            )}
            {state.error && state.name && (
              <div className="rounded-lg border border-ink/20 p-5">
                <p className="font-semibold">{state.name} cannot be knocked on yet.</p>
                <p className="mt-1.5 text-[0.9375rem] break-words text-ink/80">{state.error}</p>
                <p className="mt-3 text-[0.9375rem] text-muted">
                  Own it? Set the records with{' '}
                  <a className="underline" href={code('scripts/set-records.ts')}>
                    scripts/set-records.ts
                  </a>
                  .
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

type Probe = { status: number; accepts?: Record<string, string>; error?: string }

// (j) Three ways for an agent in, every value filled from the live records. The 402 can be fired from here.
export function Agents({ name, r }: HomeData) {
  const n = name || 'name.eth'
  const endpoint = r?.endpoint ?? '<agent-endpoint[x402] of the name>'
  const body = `{"from":"agent.eth","message":"Hello from my agent"}`
  const snippets = [
    {
      title: 'Command line',
      note: 'Resolves the name, pays, prints the transactions. Tops up USDC through Uniswap if the wallet has none.',
      text: `pnpm cli send ${n} "Hello from my agent"`,
    },
    {
      title: 'MCP tool',
      note: 'One tool for Claude Desktop and any MCP client. pnpm mcp:config prints the entry.',
      text: `knock({ name: "${n}", message: "Hello from my agent" })`,
    },
    {
      title: 'Plain HTTP',
      note: 'Without a payment the endpoint answers 402 with its terms. Any x402 client pays and retries.',
      text: `curl -i -X POST ${endpoint} \\\n  -H 'content-type: application/json' \\\n  -d '${body}'`,
    },
  ]
  const [probe, setProbe] = useState<Probe>()
  const [busy, setBusy] = useState(false)

  async function fire() {
    if (!r) return
    setBusy(true)
    try {
      const res = await fetch(r.endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body })
      const header = res.headers.get('payment-required')
      const accepts = header ? JSON.parse(atob(header)).accepts?.[0] : undefined
      setProbe({ status: res.status, accepts })
    } catch (e) {
      setProbe({ status: 0, error: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  const a = probe?.accepts
  const same = (x?: string, y?: string) => !!x && !!y && isAddressEqual(x as Address, y as Address)
  const checks =
    r && a
      ? [
          ['network', a.network, a.network === `eip155:${r.chainId}`, 'payment-preference chain'],
          ['amount', a.amount, a.amount === String(r.price), 'knock.price'],
          ['asset', a.asset, same(a.asset, r.token), 'payment-preference token'],
          ['payTo', a.payTo, same(a.payTo, r.vault), 'ENSIP-11 vault address'],
        ]
      : []

  return (
    <section id="agents" aria-labelledby="agents-title" className="scroll-mt-4 bg-ink text-paper">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-28">
        <h2 data-reveal id="agents-title" className="font-display text-[clamp(2.2rem,5vw,3.75rem)]">
          For agents
        </h2>
        <p data-reveal className="mt-5 max-w-[52ch] text-lg text-paper/80">
          An agent needs only the name. It reads the rest from ENS and pays without gas. Each snippet below is filled
          from {n}&rsquo;s live records.
        </p>
        <div data-reveal className="mt-12 divide-y divide-paper/12 border-y border-paper/12">
          {snippets.map((s) => (
            <figure key={s.title} className="grid gap-x-10 gap-y-3 py-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
              <figcaption>
                <span className="text-lg font-semibold">{s.title}</span>
                <p className="mt-1 text-[0.9375rem] text-paper/70">{s.note}</p>
              </figcaption>
              <div className="relative min-w-0">
                <pre className="overflow-x-auto rounded-lg bg-black/40 py-4 pr-20 pl-4 font-mono text-[0.875rem] leading-relaxed whitespace-pre-wrap text-[#f3e3bf] [overflow-wrap:anywhere]">
                  <code>{s.text}</code>
                </pre>
                <div className="absolute top-3 right-3">
                  <CopyButton text={s.text.replace(/\\\n\s+/g, '')} />
                </div>
              </div>
            </figure>
          ))}
        </div>

        <div data-reveal className="mt-10 rounded-xl border border-paper/15 p-5 sm:p-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-lg font-semibold">See the 402 for yourself</h3>
              <p className="mt-1 max-w-[60ch] text-[0.9375rem] text-paper/70">
                Sends the curl above from your browser, unpaid. Nothing is charged. The terms that come back must equal
                the ENS records, or the SDK refuses to pay.
              </p>
            </div>
            <button
              type="button"
              onClick={fire}
              disabled={!r || busy}
              className="btn shrink-0 bg-paper text-ink hover:bg-brass disabled:hover:bg-paper"
            >
              {busy ? 'Sending…' : 'Send it unpaid'}
            </button>
          </div>
          <div aria-live="polite">
            {probe && (
              <div className="mt-6 border-t border-paper/15 pt-5">
                <p className="font-mono text-[0.9375rem]">
                  {probe.error ? (
                    <span className="text-[#ffb4a2]">No answer: {probe.error}</span>
                  ) : (
                    <>
                      HTTP {probe.status}{' '}
                      {probe.status === 402 ? (
                        <span className="text-brass">Payment Required</span>
                      ) : (
                        <span className="text-[#ffb4a2]">(expected 402)</span>
                      )}
                    </>
                  )}
                </p>
                {checks.length > 0 && (
                  <table className="mt-4 w-full text-left text-[0.875rem]">
                    <caption className="sr-only">Payment terms from the 402, compared with the ENS records</caption>
                    <thead className="text-paper/60">
                      <tr>
                        <th scope="col" className="py-1.5 pr-4 font-normal">
                          402 field
                        </th>
                        <th scope="col" className="py-1.5 pr-4 font-normal">
                          Value
                        </th>
                        <th scope="col" className="py-1.5 font-normal">
                          Matches ENS
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {checks.map(([field, value, ok, rec]) => (
                        <tr key={field as string} className="border-t border-paper/10 align-top">
                          <th scope="row" className="py-2 pr-4 font-mono font-normal">
                            {field}
                          </th>
                          <td className="py-2 pr-4 font-mono break-all">{value}</td>
                          <td className={`py-2 ${ok ? 'text-[#b9d6a8]' : 'text-[#ffb4a2]'}`}>
                            {ok ? 'Yes' : 'No'}, {rec}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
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
            Every transaction, in docs/proof.md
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
