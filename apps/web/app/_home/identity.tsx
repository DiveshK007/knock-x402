'use client'
// "This page is an agent too": the site's ERC-8004 entry (NEXT_PUBLIC_ERC8004_AGENT) and its ENS name vouch for each
// other through an ENSIP-25 text record, checked here by the browser. Hidden when the env var is not set.
import { agentRegistrationKey, parseAgentRef, verifyAgentRegistration } from '@knock/sdk/identity'
import { ensClient } from '@knock/sdk/resolve'
import { useEffect, useState } from 'react'
import { defaultName, ensip, short } from '../lib'

const REF = process.env.NEXT_PUBLIC_ERC8004_AGENT ?? ''
const agent = parseAgentRef(REF)
const KEY = agent ? agentRegistrationKey(agent.chainId, agent.registry, agent.agentId) : ''

type Check = { verified: boolean; value: string | null; ms: number; explorer?: string; chain?: string }

export function AgentCard() {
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
    <div data-reveal className="panel mt-16 grid gap-x-12 gap-y-8 p-5 sm:p-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div>
        <p className="text-[0.8125rem] font-semibold tracking-wide text-door uppercase">ERC-8004 + ENSIP-25</p>
        <h3 className="mt-2 font-display text-[clamp(1.6rem,3vw,2.25rem)]">This page is an agent too.</h3>
        <p className="mt-4 text-ink/85">
          Agent <strong className="font-semibold">#{agent.agentId.toString()}</strong> in the ERC-8004 identity
          registry{ok?.chain ? ` on ${ok.chain}` : ''}. Its entry names {defaultName}, and {defaultName} names it back
          with one text record, so neither can be claimed alone.
        </p>
        <p className="mt-4 text-[0.9375rem] text-ink/75">
          Senders get the same treatment: knock as your own ENS name and the doorman checks that it resolves to the
          wallet that paid. Only then does the feed mark it verified.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a className="btn btn-ghost px-4 py-2" href="/.well-known/agent-registration.json" target="_blank" rel="noreferrer">
            Agent card (JSON)
          </a>
          {ok?.explorer && (
            <a
              className="btn btn-ghost px-4 py-2"
              href={`${ok.explorer}/address/${agent.registry}`}
              target="_blank"
              rel="noreferrer"
            >
              Registry {short(agent.registry)}
            </a>
          )}
        </div>
      </div>

      <div className="min-w-0 self-center rounded-lg border border-ink/12 bg-paper p-5 sm:p-6" aria-live="polite">
        <p className="text-sm text-muted">
          Text record on {defaultName} (
          <a className="underline" href={ensip(25)} target="_blank" rel="noreferrer">
            ENSIP-25
          </a>
          )
        </p>
        <code className="mt-1.5 block font-mono text-[0.8125rem] font-semibold break-all text-ink">{KEY}</code>
        <p className="mt-4 text-sm text-muted">Value</p>
        <p className="mt-1 font-mono text-[0.875rem] break-all">
          {ok ? (ok.value ?? <span className="text-muted">Not set</span>) : c ? '–' : <Bar />}
        </p>
        <p className="mt-5 flex items-center gap-2.5 border-t border-ink/10 pt-4 text-[0.9375rem]">
          {!c ? (
            <>
              <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-ink/25" aria-hidden="true" />
              Checking in your browser…
            </>
          ) : ok?.verified ? (
            <>
              <span className="size-2.5 shrink-0 rounded-full bg-moss" aria-hidden="true" />
              <span>
                <strong className="font-semibold text-moss">Verified</strong> by your browser in{' '}
                {(ok.ms / 1000).toFixed(1)} s, with <code className="font-mono text-[0.8125rem]">verifyAgentRegistration</code>
              </span>
            </>
          ) : (
            <>
              <span className="size-2.5 shrink-0 rounded-full bg-door" aria-hidden="true" />
              <span className="text-door-deep">
                <strong className="font-semibold">Not verified.</strong>{' '}
                {ok ? 'The record is empty, so the link is one-sided.' : `The check failed: ${(c as { failed: string }).failed}`}
              </span>
            </>
          )}
        </p>
      </div>
    </div>
  )
}

const Bar = () => <span className="inline-block h-4 w-12 animate-pulse rounded bg-ink/10 align-middle" />
