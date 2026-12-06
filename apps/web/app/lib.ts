'use client'
import { KEYS, ensClient, resolveKnock, type KnockConfig } from '@knock/sdk/resolve'
import type { ClientEvmSigner } from '@x402/evm'
import {
  createPublicClient,
  createWalletClient,
  custom,
  erc20Abi,
  formatUnits,
  getAddress,
  http,
  parseAbi,
  type Account,
  type Address,
  type Chain,
  type EIP1193Provider,
  type WalletClient,
} from 'viem'

// The only input: a name. Endpoint, price, chain, token and vault are read live from ENS.
export const defaultName = process.env.NEXT_PUBLIC_KNOCK_NAME ?? ''
const sepoliaRpc = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || undefined

export type Resolved = KnockConfig & { name: string; api: string; chain: Chain; decimals: number; symbol: string }

export async function load(name: string): Promise<Resolved> {
  const c = await resolveKnock(name, sepoliaRpc)
  // Loaded on demand: the chain table is large and only needed once a name is resolved.
  const { chainById } = await import('@knock/sdk/chains')
  const chain = chainById(c.chainId)
  if (!chain) throw new Error(`${name} asks for payment on chain ${c.chainId}, which this page does not know`)
  const pc = chainClient(chain)
  const [decimals, symbol] = await Promise.all([
    pc.readContract({ address: c.token, abi: erc20Abi, functionName: 'decimals' }),
    pc.readContract({ address: c.token, abi: erc20Abi, functionName: 'symbol' }),
  ])
  // The doorman API lives next to its x402 endpoint (agent-endpoint[x402] = <doorman>/knock).
  return { ...c, name, api: c.endpoint.replace(/\/knock\/?$/, ''), chain, decimals, symbol }
}

export const chainClient = (chain: Chain) => createPublicClient({ chain, transport: http() })

// The vault's token balance, read on the resolved chain now.
export const vaultBalance = (r: Resolved) =>
  chainClient(r.chain).readContract({ address: r.token, abi: erc20Abi, functionName: 'balanceOf', args: [r.vault] })

// Profile records beside the payment ones: ENSIP-26 agent-context and web endpoint, ENSIP-5 url and description.
export const PROFILE_KEYS = [KEYS.context, KEYS.web, 'url', 'description'] as const
export async function loadProfile(name: string) {
  const c = ensClient(sepoliaRpc)
  const values = await Promise.all(PROFILE_KEYS.map((key) => c.getEnsText({ name, key }).catch(() => null)))
  return Object.fromEntries(PROFILE_KEYS.map((k, i) => [k, values[i]])) as Record<
    (typeof PROFILE_KEYS)[number],
    string | null
  >
}
export const ensApp = (name: string) => `https://sepolia.app.ens.domains/${name}`
export const ensip = (n: number) => `https://docs.ens.domains/ensip/${n}`

// Doorman API shapes. The public feed has no ids (an id is the owner's approve-link capability).
export type Status = 'PAID' | 'DELIVERED' | 'REPLYING' | 'REFUNDED' | 'REPLIED'
export type FeedKnock = {
  sender: string
  amount: string
  status: Status
  paymentTx: string | null
  refundTxId: string | null
  refundRequestTx: string | null
  releaseTime: number | null // unix seconds: the queued refund's time lock
  actionTxs: string[]
  createdAt: number // ms
  senderEns: string | null // ENS name the doorman verified against the payer
  notifiedAt?: number | null // ms: when the owner's Telegram ping went out
  message?: string
  reply?: string
}
export type Knock = FeedKnock & {
  id: string
  claimedFrom: string
  fromName: string | null
  replyTo: string | null
  message: string
  reply: string | null
}

export const fmt = (r: Resolved, amount: bigint | string) => `${formatUnits(BigInt(amount), r.decimals)} ${r.symbol}`
export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`
export const explorerTx = (r: Resolved, hash: string) => `${r.chain.blockExplorers?.default.url}/tx/${hash}`
export const explorerAddress = (r: Resolved, a: string) => `${r.chain.blockExplorers?.default.url}/address/${a}`

export type Wallet = WalletClient & { account: Account }

export async function connectWallet(chain: Chain): Promise<Wallet> {
  // Prefer Phantom's EVM provider when present (it does not always own window.ethereum next to other wallets).
  const w = window as { ethereum?: EIP1193Provider; phantom?: { ethereum?: EIP1193Provider } }
  const eth = w.phantom?.ethereum ?? w.ethereum
  if (!eth)
    throw new Error(
      "No wallet found. Open this page in your wallet app's browser (MetaMask, Rainbow, Coinbase Wallet).",
    )
  await eth.request({ method: 'eth_requestAccounts' })
  const probe = createWalletClient({ chain, transport: custom(eth) })
  if ((await probe.getChainId()) !== chain.id) {
    try {
      await probe.switchChain({ id: chain.id })
    } catch {
      await probe.addChain({ chain })
      await probe.switchChain({ id: chain.id })
    }
  }
  // Ask again AFTER the switch: newer wallets permit accounts per network, and signing must use an address they gave.
  const [address] = await eth.request({ method: 'eth_requestAccounts' })
  const wallet = createWalletClient({ account: getAddress(address), chain, transport: custom(eth) }) as Wallet
  return wallet
}

// x402 signs an EIP-3009 authorization as EIP-712 typed data; the wallet shows it before signing.
export const x402Signer = (w: Wallet): ClientEvmSigner => ({
  address: w.account.address,
  signTypedData: (m) => w.signTypedData({ account: w.account, ...m } as Parameters<Wallet['signTypedData']>[0]),
})

// --- Additive helpers for the knock, approve and status flows.

export const FAUCET = 'https://faucet.circle.com'

// A wallet's token balance on the resolved chain: a read, no signature.
export const tokenBalance = (r: Resolved, owner: Address) =>
  chainClient(r.chain).readContract({ address: r.token, abi: erc20Abi, functionName: 'balanceOf', args: [owner] })

// The vault's owner, read on chain: the only wallet that can reply or refund.
export const vaultOwner = (r: Resolved) =>
  chainClient(r.chain).readContract({
    address: r.vault,
    abi: parseAbi(['function owner() view returns (address)']),
    functionName: 'owner',
  })

// The browser wallet, if one is injected (same lookup as connectWallet).
export const injectedWallet = () => {
  const w = window as { ethereum?: EIP1193Provider; phantom?: { ethereum?: EIP1193Provider } }
  return w.phantom?.ethereum ?? w.ethereum
}

// NEXT_PUBLIC_DEMO_KNOCKS="replied:<uuid>,refunded:<uuid>,pending:<uuid>": the builder's own real knocks.
export type DemoKind = 'replied' | 'refunded' | 'pending'
export function demoKnocks(): Partial<Record<DemoKind, string>> {
  const out: Partial<Record<DemoKind, string>> = {}
  for (const part of (process.env.NEXT_PUBLIC_DEMO_KNOCKS ?? '').split(',')) {
    const [kind, id] = part.trim().split(':')
    if (id && (kind === 'replied' || kind === 'refunded' || kind === 'pending')) out[kind] = id
  }
  return out
}

// The doorman API base for any x402 endpoint (same rule as load()).
export const apiOf = (endpoint: string) => endpoint.replace(/\/knock\/?$/, '')
