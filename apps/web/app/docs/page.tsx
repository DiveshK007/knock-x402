'use client'
// Developer reference: the doorman's HTTP API, the SDK, the CLI and the MCP tool. Every route and limit was checked
// against apps/doorman/app.ts, approve.ts and db.ts; every value (name, endpoint, price, vault) is read live from ENS.
// Lean: no three.js, no smooth scroll.
import { KEYS } from '@knock/sdk/resolve'
import { useEffect, useState } from 'react'
import { REPO, code } from '../brand'
import { defaultName, demoKnocks, explorerAddress, fmt, load, short, type Resolved } from '../lib'
import { CopyButton } from '../ui'

export default function Docs() {
  const [r, setR] = useState<Resolved>()
  const [error, setError] = useState('')
  useEffect(() => {
    const name = new URLSearchParams(location.search).get('name') || defaultName
    load(name).then(setR, (e) => setError(e.message.split('\n')[0]))
  }, [])

  const demo = demoKnocks()
  const n = r?.name ?? (defaultName || 'name.eth')
  const endpoint = r?.endpoint ?? '<agent-endpoint[x402]>'
  const api = r?.api ?? '<doorman>'
  const toc = [
    ['records', 'ENS records'],
    ['http', 'Doorman HTTP API'],
    ['statuses', 'Statuses'],
    ['sdk', 'SDK'],
    ['cli', 'CLI'],
    ['mcp', 'MCP tool'],
  ]

  return (
    <main id="main" className="mx-auto max-w-3xl px-5 pt-24 pb-20 sm:px-8 sm:pt-28">
      <h1 className="font-display text-[clamp(2.2rem,6vw,3.25rem)]">Docs</h1>
      <p className="mt-4 max-w-[60ch] text-lg text-ink/85">
        Knock is one HTTP endpoint per ENS name. The name&rsquo;s records say where to send a message and what it costs.
        That endpoint, the doorman (Knock&rsquo;s server), asks for payment with HTTP 402 and delivers the message once
        paid. Values on this page are read from {n}&rsquo;s records on this visit.
      </p>
      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-door/40 bg-door/5 p-3.5 text-door-deep">
          Could not read {n}&rsquo;s records: {error}. The examples show placeholders instead.
        </p>
      )}
      {(demo.replied || demo.refunded || demo.pending) && (
        <p className="mt-5 text-[0.9375rem] text-ink/85">
          See real knocks without a wallet:{' '}
          {[
            demo.replied && ['A replied knock', `/k/${demo.replied}`],
            demo.refunded && ['A refunded knock', `/k/${demo.refunded}`],
            demo.pending && ["The owner's screen for a waiting knock (read-only unless you own the vault)", `/approve/${demo.pending}`],
          ]
            .filter((x): x is string[] => !!x)
            .map(([label, href], i) => (
              <span key={href}>
                {i > 0 && ' · '}
                <a className="underline" href={href}>
                  {label}
                </a>
              </span>
            ))}
          . Machine-readable summary:{' '}
          <a className="underline" href="/llms.txt">
            /llms.txt
          </a>
          .
        </p>
      )}
      <nav aria-label="On this page" className="mt-6 flex flex-wrap gap-x-5 gap-y-1 text-[0.9375rem]">
        {toc.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="underline">
            {label}
          </a>
        ))}
      </nav>

      <H2 id="records">ENS records</H2>
      <P>
        A sender needs only the name. Everything else comes from these records, and the SDK refuses any 402 whose terms
        differ from them.
      </P>
      <Table
        head={['Record', 'Standard', `${n} now`]}
        rows={[
          [KEYS.endpoint, 'ENSIP-26 text', r ? r.endpoint : '…'],
          [KEYS.price, 'Custom text, token base units', r ? `${r.price} = ${fmt(r, r.price)}` : '…'],
          [KEYS.payment, 'ENSIP-31 data (token and chain)', r ? `${r.symbol} ${short(r.token)} on ${r.chain.name}` : '…'],
          ['address for the payment chain', 'ENSIP-11', r ? <VaultLink key="v" r={r} /> : '…'],
        ]}
      />

      <H2 id="http">Doorman HTTP API</H2>
      <P>
        CORS is open on every route. JSON in and out. The id returned by a paid knock is a capability: it opens that
        knock&rsquo;s message, so the public feed never lists ids.
      </P>

      <Route method="POST" path={endpoint} what="Send a knock. Unpaid, it answers 402 with the terms.">
        <Table
          head={['Field', 'Rule']}
          rows={[
            ['from', 'Required. One line, up to 200 characters. A name.eth here is verified against the payer.'],
            ['message', 'Required. Up to 1000 characters.'],
            ['fromName', 'Optional. One line, up to 100 characters.'],
            ['replyTo', 'Optional. One line, up to 200 characters.'],
            ['public', 'Optional boolean. Show message and reply on the public feed once replied.'],
          ]}
        />
        <Table
          head={['Answer', 'Meaning']}
          rows={[
            [
              '402',
              'PAYMENT-REQUIRED header: base64 JSON with x402Version 2 and accepts[0] = { scheme exact, network, amount, asset, payTo, maxTimeoutSeconds 300, extra { name, version } }.',
            ],
            ['200', '{ id, status: "PAID" }, plus a PAYMENT-RESPONSE header with the settlement transaction.'],
            ['400', '{ error } with the rule that failed.'],
            ['409', '"payment already used": one signed payment buys one knock.'],
          ]}
        />
        <Code
          text={`curl -i -X POST ${endpoint} \\\n  -H 'content-type: application/json' \\\n  -d '{"from":"agent.eth","message":"Hello"}'`}
        />
      </Route>

      <Route method="GET" path={`${api}/knocks/<id>`} what="One knock, for its sender and its owner.">
        <P>
          Fields: id, sender (payer), claimedFrom, fromName, replyTo, message, amount, paymentTx, status, refundTxId,
          refundRequestTx, releaseTime (unix seconds), actionTxs, notifiedAt, senderEns, reply, public, createdAt (ms),
          plus vault, token and chainId. 404 {'{ error: "no such knock" }'}.
        </P>
        <Code text={`curl ${api}/knocks/<id>`} />
      </Route>

      <Route method="GET" path={`${api}/knocks`} what="The public feed: up to 100 paid knocks, newest first.">
        <P>
          No ids and no message text, except message and reply on knocks that were replied to and sent with public:
          true.
        </P>
      </Route>

      <Route method="GET" path={`${api}/health`} what="{ ok: true, endpoint }.">
        <P>
          The doorman runs on free hosting that sleeps when idle; the first request after a sleep can take up to a
          minute.
        </P>
      </Route>

      <Route
        method="POST"
        path={`${api}/knocks/<id>/prepare`}
        what="Owner only. Body { action: 'ignore' | 'reply', owner }."
      >
        <P>
          Returns {'{ token, steps, typedData[] }'}: one EIP-712 payload per vault transaction (Ignore: approve the
          refund; Reply: cancel the refund, then release the fee). 403 when owner is not the vault owner.
        </P>
      </Route>
      <Route
        method="POST"
        path={`${api}/knocks/<id>/submit`}
        what="Owner only. Body { token, signatures[], reply? }."
      >
        <P>
          The doorman broadcasts the signed transactions in order and pays the gas. Returns {'{ status, txs }'}. A
          prepared token is good for one attempt; signatures expire after 5 minutes.
        </P>
      </Route>

      <H2 id="statuses">Statuses</H2>
      <Table
        head={['Status', 'Shown as', 'Meaning']}
        rows={[
          ['PAID', 'Paid', 'Settled; the doorman is filing the refund and notifying the owner.'],
          [
            'DELIVERED',
            'Awaiting reply',
            'The fee is in the vault with a refund filed behind the time lock. Only the owner’s signature moves it.',
          ],
          ['REPLYING', 'Reply in progress', 'The refund is cancelled; the fee’s release is still to land.'],
          ['REPLIED', 'Replied', 'The owner replied and the fee went to them.'],
          ['REFUNDED', 'Refunded', 'The owner tapped Ignore and the fee went back to the sender.'],
        ]}
      />

      <H2 id="sdk">SDK</H2>
      <P>
        <code className="font-mono text-[0.875rem]">@knock/sdk</code> is a workspace package in the{' '}
        <a className="underline" href={REPO}>
          repository
        </a>
        , not on npm. Any x402 v2 client can pay instead, for example{' '}
        <code className="font-mono text-[0.875rem]">@x402/fetch</code> with the exact EVM scheme.
      </P>
      <Table
        head={['Function', 'What it does']}
        rows={[
          ['resolveKnock(name, rpcUrl?)', 'Reads the four records: { endpoint, price, chainId, token, vault }.'],
          ['knock(name, input, signer, opts?)', 'Resolves, pays exactly the records, returns { id, status, paymentTx }.'],
          ['knockResolved(config, input, signer)', 'knock() after the lookup, for a config you already checked.'],
          ['payClient(config, signer)', 'An x402 client that accepts only terms equal to config.'],
        ]}
      />
      <Code
        text={`import { knock } from '@knock/sdk/knock'\nimport { privateKeyToAccount } from 'viem/accounts'\n\nconst account = privateKeyToAccount(process.env.SENDER_KEY)\nconst { id } = await knock('${n}', { from: account.address, message: 'Hello' }, account)`}
      />
      <P>
        Source:{' '}
        <a className="underline" href={code('packages/sdk/knock.ts')}>
          knock.ts
        </a>
        ,{' '}
        <a className="underline" href={code('packages/sdk/resolve.ts')}>
          resolve.ts
        </a>
        .
      </P>

      <H2 id="cli">CLI</H2>
      <P>From a clone of the repository, with SENDER_KEY in .env (a key holding test {r?.symbol ?? 'USDC'}).</P>
      <Code text={`pnpm cli resolve ${n}\npnpm cli send ${n} "Hello"\npnpm cli send ${n} "Hello" --public`} />
      <P>
        --public lets the message and the reply show on the public feed once replied. Optional env: SEPOLIA_RPC_URL,
        SENDER_ENS (knock as your name), UNISWAP_API_KEY (buy missing {r?.symbol ?? 'USDC'} with ETH first).
      </P>

      <H2 id="mcp">MCP tool</H2>
      <P>
        One tool, <code className="font-mono text-[0.875rem]">knock({'{ name, message }'})</code>, paying from
        SENDER_KEY. <code className="font-mono text-[0.875rem]">pnpm mcp:config</code> prints the Claude Desktop entry.
        MCP_MAX_PRICE (token base units) refuses names priced above it.
      </P>
      <Code text={`pnpm mcp:config`} />
    </main>
  )
}

