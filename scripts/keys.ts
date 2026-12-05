// Creates .env if needed and fills any missing wallet key with a fresh one. Never prints a key, only addresses.
// Run: pnpm keys
import { generatePrivateKey, privateKeyToAddress } from 'viem/accounts'
import type { Hex } from 'viem'
import { getEnvValue, setEnvValue } from './dotenv'

const roles = {
  ENS_OWNER_KEY: 'ENS owner (needs Sepolia ETH)',
  DOORMAN_KEY: 'doorman (needs Base Sepolia ETH)',
  SENDER_KEY: 'test sender (needs Base Sepolia USDC)',
}
for (const [key, what] of Object.entries(roles)) {
  let pk = getEnvValue(key) as Hex
  const fresh = !pk
  if (fresh) setEnvValue(key, (pk = generatePrivateKey()))
  console.log(`${key.padEnd(14)} ${privateKeyToAddress(pk)}  ${what}${fresh ? '  [new]' : ''}`)
}
