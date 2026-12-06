// /llms.txt: plain instructions for an LLM agent that reads the site first. Built live from ENS on each request
// (cached 60 s), the same way /.well-known/agent-registration.json is: no endpoint, price or address is hard-coded.
import { KEYS, chainById, ensClient, resolveKnock } from '@knock/sdk'
import { erc20Abi, createPublicClient, formatUnits, http } from 'viem'
import { REPO } from '../brand'

export async function GET() {
  const name = process.env.NEXT_PUBLIC_KNOCK_NAME
  if (!name) return new Response('NEXT_PUBLIC_KNOCK_NAME is not set\n', { status: 500 })
  const rpc = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || undefined
  const client = ensClient(rpc)
  const [c, context, web] = await Promise.all([
    resolveKnock(name, rpc).catch(() => null),
    client.getEnsText({ name, key: KEYS.context }).catch(() => null),
    client.getEnsText({ name, key: KEYS.web }).catch(() => null),
  ])
  if (!c)
    return new Response(`Could not read ${name}'s knock records from ENS right now. Try again in a minute.\n`, {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    })
  const chain = chainById(c.chainId)
  const pc = chain && createPublicClient({ chain, transport: http() })
  const token = pc
    ? await Promise.all([
        pc.readContract({ address: c.token, abi: erc20Abi, functionName: 'symbol' }),
        pc.readContract({ address: c.token, abi: erc20Abi, functionName: 'decimals' }),
      ]).catch(() => undefined)
    : undefined
  const api = c.endpoint.replace(/\/knock\/?$/, '')
  const price = token ? `${formatUnits(c.price, token[1])} ${token[0]} (${c.price} base units)` : `${c.price} base units`
  const text = `# Knock

> Pay a small fee to deliver a message to an ENS name. The fee waits in a vault with a refund to the sender already filed: the owner replies and keeps it, or taps Ignore and it goes back. Testnets only.

Values below were read from the ENS records of ${name} just now.${context ? `\n\nagent-context: ${context}` : ''}

## Terms
- Endpoint (${KEYS.endpoint}): ${c.endpoint}
- Price (${KEYS.price}): ${price}
- Token (${KEYS.payment}): ${c.token} on chain ${c.chainId}${chain ? ` (${chain.name})` : ''}
- Pay to (address record for that chain): ${c.vault}
- Payment: x402 v2, scheme "exact", one EIP-3009 signature; the sender pays no gas.
- Before signing, check that the 402 terms (network, amount, asset, payTo) equal the values above. Refuse if not.

## Send
POST ${c.endpoint}
Content-Type: application/json
{"from": "<your name.eth or address, one line, max 200>", "message": "<max 1000 chars>", "fromName": "<optional, max 100>", "replyTo": "<optional, max 200>", "public": false}

- Unpaid: 402 with a base64 JSON PAYMENT-REQUIRED header (x402Version 2, accepts[0] holds the terms).
- Paid (PAYMENT-SIGNATURE header): 200 {"id": "<id>", "status": "PAID"}; PAYMENT-RESPONSE holds the settlement tx.
- 409 "payment already used": one signed payment buys one knock.

## Read the reply
GET ${api}/knocks/<id>
- status: PAID, DELIVERED (awaiting reply), REPLYING, REPLIED (reply field set, owner kept the fee), REFUNDED (fee returned).
- The doorman sleeps when idle (free hosting): the first request can take up to a minute.

## Tools
- MCP: one tool, knock({ name, message }). Repository: ${REPO} (pnpm mcp:config).
- CLI: pnpm cli send ${name} "<message>" [--public]
- Docs${web ? `: ${web.replace(/\/$/, '')}/docs` : ': /docs on this site'}
`
  return new Response(text, {
    headers: { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'public, max-age=60' },
  })
}
