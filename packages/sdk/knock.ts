// x402 v2 client. Source: @x402/fetch README (github.com/x402-foundation/x402, v2.33.0).
import type { ClientEvmSigner } from '@x402/evm'
import { ExactEvmScheme } from '@x402/evm/exact/client'
import { decodePaymentResponseHeader, wrapFetchWithPayment, x402Client } from '@x402/fetch'
import { isAddressEqual, type Address } from 'viem'
import * as chains from 'viem/chains'
import { resolveKnock, type KnockConfig } from './resolve'

export type KnockInput = { from: string; message: string; fromName?: string; replyTo?: string; public?: boolean }
export type KnockResult = { id: string; status: string; paymentTx?: string; config: KnockConfig }

export const chainById = (id: number) => Object.values(chains).find((c) => c.id === id)
export const txUrl = (chainId: number, hash: string) =>
  `${chainById(chainId)?.blockExplorers?.default.url ?? `chain ${chainId}:`}/tx/${hash}`

// Pays exactly what the name's ENS records say. The endpoint cannot change price, token, chain or recipient.
export function payClient(config: KnockConfig, signer: ClientEvmSigner, onPay?: (amount: string) => void) {
  const network = `eip155:${config.chainId}` as const
  return new x402Client((_, accepts) => {
    const match = accepts.find(
      (a) =>
        a.network === network &&
        isAddressEqual(a.asset as Address, config.token) &&
        isAddressEqual(a.payTo as Address, config.vault) &&
        BigInt(a.amount) === config.price,
    )
    if (!match) throw new Error(`${config.endpoint} asked for payment terms that do not match the ENS records`)
    onPay?.(match.amount)
    return match
  }).register(network, new ExactEvmScheme(signer))
}

export async function knock(
  name: string,
  input: KnockInput,
  signer: ClientEvmSigner,
  opts: { rpcUrl?: string; log?: (line: string) => void; fetch?: typeof fetch } = {},
): Promise<KnockResult> {
  const config = await resolveKnock(name, opts.rpcUrl)
  opts.log?.(
    `resolved ${name} from ENS: ${config.endpoint}, ${config.price} base units of ${config.token} on chain ${config.chainId}, vault ${config.vault}`,
  )
  return knockResolved(config, input, signer, opts)
}

// knock() after the ENS lookup: pays exactly `config`. Also used by the fork test, which has no ENS.
export async function knockResolved(
  config: KnockConfig,
  input: KnockInput,
  signer: ClientEvmSigner,
  opts: { log?: (line: string) => void; fetch?: typeof fetch } = {},
): Promise<KnockResult> {
  const { log = () => {} } = opts
  const pay = wrapFetchWithPayment(
    opts.fetch ?? fetch,
    payClient(config, signer, (amount) => log(`402 Payment Required: signing ${amount} base units to ${config.vault}`)),
  )
  const res = await pay(config.endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`knock failed: HTTP ${res.status} ${JSON.stringify(body)}`)
  const header = res.headers.get('PAYMENT-RESPONSE')
  return { ...body, paymentTx: header ? decodePaymentResponseHeader(header).transaction : undefined, config }
}
