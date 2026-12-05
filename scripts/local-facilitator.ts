// Minimal x402 v2 facilitator (GET /supported, POST /verify, POST /settle) for fork tests, built from the official
// classes. Wire format = what HTTPFacilitatorClient (@x402/core/server) sends and parses: body
// { x402Version, paymentPayload, paymentRequirements }, reply = VerifyResponse / SettleResponse JSON.
// Sources: @x402/core README "Facilitator Usage"; @x402/evm README (toFacilitatorEvmSigner); HTTPFacilitatorClient in
// @x402/core dist (chunk with `var HTTPFacilitatorClient`).
// Run: FACILITATOR_RPC_URL=http://127.0.0.1:8545 FACILITATOR_KEY=0x... pnpm tsx scripts/local-facilitator.ts [port]
import { chainById } from '@knock/sdk'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createPublicClient, createWalletClient, http, publicActions, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { x402Facilitator } from '@x402/core/facilitator'
import { toFacilitatorEvmSigner } from '@x402/evm'
import { ExactEvmScheme } from '@x402/evm/exact/facilitator'

export async function startFacilitator(o: { rpcUrl: string; key: Hex; port?: number }) {
  const transport = http(o.rpcUrl)
  const chainId = await createPublicClient({ transport }).getChainId()
  const chain = chainById(chainId)
  if (!chain) throw new Error(`unknown chain ${chainId} at ${o.rpcUrl}`)
  const account = privateKeyToAccount(o.key)
  const wallet = createWalletClient({ account, chain, transport }).extend(publicActions)
  // The facilitator pays the gas for transferWithAuthorization; the payer only signs.
  const signer = toFacilitatorEvmSigner({
    address: account.address,
    getCode: (a) => wallet.getCode(a),
    readContract: (a) => wallet.readContract(a as Parameters<typeof wallet.readContract>[0]),
    verifyTypedData: (a) => wallet.verifyTypedData(a as Parameters<typeof wallet.verifyTypedData>[0]),
    writeContract: (a) => wallet.writeContract(a as Parameters<typeof wallet.writeContract>[0]),
    sendTransaction: (a) => wallet.sendTransaction(a),
    waitForTransactionReceipt: (a) => wallet.waitForTransactionReceipt(a),
  })
  const network = `eip155:${chainId}` as const
  const facilitator = new x402Facilitator().register(network, new ExactEvmScheme(signer))

  const server = createServer(async (req, res) => {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    try {
      if (req.method === 'GET' && req.url === '/supported') return send(200, facilitator.getSupported())
      if (req.method !== 'POST' || (req.url !== '/verify' && req.url !== '/settle'))
        return send(404, { error: 'not found' })
      let raw = ''
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 64_000) return send(413, { error: 'body too large' })
      }
      const { paymentPayload, paymentRequirements } = JSON.parse(raw)
      if (!paymentPayload || !paymentRequirements)
        return send(400, { error: 'paymentPayload and paymentRequirements are required' })
      // Invalid payments are a 200 with isValid/success false, as in the x402 example facilitator.
      send(
        200,
        req.url === '/verify'
          ? await facilitator.verify(paymentPayload, paymentRequirements)
          : await facilitator.settle(paymentPayload, paymentRequirements),
      )
    } catch (e) {
      send(500, { error: (e as Error).message })
    }
  })
  await new Promise<void>((r) => server.listen(o.port ?? 0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return { url, network, address: account.address, close: () => new Promise((r) => server.close(r)) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { env } = await import('@knock/sdk/env')
  const f = await startFacilitator({
    rpcUrl: env('FACILITATOR_RPC_URL'),
    key: env('FACILITATOR_KEY') as Hex,
    port: Number(process.argv[2] ?? 4022),
  })
  console.log(`x402 facilitator on ${f.url}: exact on ${f.network}, gas paid by ${f.address}`)
}
