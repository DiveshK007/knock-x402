import { knockResolved, resolveKnock, txUrl } from '@knock/sdk'
import { env } from '@knock/sdk/env'
import { topUp } from '@knock/sdk/swap'
import type { Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'

const [cmd, name, ...args] = process.argv.slice(2)
// --public: show the message and the reply on the doorman's public feed once the owner replies.
const isPublic = args.includes('--public')
const rest = args.filter((a) => a !== '--public')

if (cmd === 'resolve' && name) {
  const c = await resolveKnock(name, process.env.SEPOLIA_RPC_URL) // RPC optional: falls back to viem's public Sepolia RPC
  for (const [k, v] of Object.entries(c)) console.log(`${k.padEnd(8)} ${v}`)
} else if (cmd === 'send' && name && rest.length) {
  const account = privateKeyToAccount(env('SENDER_KEY') as Hex)
  const config = await resolveKnock(name, process.env.SEPOLIA_RPC_URL)
  if (process.env.UNISWAP_API_KEY) {
    // Issue 9: no USDC? Buy exactly the missing amount with ETH on Uniswap first.
    const swap = await topUp(config, account, console.log)
    if (swap) console.log(`swap     ${txUrl(config.chainId, swap.hash)} (quote ${swap.quoteId})`)
  }
  console.log(`resolved ${name} from ENS: ${config.endpoint}, ${config.price} base units on chain ${config.chainId}`)
  const r = await knockResolved(
    config,
    { from: process.env.SENDER_ENS || account.address, message: rest.join(' '), ...(isPublic && { public: true }) },
    account,
    {
      log: console.log,
    },
  )
  console.log(`${r.status}: knock ${r.id}`)
  console.log(`payment  ${r.paymentTx ? txUrl(r.config.chainId, r.paymentTx) : '(no PAYMENT-RESPONSE header)'}`)
} else {
  console.error('usage: knock resolve <name>\n       knock send <name> "<message>" [--public]')
  process.exit(1)
}
