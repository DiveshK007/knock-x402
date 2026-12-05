// ENS as the identity layer for agents (browser-safe).
// - senderIdentity: who knocked, verified against the wallet that actually paid.
// - verifyAgentRegistration: an ERC-8004 agent entry and an ENS name vouch for each other (ENSIP-25).
// Sources: https://docs.ens.domains/ensip/25, https://eips.ethereum.org/EIPS/eip-8004, ENSIP-19 (primary names).
import { isAddressEqual, parseAbi, type Address } from 'viem'
import { normalize } from 'viem/ens'
import { encodeEvmAsset, ensClient } from './resolve'

type EnsClient = ReturnType<typeof ensClient>

/**
 * The payer's ENS identity, or null. A claimed name counts only if it resolves to the payer (forward check);
 * otherwise the payer's primary name is used (the Universal Resolver verifies it resolves back).
 */
export async function senderIdentity(client: EnsClient, claimedFrom: string, payer: Address) {
  if (claimedFrom.includes('.') && !claimedFrom.startsWith('0x')) {
    try {
      const name = normalize(claimedFrom)
      const addr = await client.getEnsAddress({ name })
      if (addr && isAddressEqual(addr, payer)) return { name, how: 'claimed name resolves to the payer' as const }
    } catch {} // not a valid / resolvable name: fall through
  }
  const primary = await client.getEnsName({ address: payer }).catch(() => null)
  return primary ? { name: primary, how: 'primary name of the payer' as const } : null
}

/** ERC-8004 agent reference as CAIP-style "eip155:<chainId>:<registry>:<agentId>". */
export function parseAgentRef(ref: string) {
  const [ns, chain, registry, id] = ref.split(':')
  if (ns !== 'eip155' || !chain || !registry || !id) return undefined
  return { chainId: Number(chain), registry: registry as Address, agentId: BigInt(id) }
}

export const agentRegistrationKey = (chainId: number, registry: Address, agentId: bigint) =>
  `agent-registration[${encodeEvmAsset(chainId, registry)}][${agentId}]`

/** ENSIP-25 check: the name carries a non-empty agent-registration record for this registry entry. */
export async function verifyAgentRegistration(client: EnsClient, name: string, ref: string) {
  const a = parseAgentRef(ref)
  if (!a) return { verified: false as const, key: '' }
  const key = agentRegistrationKey(a.chainId, a.registry, a.agentId)
  const value = await client.getEnsText({ name: normalize(name), key }).catch(() => null)
  return { verified: Boolean(value), key, ...a }
}

export const erc8004Abi = parseAbi([
  'function ownerOf(uint256 tokenId) view returns (address)',
  'function tokenURI(uint256 tokenId) view returns (string)',
])
