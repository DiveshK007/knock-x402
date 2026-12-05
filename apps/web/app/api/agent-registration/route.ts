// ERC-8004 agent registration file for this site's Knock agent, built live from ENS: nothing here is hard-coded.
// The agent's on-chain agentURI points at /.well-known/agent-registration.json (rewritten here), on the same domain
// as its ENS web endpoint, which is how ERC-8004 treats the endpoint domain as verified.
// Source: https://eips.ethereum.org/EIPS/eip-8004 (registration-v1 format), https://docs.ens.domains/ensip/25
import { KEYS, ensClient, parseAgentRef, resolveKnock, verifyAgentRegistration } from '@knock/sdk'

export async function GET() {
  const name = process.env.NEXT_PUBLIC_KNOCK_NAME
  const ref = process.env.NEXT_PUBLIC_ERC8004_AGENT ?? ''
  if (!name) return Response.json({ error: 'NEXT_PUBLIC_KNOCK_NAME is not set' }, { status: 500 })
  const rpc = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || undefined
  const client = ensClient(rpc)
  const [config, description, web, link] = await Promise.all([
    resolveKnock(name, rpc),
    client.getEnsText({ name, key: 'description' }),
    client.getEnsText({ name, key: KEYS.web }),
    verifyAgentRegistration(client, name, ref),
  ])
  const agent = parseAgentRef(ref)
  return Response.json(
    {
      type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
      name,
      description,
      services: [
        ...(web ? [{ name: 'web', endpoint: web }] : []),
        { name: 'ENS', endpoint: name, version: 'v1' },
        { name: 'x402', endpoint: config.endpoint },
      ],
      x402Support: true,
      active: true,
      // Listed only when the ENS name confirms it (ENSIP-25 agent-registration record).
      registrations:
        agent && link.verified
          ? [{ agentId: Number(agent.agentId), agentRegistry: `eip155:${agent.chainId}:${agent.registry}` }]
          : [],
      supportedTrust: ['crypto-economic'], // the fee is escrowed in a governed vault with a refund queued
    },
    { headers: { 'cache-control': 'public, max-age=60' } },
  )
}
