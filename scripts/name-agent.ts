// Gives an agent wallet an ENS identity: registers <name> (owned by ENS_OWNER_KEY) and points its address record at
// the agent. Knocks sent "from" that name are then shown as verified (the name resolves to the wallet that paid).
// Run: pnpm name-agent <name.eth> [address]   (address defaults to SENDER_KEY's; writes SENDER_ENS to .env)
import { ensClient } from '@knock/sdk'
import { env } from '@knock/sdk/env'
import { spawnSync } from 'node:child_process'
import { createWalletClient, getAddress, http, isAddressEqual, parseAbi, toHex, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { sepolia } from 'viem/chains'
import { normalize, packetToBytes } from 'viem/ens'
import { setEnvValue } from './dotenv'

const name = normalize(process.argv[2] ?? '')
if (!name.endsWith('.eth')) throw new Error('usage: pnpm name-agent <name.eth> [address]')
const agent = getAddress(process.argv[3] ?? privateKeyToAccount(env('SENDER_KEY') as Hex).address)
// 1. Register (same script as the main name, pointed at this name).
const reg = spawnSync('pnpm', ['-s', 'tsx', 'scripts/register-ens.ts'], {
  stdio: 'inherit',
  env: { ...process.env, ENS_NAME: name },
})
if (reg.status !== 0) process.exit(reg.status ?? 1)
// 2. ETH address record (coinType 60) -> the agent. ENSv2 Permissioned Resolver setter takes the DNS-encoded name.
const rpc = process.env.SEPOLIA_RPC_URL || undefined
const client = ensClient(rpc)
const current = await client.getEnsAddress({ name }).catch(() => null)
if (!current || !isAddressEqual(current, agent)) {
  const resolver = await client.getEnsResolver({ name })
  const wallet = createWalletClient({
    account: privateKeyToAccount(env('ENS_OWNER_KEY') as Hex),
    chain: sepolia,
    transport: http(rpc),
  })
  const hash = await wallet.writeContract({
    address: resolver,
    abi: parseAbi(['function setAddress(bytes name, uint256 coinType, bytes addressBytes)']),
    functionName: 'setAddress',
    args: [toHex(packetToBytes(name)), 60n, agent],
  })
  const r = await client.waitForTransactionReceipt({ hash })
  console.log(`address record ${name} -> ${agent}: ${r.status} https://sepolia.etherscan.io/tx/${hash}`)
}
console.log(`${name} resolves to ${await client.getEnsAddress({ name })}`)
setEnvValue('SENDER_ENS', name)
