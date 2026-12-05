// The website's payment path without a browser: viem wallet client over an EIP-1193 provider (custom transport),
// wrapped by the site's x402Signer, paying through the SDK. The provider signs eth_signTypedData_v4 JSON exactly as
// MetaMask/Phantom receive it. Run: pnpm knock:browser-path [name] (pays from SENDER_KEY)
import '@knock/sdk/env'
import { knock } from '@knock/sdk'
import { createWalletClient, custom, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { x402Signer, type Wallet } from '../apps/web/app/lib'

const key = process.env.SENDER_KEY as Hex
const signer = privateKeyToAccount(key)
const requests: string[] = []
const eth = {
  async request({ method, params }: { method: string; params?: unknown[] }) {
    requests.push(method)
    if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [signer.address]
    if (method === 'eth_signTypedData_v4') {
      const [addr, json] = params as [string, string]
      if (addr.toLowerCase() !== signer.address.toLowerCase()) throw new Error('wrong account')
      const td = JSON.parse(json) // what the wallet sees: strings, EIP712Domain included
      const { EIP712Domain, ...types } = td.types
      return signer.signTypedData({ domain: td.domain, types, primaryType: td.primaryType, message: td.message })
    }
    throw new Error(`unsupported ${method}`)
  },
}
const wallet = createWalletClient({ account: signer.address, transport: custom(eth) }) as unknown as Wallet
const res = await knock(
  process.argv[2] ?? 'divesh.eth',
  { from: signer.address, message: "Paid from the website's browser signer path (EIP-1193 eth_signTypedData_v4)" },
  x402Signer(wallet),
  {
    rpcUrl: process.env.SEPOLIA_RPC_URL,
  },
)
console.log(res.status, res.id, res.paymentTx, '| provider calls:', [...new Set(requests)].join(', '))
