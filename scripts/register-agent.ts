// Registers the Knock agent in the ERC-8004 IdentityRegistry and links it to ENS_NAME with ENSIP-25.
// 1. register(agentURI) on Sepolia (same chain as the ENS name); agentURI = <PUBLIC_BASE_URL>/.well-known/agent-registration.json,
//    a registration file the web app builds live from ENS (ERC-8004: same-domain agentURI = endpoint domain verified).
// 2. text record agent-registration[<registry as ERC-7930>][<agentId>] = "1" on ENS_NAME (ENSIP-25).
// Writes NEXT_PUBLIC_ERC8004_AGENT=eip155:<chainId>:<registry>:<agentId> to .env. Idempotent. Run: pnpm register-agent
// Sources: https://github.com/erc-8004/erc-8004-contracts (IdentityRegistry on Sepolia/Base Sepolia:
// 0x8004A818BFB912233c491871b3d84c89A494BD9e; ABI register(string) -> uint256, event Registered(agentId, agentURI, owner)),
// https://docs.ens.domains/ensip/25 (key format, value "1"), ERC-7930 (interoperable address).
import { encodeEvmAsset, ensClient } from '@knock/sdk'
import { env } from '@knock/sdk/env'
import { createWalletClient, getAddress, http, isAddressEqual, parseAbi, parseEventLogs, toHex, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { sepolia } from 'viem/chains'
import { normalize, packetToBytes } from 'viem/ens'
import { getEnvValue, setEnvValue } from './dotenv'

const IDENTITY_REGISTRY = getAddress('0x8004A818BFB912233c491871b3d84c89A494BD9e')
const registryAbi = parseAbi([
  'function register(string agentURI) returns (uint256)',
  'function setAgentURI(uint256 agentId, string newURI)',
  'function ownerOf(uint256 tokenId) view returns (address)',
  'function tokenURI(uint256 tokenId) view returns (string)',
  'event Registered(uint256 indexed agentId, string agentURI, address indexed owner)',
])
const resolverAbi = parseAbi(['function setText(bytes name, string key, string value)'])

const name = normalize(env('ENS_NAME'))
const site = env('PUBLIC_BASE_URL').replace(/\/$/, '')
const agentURI = `${site}/.well-known/agent-registration.json`
const account = privateKeyToAccount(env('ENS_OWNER_KEY') as Hex)
const rpc = process.env.SEPOLIA_RPC_URL || undefined
const client = ensClient(rpc)
const wallet = createWalletClient({ account, chain: sepolia, transport: http(rpc) })
const done = async (what: string, hash: Hex) => {
  const r = await client.waitForTransactionReceipt({ hash })
  console.log(`${what}: ${r.status} https://sepolia.etherscan.io/tx/${hash}`)
  if (r.status !== 'success') throw new Error(`${what} reverted`)
  return r
}

// 1. The agent (reuse the one recorded in .env if we still own it).
const prev = getEnvValue('NEXT_PUBLIC_ERC8004_AGENT').split(':')
let agentId = prev.length === 4 && isAddressEqual(prev[2] as Hex, IDENTITY_REGISTRY) ? BigInt(prev[3]) : undefined
if (agentId !== undefined) {
  const owner = await client
    .readContract({ address: IDENTITY_REGISTRY, abi: registryAbi, functionName: 'ownerOf', args: [agentId] })
    .catch(() => undefined)
  if (!owner || !isAddressEqual(owner, account.address)) agentId = undefined
}
if (agentId === undefined) {
  const r = await done(
    'register agent',
    await wallet.writeContract({
      address: IDENTITY_REGISTRY,
      abi: registryAbi,
      functionName: 'register',
      args: [agentURI],
    }),
  )
  agentId = parseEventLogs({ abi: registryAbi, eventName: 'Registered', logs: r.logs })[0].args.agentId
} else if (
  (await client.readContract({
    address: IDENTITY_REGISTRY,
    abi: registryAbi,
    functionName: 'tokenURI',
    args: [agentId],
  })) !== agentURI
) {
  await done(
    'update agentURI',
    await wallet.writeContract({
      address: IDENTITY_REGISTRY,
      abi: registryAbi,
      functionName: 'setAgentURI',
      args: [agentId, agentURI],
    }),
  )
}
const caip = `eip155:${sepolia.id}:${IDENTITY_REGISTRY}:${agentId}`
setEnvValue('NEXT_PUBLIC_ERC8004_AGENT', caip)
console.log(`ERC-8004 agent #${agentId} on Sepolia -> ${agentURI}`)

// 2. ENSIP-25 link on the name (Permissioned Resolver setter takes the DNS-encoded name).
const key = `agent-registration[${encodeEvmAsset(sepolia.id, IDENTITY_REGISTRY)}][${agentId}]`
if ((await client.getEnsText({ name, key })) !== '1') {
  const resolver = await client.getEnsResolver({ name })
  await done(
    `ENSIP-25 ${key}`,
    await wallet.writeContract({
      address: resolver,
      abi: resolverAbi,
      functionName: 'setText',
      args: [toHex(packetToBytes(name)), key, '1'],
    }),
  )
}
console.log(`${name} ${key} = "${await client.getEnsText({ name, key })}"  (${caip})`)
