'use client'
// The site's ERC-8004 entry (NEXT_PUBLIC_ERC8004_AGENT) and its ENS name vouch for each other through an ENSIP-25
// text record, checked here by the browser. One row of the ENS records sheet; hidden when the env var is not set.
import { agentRegistrationKey, parseAgentRef, verifyAgentRegistration } from '@knock/sdk/identity'
import { ensClient } from '@knock/sdk/resolve'
import { useEffect, useState } from 'react'
import { External } from '../brand'
import { defaultName, ensip, short } from '../lib'

const REF = process.env.NEXT_PUBLIC_ERC8004_AGENT ?? ''
const agent = parseAgentRef(REF)
const KEY = agent ? agentRegistrationKey(agent.chainId, agent.registry, agent.agentId) : ''

type Check = { verified: boolean; value: string | null; ms: number; explorer?: string; chain?: string }

export function AgentRow({ className = '' }: { className?: string }) {
  const [c, setC] = useState<Check | { failed: string }>()

  useEffect(() => {
    if (!agent || !defaultName) return
    const t0 = performance.now()
    const client = ensClient(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || undefined)
    Promise.all([
      verifyAgentRegistration(client, defaultName, REF),
      client.getEnsText({ name: defaultName, key: KEY }).catch(() => null),
      import('@knock/sdk/chains').then((m) => m.chainById(agent.chainId)),
    ]).then(
      ([link, value, chain]) =>
        setC({
          verified: link.verified,
          value,
          ms: Math.round(performance.now() - t0),
          chain: chain?.name,
          explorer: chain?.blockExplorers?.default.url,
        }),
      (e: Error) => setC({ failed: e.message.split('\n')[0] }),
    )
  }, [])

  if (!agent || !defaultName) return null
  const ok = c && 'verified' in c ? c : undefined

  return (
    <div className={className}>
      <dt>
        <code className="font-mono text-[0.8125rem] font-semibold break-all text-ink">{KEY}</code>
        <span className="label mt-1 block">
          <a href={ensip(25)} target="_blank" rel="noreferrer" className="underline">
            ENSIP-25
          </a>{' '}
          + ERC-8004
        </span>
      </dt>
      <dd className="min-w-0" aria-live="polite">
        <p className="font-mono text-[0.8125rem] break-all">
          {ok ? (ok.value ?? <span className="font-sans text-muted">not set</span>) : c ? '–' : <Bar />}
        </p>
        <p className="mt-1 text-[0.9375rem] text-ink">
          Knock is registered agent <span className="font-data">#{agent.agentId.toString()}</span>
          {ok?.chain ? ` on ${ok.chain}` : ''}, linked both ways: the registry entry names {defaultName}, and this
          record names the entry back.
        </p>
        <p className="mt-2 text-[0.9375rem]">
          {!c ? (
            <span className="text-muted">Checking both directions in your browser…</span>
          ) : ok?.verified ? (
            <span className="mark mark-refunded text-moss">
              Verified in your browser in {(ok.ms / 1000).toFixed(1)} s
            </span>
          ) : (
            <span className="text-door-deep">
              Not verified.{' '}
              {ok ? 'The record is empty, so the link is one-sided.' : `The check failed: ${(c as { failed: string }).failed}`}
            </span>
          )}
        </p>
        <p className="mt-2 text-[0.9375rem] text-ink-soft">
          Senders can be verified the same way: knock as your ENS name, and the doorman marks it verified only if that
          name resolves to the wallet that paid.
        </p>
        <p className="label mt-2 flex flex-wrap gap-x-4 gap-y-1">
          <a href="/.well-known/agent-registration.json" target="_blank" rel="noreferrer" className="underline">
            Agent card (JSON)
            <External />
          </a>
          {ok?.explorer && (
            <a href={`${ok.explorer}/address/${agent.registry}`} target="_blank" rel="noreferrer" className="underline">
              Registry {short(agent.registry)}
              <External />
            </a>
          )}
        </p>
      </dd>
    </div>
  )
}

const Bar = () => <span className="inline-block h-3.5 w-12 animate-pulse rounded-[2px] bg-ink/10 align-middle" />

// The agent now lives as a row of the ENS records sheet in live.tsx. Kept so an older caller still builds.
export const AgentCard = () => (
  <dl className="sheet mx-auto mt-12 max-w-6xl">
    <AgentRow className="grid gap-x-6 gap-y-1.5 py-4 sm:grid-cols-[13rem_minmax(0,1fr)]" />
  </dl>
)