const H2 = ({ id, children }: { id: string; children: React.ReactNode }) => (
  <h2 id={id} className="mt-14 scroll-mt-24 border-t border-ink/15 pt-8 font-display text-[1.75rem]">
    {children}
  </h2>
)
const P = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-3 max-w-[68ch] text-[0.9375rem] text-ink/85">{children}</p>
)

function Route({ method, path, what, children }: { method: string; path: string; what: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h3 className="flex flex-wrap items-baseline gap-x-2 font-mono text-[0.875rem] font-semibold break-all">
        <span className="rounded-[3px] bg-ink px-1.5 py-0.5 text-paper">{method}</span>
        {path}
      </h3>
      <p className="mt-1.5 text-[0.9375rem]">{what}</p>
      {children}
    </section>
  )
}

function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-left text-[0.875rem]">
        <thead className="text-muted">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="py-1.5 pr-4 font-normal">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t border-ink/10 align-top">
              {row.map((c, j) =>
                j === 0 ? (
                  <th key={j} scope="row" className="py-2 pr-3 font-mono font-normal [overflow-wrap:anywhere]">
                    {c}
                  </th>
                ) : (
                  <td key={j} className="py-2 pr-3 [overflow-wrap:anywhere]">
                    {c}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Code({ text }: { text: string }) {
  return (
    <div className="mt-3 flex items-start justify-between gap-3 rounded-[4px] bg-ink px-3 py-2.5 text-paper">
      <pre className="min-w-0 overflow-x-auto font-mono text-[0.8125rem] leading-relaxed whitespace-pre-wrap text-[#f3e3bf] [overflow-wrap:anywhere]">
        <code>{text}</code>
      </pre>
      <CopyButton text={text.replace(/ \\\n\s+/g, ' ')} />
    </div>
  )
}

const VaultLink = ({ r }: { r: Resolved }) => (
  <a className="underline" href={explorerAddress(r, r.vault)} target="_blank" rel="noreferrer">
    vault <span className="font-mono">{short(r.vault)}</span>
  </a>
)
