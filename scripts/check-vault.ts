// Issue 3 acceptance: the vault on chain matches the spec (owner, broadcaster, 1-day lock, DOORMAN role, grants,
// USDC allowlisted) and ENS points at it. Read-only. Run: pnpm check-vault
import { chainById, resolveKnock } from '@knock/sdk'
import { env } from '@knock/sdk/env'
import { openVault } from '@knock/sdk/vault'
import { getAddress, isAddressEqual, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'

const TIME_LOCK_SEC = 86_400n // spec: 1 day, the BasicFactory minimum

const doorman = privateKeyToAccount(env('DOORMAN_KEY') as Hex) // permissioned views need a role-holding reader
const config = await resolveKnock(env('ENS_NAME'), process.env.SEPOLIA_RPC_URL)
const address = getAddress(env('VAULT_ADDRESS'))
const chain = chainById(config.chainId)!
const vault = openVault({ address, chain, account: doorman, rpcUrl: process.env.BASE_SEPOLIA_RPC_URL })

const problems = await vault.check({
  owner: getAddress(env('OWNER_ADDRESS')),
  doorman: doorman.address,
  token: config.token,
  timeLockSec: TIME_LOCK_SEC,
})
if (!isAddressEqual(config.vault, address))
  problems.push(`ENS vault record is ${config.vault}, VAULT_ADDRESS is ${address}: run pnpm set-records`)

console.log(`vault ${chain.blockExplorers?.default.url}/address/${address}`)
if (problems.length) {
  console.log(`NOT READY:\n- ${problems.join('\n- ')}`)
  process.exit(1)
}
console.log('OK: owner, broadcaster, time lock, DOORMAN role, transfer grants and USDC allowlist all match the spec')
