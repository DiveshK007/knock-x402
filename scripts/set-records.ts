// Sets the knock records on ENS_NAME (Sepolia, ENSv2). Run: pnpm set-records
// ENSv2 Permissioned Resolver setters take the DNS-encoded name, not a namehash.
// Source: https://docs.ens.domains/ensv2/permissioned-resolver and https://docs.ens.domains/ensv2/tutorial-app-developers#set-records
import { KEYS, encodeEvmAsset, ensClient } from '@knock/sdk'
import { createWalletClient, encodeFunctionData, getAddress, http, parseAbi, toHex, zeroAddress, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { baseSepolia, sepolia } from 'viem/chains'
import { normalize, packetToBytes, toCoinType } from 'viem/ens'
import { env } from '@knock/sdk/env'

const name = normalize(env('ENS_NAME'))
const account = privateKeyToAccount(env('ENS_OWNER_KEY') as Hex)
const doormanUrl = env('PUBLIC_DOORMAN_URL').replace(/\/$/, '')
const price = BigInt(env('KNOCK_PRICE')) // token base units, e.g. 100000 = 0.10 USDC
const usdc = getAddress(env('USDC_BASE_SEPOLIA'))
const vault = getAddress(env('VAULT_ADDRESS')) // plain test wallet until Issue 3, then the Bloxchain vault

const rpc = process.env.SEPOLIA_RPC_URL
const client = ensClient(rpc)
const wallet = createWalletClient({ account, chain: sepolia, transport: http(rpc) })
const resolver = await client.getEnsResolver({ name })
// The Universal Resolver returns 0x0 for a name without a resolver; a call to 0x0 would "succeed" and write nothing.
if (resolver === zeroAddress) throw new Error(`${name} has no resolver: run pnpm tsx scripts/register-ens.ts first`)

const abi = parseAbi([
  'function setText(bytes name, string key, string value)',
  'function setAddress(bytes name, uint256 coinType, bytes addressBytes)',
  'function setData(bytes name, string key, bytes data)', // ENSIP-24
  'function multicall(bytes[] data) returns (bytes[])',
])
const dns = toHex(packetToBytes(name))
const site = process.env.PUBLIC_BASE_URL?.trim().replace(/\/$/, '') // optional: the web app, for people
const calls = [
  encodeFunctionData({ abi, functionName: 'setText', args: [dns, KEYS.endpoint, `${doormanUrl}/knock`] }),
  encodeFunctionData({ abi, functionName: 'setText', args: [dns, KEYS.price, price.toString()] }),
  encodeFunctionData({
    abi,
    functionName: 'setText',
    args: [
      dns,
      KEYS.context,
      `Knock: pay to message me. POST {from, message, fromName?, replyTo?} to ${KEYS.endpoint} (x402). Price is ${KEYS.price} in base units of the token in ${KEYS.payment}. Ignored knocks are refunded.`,
    ],
  }),
  // ENSIP-31: ERC-7930 entries, first = preferred. Source: https://docs.ens.domains/ensip/31
  encodeFunctionData({ abi, functionName: 'setData', args: [dns, KEYS.payment, encodeEvmAsset(baseSepolia.id, usdc)] }),
  // ENSIP-11: coinType = 0x80000000 | chainId. Source: https://docs.ens.domains/ensip/11
  encodeFunctionData({ abi, functionName: 'setAddress', args: [dns, toCoinType(baseSepolia.id), vault] }),
  // Profile records people see in the ENS app (ENSIP-5 keys) and the ENSIP-26 web endpoint.
  encodeFunctionData({
    abi,
    functionName: 'setText',
    args: [dns, 'description', 'Knock on me: agents pay a small fee to message me. If I ignore it, they are refunded.'],
  }),
  ...(site
    ? [
        encodeFunctionData({ abi, functionName: 'setText', args: [dns, KEYS.web, site] }),
        encodeFunctionData({ abi, functionName: 'setText', args: [dns, 'url', site] }),
      ]
    : []),
]

console.log(`setting ${calls.length} records on ${name} via resolver ${resolver} from ${account.address}`)
const hash = await wallet.writeContract({ address: resolver, abi, functionName: 'multicall', args: [calls] })
const receipt = await client.waitForTransactionReceipt({ hash })
console.log(`${receipt.status}: https://sepolia.etherscan.io/tx/${hash}`)
if (receipt.status !== 'success') process.exit(1)
