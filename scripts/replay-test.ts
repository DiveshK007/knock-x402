// Issue 2 acceptance: one paid knock, then the exact same signed payment sent again. The replay must be refused.
// Run: pnpm replay-test [name]   (defaults to ENS_NAME; needs SENDER_KEY with Base Sepolia USDC)
import { knock, txUrl } from '@knock/sdk'
import { env } from '@knock/sdk/env'
import type { Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'

const name = process.argv[2] ?? env('ENS_NAME')
const account = privateKeyToAccount(env('SENDER_KEY') as Hex)
let paid: Request | undefined
const recording: typeof fetch = (input, init) => {
  const req = new Request(input, init)
  if (req.headers.has('payment-signature')) paid = req.clone()
  return fetch(req)
}

const r = await knock(name, { from: account.address, message: 'replay test' }, account, {
  rpcUrl: process.env.SEPOLIA_RPC_URL,
  log: console.log,
  fetch: recording,
})
console.log(`first:  ${r.status} ${r.id} ${txUrl(r.config.chainId, r.paymentTx ?? '?')}`)
const replay = await fetch(paid!)
console.log(`replay: HTTP ${replay.status} ${await replay.text()}`)
if (replay.ok) throw new Error('FAIL: replayed payment was accepted')
console.log('OK: replayed payment rejected')
