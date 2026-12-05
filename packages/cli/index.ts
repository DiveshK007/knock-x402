import { resolveKnock } from '@knock/sdk'
import '@knock/sdk/env'

const [cmd, name, ...rest] = process.argv.slice(2)

process.on('uncaughtException', (e: Error & { shortMessage?: string }) => {
  console.error(`error: ${e.shortMessage ?? e.message}`)
  process.exit(1)
})

if (cmd === 'resolve' && name) {
  const c = await resolveKnock(name, process.env.SEPOLIA_RPC_URL) // RPC optional: falls back to viem's public Sepolia RPC
  for (const [k, v] of Object.entries(c)) console.log(`${k.padEnd(8)} ${v}`)
} else {
  console.error('usage: knock resolve <name>\n       knock send <name> "<message>"')
  process.exit(1)
}
