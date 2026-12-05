import { knock, resolveKnock, txUrl } from '@knock/sdk'
import { env } from '@knock/sdk/env'
import type { Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'

const [cmd, name, ...rest] = process.argv.slice(2)

process.on('uncaughtException', (e: Error & { shortMessage?: string }) => {
  console.error(`error: ${e.shortMessage ?? e.message}`)
  process.exit(1)
})

if (cmd === 'resolve' && name) {
  const c = await resolveKnock(name, process.env.SEPOLIA_RPC_URL) // RPC optional: falls back to viem's public Sepolia RPC
  for (const [k, v] of Object.entries(c)) console.log(`${k.padEnd(8)} ${v}`)
} else if (cmd === 'send' && name && rest.length) {
  const account = privateKeyToAccount(env('SENDER_KEY') as Hex)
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
