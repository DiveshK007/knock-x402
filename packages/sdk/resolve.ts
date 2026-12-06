import {
  BaseError,
  ContractFunctionRevertedError,
  bytesToHex,
  createPublicClient,
  decodeFunctionResult,
  encodeFunctionData,
  fallback,
  getAddress,
  hexToBytes,
  http,
  namehash,
  parseAbi,
  toHex,
  type Address,
  type Hex,
} from 'viem'
import { sepolia } from 'viem/chains'
import { normalize, packetToBytes, toCoinType } from 'viem/ens'

// Record keys (not values): values always come from chain.
export const KEYS = {
  context: 'agent-context', // ENSIP-26
  endpoint: 'agent-endpoint[x402]', // ENSIP-26, protocol "x402"
  web: 'agent-endpoint[web]', // ENSIP-26: human-facing interface
  price: 'knock.price', // token base units
  payment: 'payment-preference', // ENSIP-31, an ENSIP-24 data record
} as const

export type KnockConfig = { endpoint: string; price: bigint; chainId: number; token: Address; vault: Address }

// ENS lives on Sepolia for this project. Public RPCs rate-limit (a browser then sees a CORS error), so the
// configured RPC (else PublicNode) is tried first, then PublicNode, then viem's default.
const SEPOLIA_SPARE = 'https://ethereum-sepolia-rpc.publicnode.com'
export const ensClient = (rpcUrl?: string) =>
  createPublicClient({
    chain: sepolia,
    transport: fallback(
      [...new Set([rpcUrl ?? SEPOLIA_SPARE, SEPOLIA_SPARE, undefined])].map((u) => http(u, { retryCount: 1 })),
    ),
  })

const dataAbi = parseAbi(['function data(bytes32 node, string key) view returns (bytes)'])
const urAbi = parseAbi([
  'function resolveWithGateways(bytes name, bytes data, string[] gateways) view returns (bytes, address)',
])

// viem has no ENSIP-24 helper; same Universal Resolver call getEnsText makes, with data() calldata.
export async function getEnsData(client: ReturnType<typeof ensClient>, name: string, key: string): Promise<Hex | null> {
  const res = await client
    .readContract({
      address: sepolia.contracts.ensUniversalResolver.address,
      abi: urAbi,
      functionName: 'resolveWithGateways',
      args: [
        toHex(packetToBytes(name)),
        encodeFunctionData({ abi: dataAbi, functionName: 'data', args: [namehash(name), key] }),
        ['x-batch-gateway:true'], // ENSIP-21 local batch gateway, as viem's own ENS actions pass
      ],
    })
    .catch((e) => {
      // A Universal Resolver revert (no resolver, profile unsupported) means "no record", as in viem's getEnsText.
      if (e instanceof BaseError && e.walk((x) => x instanceof ContractFunctionRevertedError)) return null
      throw e
    })
  if (!res) return null
  const data = decodeFunctionResult({ abi: dataAbi, functionName: 'data', data: res[0] })
  return data === '0x' ? null : data
}

// ERC-7930 v1 interoperable address of an EVM token: version 0x0001, chain type 0x0000 (eip155).
export function encodeEvmAsset(chainId: number, token: Address): Hex {
  const ref: number[] = []
  for (let n = chainId; n > 0; n = Math.floor(n / 256)) ref.unshift(n % 256)
  return bytesToHex(new Uint8Array([0, 1, 0, 0, ref.length, ...ref, 20, ...hexToBytes(token)]))
}

// ENSIP-31: entries concatenated; any malformed entry invalidates the whole record (throws).
export function parsePaymentPreference(data: Hex) {
  const b = hexToBytes(data)
  const entries: { chainType: number; chainId?: number; token?: Address }[] = []
  for (let i = 0; i < b.length;) {
    const refLen = b[i + 4]
    const addrLen = b[i + 5 + refLen]
    const end = i + 6 + refLen + addrLen
    if (
      refLen === undefined ||
      addrLen === undefined ||
      end > b.length ||
      b[i] !== 0 ||
      b[i + 1] !== 1 ||
      refLen + addrLen === 0
    )
      throw new Error('malformed payment-preference record')
    const chainType = (b[i + 2] << 8) | b[i + 3]
    // ENSIP-31: every entry names an asset on a specific chain (no chain reference = malformed), and an eip155
    // asset is a 20-byte token or the native coin (empty address). Any other entry voids the whole record.
    if (refLen === 0 || (chainType === 0 && addrLen !== 0 && addrLen !== 20))
      throw new Error('malformed payment-preference record')
    const ref = b.slice(i + 5, i + 5 + refLen)
    const evmToken = chainType === 0 && refLen > 0 && addrLen === 20
    entries.push({
      chainType,
      chainId: evmToken ? ref.reduce((n, x) => n * 256 + x, 0) : undefined,
      token: evmToken ? getAddress(bytesToHex(b.slice(end - 20, end))) : undefined,
    })
    i = end
  }
  return entries
}

export async function resolveKnock(name: string, rpcUrl?: string): Promise<KnockConfig> {
  const client = ensClient(rpcUrl)
  name = normalize(name)
  const [endpoint, price, pref] = await Promise.all([
    client.getEnsText({ name, key: KEYS.endpoint }),
    client.getEnsText({ name, key: KEYS.price }),
    getEnsData(client, name, KEYS.payment),
  ])
  // First EVM token entry = the recipient's preferred asset and chain.
  const asset = pref ? parsePaymentPreference(pref).find((e) => e.token) : undefined
  if (!endpoint || !price || !asset?.chainId || !asset.token)
    throw new Error(
      `${name} is missing knock records: ${KEYS.endpoint}, ${KEYS.price} and ${KEYS.payment} are required`,
    )
  const vault = await client.getEnsAddress({ name, coinType: toCoinType(asset.chainId) })
  if (!vault)
    throw new Error(`${name} has no address for chain ${asset.chainId} (coinType ${toCoinType(asset.chainId)})`)
  return { endpoint, price: BigInt(price), chainId: asset.chainId, token: asset.token, vault: getAddress(vault) }
}
