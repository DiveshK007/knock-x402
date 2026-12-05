// Issue 9 acceptance: one real Uniswap swap (ETH -> the knock token, exactly the knock price) on the name's chain.
// Run: pnpm swap-test [name]   (needs UNISWAP_API_KEY and SENDER_KEY holding some Base Sepolia ETH)
import { chainById, resolveKnock, txUrl } from '@knock/sdk'
import { env } from '@knock/sdk/env'
import { swapForToken } from '@knock/sdk/swap'
import { writeFileSync } from 'node:fs'
import { createWalletClient, http, parseEther, type Chain, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'

const name = process.argv[2] ?? env('ENS_NAME')
const config = await resolveKnock(name, process.env.SEPOLIA_RPC_URL)
const chain: Chain | undefined = chainById(config.chainId)
const rpcUrl = process.env.BASE_SEPOLIA_RPC_URL
const account = privateKeyToAccount(env('SENDER_KEY') as Hex)
const wallet = createWalletClient({ account, chain, transport: http(rpcUrl || undefined) })
const swap = await swapForToken(config, wallet, config.price, {
  apiUrl: env('UNISWAP_API_URL'),
  apiKey: env('UNISWAP_API_KEY'),
  maxEthIn: parseEther(process.env.SWAP_MAX_ETH || '0.01'),
  rpcUrl,
  log: console.log,
})
console.log(`OK: quote ${swap.quoteId}, swap ${txUrl(config.chainId, swap.hash)}`)
writeFileSync(new URL('../docs/swap-test.json', import.meta.url), JSON.stringify(swap, null, 2) + '\n')
