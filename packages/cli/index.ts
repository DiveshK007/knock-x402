import { chainById, knock, resolveKnock, txUrl, type KnockConfig } from '@knock/sdk'
import { env } from '@knock/sdk/env'
import { ensureBalance } from '@knock/sdk/swap'
import { createWalletClient, http, type Chain, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'

const [cmd, name, ...rest] = process.argv.slice(2)

if (cmd === 'resolve' && name) {
  const c = await resolveKnock(name, process.env.SEPOLIA_RPC_URL) // RPC optional: falls back to viem's public Sepolia RPC
  for (const [k, v] of Object.entries(c)) console.log(`${k.padEnd(8)} ${v}`)
} else if (cmd === 'send' && name && rest.length) {
  const account = privateKeyToAccount(env('SENDER_KEY') as Hex)
  if (process.env.UNISWAP_API_KEY) {
    // Issue 9: no USDC? Buy exactly the missing amount with ETH on Uniswap first.
    const config: KnockConfig = await resolveKnock(name, process.env.SEPOLIA_RPC_URL)
    const chain: Chain | undefined = chainById(config.chainId)
    const rpcUrl = process.env.BASE_SEPOLIA_RPC_URL
    const wallet = createWalletClient({ account, chain, transport: http(rpcUrl || undefined) })
    const swap = await ensureBalance(config, wallet, {
      apiUrl: env('UNISWAP_API_URL'),
      apiKey: env('UNISWAP_API_KEY'),
      rpcUrl,
      log: console.log,
    })
    if (swap) console.log(`swap     ${txUrl(config.chainId, swap.hash)} (quote ${swap.quoteId})`)
  }
  const r = await knock(name, { from: account.address, message: rest.join(' ') }, account, {
    rpcUrl: process.env.SEPOLIA_RPC_URL,
    log: console.log,
  })
  console.log(`${r.status}: knock ${r.id}`)
  console.log(`payment  ${r.paymentTx ? txUrl(r.config.chainId, r.paymentTx) : '(no PAYMENT-RESPONSE header)'}`)
} else {
  console.error('usage: knock resolve <name>\n       knock send <name> "<message>"')
  process.exit(1)
}
