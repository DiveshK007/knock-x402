import { chainById, resolveKnock } from '@knock/sdk'
import { env } from '@knock/sdk/env'
import { createPublicClient, getAddress, http, isAddressEqual, parseAbi } from 'viem'
import { createApp } from './app'
import { openDb } from './db'

// The doorman reads its own name at boot: price, token, chain and vault come from ENS, not from config.
const name = env('ENS_NAME')
const config = await resolveKnock(name, process.env.SEPOLIA_RPC_URL)
const payTo = getAddress(env('VAULT_ADDRESS'))
if (!isAddressEqual(payTo, config.vault))
  throw new Error(`${name} vault record is ${config.vault} but VAULT_ADDRESS is ${payTo}: run pnpm set-records`)

// EIP-3009 signatures use the token's EIP-712 domain; read it from the token instead of hard-coding it.
const chain = chainById(config.chainId)
const rpc = createPublicClient({ chain, transport: http(process.env.BASE_SEPOLIA_RPC_URL || undefined) })
const erc20 = parseAbi(['function name() view returns (string)', 'function version() view returns (string)'])
const [tokenName, tokenVersion] = await Promise.all([
  rpc.readContract({ address: config.token, abi: erc20, functionName: 'name' }),
  rpc.readContract({ address: config.token, abi: erc20, functionName: 'version' }),
])

const db = openDb(process.env.DB_PATH || new URL('knock.sqlite', import.meta.url).pathname)
const app = createApp({
  config,
  payTo,
  tokenDomain: { name: tokenName, version: tokenVersion },
  facilitatorUrl: env('FACILITATOR_URL'),
  db,
})
const port = Number(process.env.PORT || 4021)
app.listen(port, () => console.log(`doorman for ${name} on :${port}`, { ...config, price: config.price.toString() }))
