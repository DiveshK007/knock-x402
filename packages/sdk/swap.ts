// Issue 9: when the sender lacks the token a name asks for, buy exactly the missing amount with native ETH
// through the Uniswap API, then pay. Server-side only: the API key must never ship to a browser.
// Sources (checked 2026-12-05): developers.uniswap.org/docs/trading/swapping-api/supported-chains (Base Sepolia
// is API-accessible), .../start-building/integration-guide (x-api-key, /quote, /swap, TransactionRequest),
// trade-api.gateway.uniswap.org/v1/api.json (QuoteRequest, ClassicQuote.quoteId, QuoteResponse.swapTransaction).
import {
  createPublicClient,
  createWalletClient,
  parseEther,
  erc20Abi,
  http,
  isAddressEqual,
  zeroAddress,
  type Account,
  type Chain,
  type Hex,
  type WalletClient,
} from 'viem'
import { chainById } from './chains'
import type { KnockConfig } from './resolve'

type Tx = { to: Hex; data: Hex; value: string; chainId: number; gasLimit?: string }
type QuoteResponse = {
  routing: string
  quote: { quoteId?: string; input?: { amount: string } }
  permitData: unknown
  swapTransaction?: Tx
}

export type SwapOptions = {
  apiUrl: string
  apiKey: string
  maxEthIn: bigint // never spend more native ETH than this on one top-up
  rpcUrl?: string
  log?: (line: string) => void
}

async function api<T>(o: SwapOptions, path: string, body: unknown): Promise<T> {
  const res = await fetch(`${o.apiUrl.replace(/\/$/, '')}${path}`, {
    method: 'POST',
    headers: { 'x-api-key': o.apiKey, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`Uniswap ${path} HTTP ${res.status}: ${data.detail ?? data.errorCode ?? res.statusText}`)
  return data as T
}

/** Swaps native ETH for exactly `amountOut` of the knock token. Returns the quote id and swap tx hash. */
export async function swapForToken(
  config: KnockConfig,
  wallet: WalletClient & { account: Account },
  amountOut: bigint,
  o: SwapOptions,
) {
  const log = o.log ?? (() => {})
  const q = await api<QuoteResponse>(o, '/quote', {
    type: 'EXACT_OUTPUT',
    amount: amountOut.toString(),
    tokenIn: zeroAddress, // native ETH: no approval or Permit2 signature needed
    tokenOut: config.token,
    tokenInChainId: config.chainId,
    tokenOutChainId: config.chainId,
    swapper: wallet.account.address,
    slippageTolerance: 2.5, // percent; testnet pools are thin
  })
  log(
    `Uniswap quote ${q.quote.quoteId ?? '(no id)'} (${q.routing}): ${q.quote.input?.amount ?? '?'} wei ETH -> ${amountOut} token units`,
  )
  if (q.routing !== 'CLASSIC') throw new Error(`expected a CLASSIC (AMM) route on testnet, got ${q.routing}`)
  if (q.permitData) throw new Error('unexpected Permit2 data for a native ETH input')
  const tx = q.swapTransaction ?? (await api<{ swap: Tx }>(o, '/swap', { quote: q.quote })).swap
  // Never broadcast an empty or foreign-chain tx (integration guide: "data must always be present").
  if (BigInt(tx?.value ?? 0) > o.maxEthIn)
    throw new Error(`swap needs ${tx.value} wei, above the ${o.maxEthIn} wei ceiling (SWAP_MAX_ETH)`)
  if (!tx?.data || tx.data === '0x' || tx.chainId !== config.chainId)
    throw new Error('Uniswap returned an invalid swap transaction')
  const chain: Chain | undefined = chainById(config.chainId)
  const hash = await wallet.sendTransaction({
    account: wallet.account,
    chain,
    to: tx.to,
    data: tx.data,
    value: BigInt(tx.value),
    ...(tx.gasLimit ? { gas: BigInt(tx.gasLimit) } : {}),
  })
  const receipt = await createPublicClient({ chain, transport: http(o.rpcUrl || undefined) }).waitForTransactionReceipt(
    { hash },
  )
  if (receipt.status !== 'success') throw new Error(`swap reverted: ${hash}`)
  log(`swap tx ${hash}`)
  return { quoteId: q.quote.quoteId, hash }
}

/** Tops the sender up to the knock price if needed. Returns the swap, or undefined when the balance was enough. */
export async function ensureBalance(config: KnockConfig, wallet: WalletClient & { account: Account }, o: SwapOptions) {
  const chain: Chain | undefined = chainById(config.chainId)
  const pc = createPublicClient({ chain, transport: http(o.rpcUrl || undefined) })
  const balance = await pc.readContract({
    address: config.token,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [wallet.account.address],
  })
  if (balance >= config.price) return undefined
  o.log?.(`balance ${balance} < price ${config.price}: buying the difference on Uniswap`)
  if (isAddressEqual(config.token, zeroAddress)) throw new Error('knock token is native ETH: nothing to swap')
  return swapForToken(config, wallet, config.price - balance, o)
}

/** CLI/MCP top-up from env (UNISWAP_API_KEY, UNISWAP_API_URL, SWAP_MAX_ETH), on the name's own chain and its RPC. */
export function topUp(config: KnockConfig, account: Account, log?: (line: string) => void) {
  const chain: Chain | undefined = chainById(config.chainId)
  const wallet = createWalletClient({ account, chain, transport: http() })
  return ensureBalance(config, wallet, {
    apiUrl: process.env.UNISWAP_API_URL || '',
    apiKey: process.env.UNISWAP_API_KEY || '',
    maxEthIn: parseEther(process.env.SWAP_MAX_ETH || '0.01'),
    log,
  })
}
