// Issue 8: stdio MCP server with one tool, knock({ name, message }), paying from SENDER_KEY.
// Source: @modelcontextprotocol/sdk 1.32 README (McpServer.registerTool, StdioServerTransport).
// stdout is the MCP channel: nothing here may console.log.
import { chainById, knock, resolveKnock, txUrl } from '@knock/sdk'
import { env } from '@knock/sdk/env'
import { ensureBalance } from '@knock/sdk/swap'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createWalletClient, http, type Chain, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { z } from 'zod'

const account = privateKeyToAccount(env('SENDER_KEY') as Hex)
const rpcUrl = process.env.SEPOLIA_RPC_URL
// Optional spend guard for agents: refuse names priced above this many token base units.
const maxPrice = process.env.MCP_MAX_PRICE ? BigInt(process.env.MCP_MAX_PRICE) : undefined

const server = new McpServer({ name: 'knock', version: '0.1.0' })
server.registerTool(
  'knock',
  {
    title: 'Knock on an ENS name',
    description:
      'Pay to deliver a short message to an ENS name that publishes knock records (x402 over HTTP). ' +
      'Price, endpoint, chain, token and the vault holding the fee are read live from ENS. ' +
      'If the recipient ignores the knock, the fee is refunded to the sender.',
    inputSchema: {
      name: z.string().describe('ENS name to knock on, e.g. alice.eth'),
      message: z.string().min(1).max(1000).describe('The message, max 1000 characters'),
    },
    annotations: { openWorldHint: true, idempotentHint: false, destructiveHint: false },
  },
  async ({ name, message }) => {
    try {
      const c = await resolveKnock(name, rpcUrl)
      if (maxPrice !== undefined && c.price > maxPrice)
        throw new Error(`${name} costs ${c.price} base units, above MCP_MAX_PRICE ${maxPrice}`)
      const lines: string[] = []
      if (process.env.UNISWAP_API_KEY) {
        // No token? Buy exactly the missing amount with ETH on Uniswap first (Issue 9).
        const chain: Chain | undefined = chainById(c.chainId)
        const chainRpc = process.env.BASE_SEPOLIA_RPC_URL
        const wallet = createWalletClient({ account, chain, transport: http(chainRpc || undefined) })
        const swap = await ensureBalance(c, wallet, {
          apiUrl: env('UNISWAP_API_URL'),
          apiKey: env('UNISWAP_API_KEY'),
          rpcUrl: chainRpc,
          log: (l) => lines.push(l),
        })
        if (swap) lines.push(`swap ${txUrl(c.chainId, swap.hash)}`)
      }
      const r = await knock(name, { from: account.address, message, fromName: 'MCP agent' }, account, {
        rpcUrl,
        log: (l) => lines.push(l),
      })
      lines.push(`${r.status}: knock ${r.id}`)
      if (r.paymentTx) lines.push(`payment ${txUrl(r.config.chainId, r.paymentTx)}`)
      return { content: [{ type: 'text', text: lines.join('\n') }] }
    } catch (e) {
      return { isError: true, content: [{ type: 'text', text: (e as Error).message }] }
    }
  },
)

await server.connect(new StdioServerTransport())
