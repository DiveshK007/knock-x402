// x402 settlement end to end on a Base Sepolia fork: anvil + local facilitator + in-process doorman + SDK payer.
// Run: pnpm tsx scripts/e2e-x402-fork.ts   (needs anvil on PATH or ANVIL=<path>; FORK_URL overrides the RPC)
// Fresh keys every run; nothing is sent to a real network.
import { knockResolved, payClient, type KnockConfig } from '@knock/sdk'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import type { AddressInfo } from 'node:net'
import {
  createPublicClient,
  createWalletClient,
  getAddress,
  http,
  isAddressEqual,
  parseAbi,
  toHex,
  type Address,
  type Hex,
  type PublicClient,
} from 'viem'
import { baseSepolia } from 'viem/chains'
import { randomBytes } from 'node:crypto'
import { generatePrivateKey, privateKeyToAccount, privateKeyToAddress } from 'viem/accounts'
import { createApp } from '../apps/doorman/app'
import { openDb, type Knock } from '../apps/doorman/db'
import { settlementChecker } from '../apps/doorman/settlement'
import { startFacilitator } from './local-facilitator'

const PORT = 8703
const FORK_URL = process.env.FORK_URL ?? 'https://sepolia.base.org'
const USDC: Address = '0x036CbD53842c5426634e7929541eC2318f3dCF7e' // Circle: Base Sepolia USDC
const PRICE = 100000n
const rpcUrl = `http://127.0.0.1:${PORT}`

const anvil = spawn(process.env.ANVIL ?? 'anvil', ['--fork-url', FORK_URL, '--port', String(PORT), '--silent'], {
  stdio: 'inherit',
})
const cleanup: (() => unknown)[] = [() => anvil.kill()]

const rpc = createPublicClient({ transport: http(rpcUrl) })
const anvilRpc = async (method: string, params: unknown[]) => {
  const r = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const j = (await r.json()) as { result?: unknown; error?: { message: string } }
  if (j.error) throw new Error(`${method}: ${j.error.message}`)
  return j.result
}
const erc20 = parseAbi([
  'function balanceOf(address) view returns (uint256)',
  'function name() view returns (string)',
  'function version() view returns (string)',
])
// EIP-3009 on USDC (FiatToken v2.2): read an authorization's state, or submit one directly.
const authAbi = parseAbi([
  'function authorizationState(address authorizer, bytes32 nonce) view returns (bool)',
  'function transferWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, bytes signature)',
  'function cancelAuthorization(address authorizer, bytes32 nonce, bytes signature)',
])
const usdc = (a: Address) => rpc.readContract({ address: USDC, abi: erc20, functionName: 'balanceOf', args: [a] })
const b64json = (h: string) => JSON.parse(Buffer.from(h, 'base64').toString())
const step = (s: string) => console.log(`\n== ${s}`)

try {
  for (let i = 0; ; i++) {
    if (await rpc.getChainId().catch(() => 0)) break
    if (i > 60) throw new Error('anvil did not start')
    await new Promise((r) => setTimeout(r, 500))
  }
  const chainId = await rpc.getChainId()
  assert.equal(chainId, 84532, 'fork is Base Sepolia')

  const payer = privateKeyToAccount(generatePrivateKey())
  const payTo = privateKeyToAddress(generatePrivateKey())
  const facilitatorKey = generatePrivateKey()
  await anvilRpc('anvil_setBalance', [privateKeyToAddress(facilitatorKey), toHex(10n ** 18n)])
  await anvilRpc('anvil_dealERC20', [payer.address, USDC, toHex(1_000_000n)])
  assert.equal(await usdc(payer.address), 1_000_000n, 'payer funded with 1 USDC on the fork')
  assert.equal(await rpc.getBalance({ address: payer.address }), 0n, 'payer holds no ETH')

  const fac = await startFacilitator({ rpcUrl, key: facilitatorKey })
  cleanup.push(fac.close)
  console.log(`facilitator ${fac.url} (${fac.network})`)

  // Doorman, in process, exactly as index.ts builds it (minus ENS and the vault).
  const [name, version] = await Promise.all([
    rpc.readContract({ address: USDC, abi: erc20, functionName: 'name' }),
    rpc.readContract({ address: USDC, abi: erc20, functionName: 'version' }),
  ])
  console.log(`token EIP-712 domain from fork: name=${name} version=${version}`)
  const db = openDb(':memory:')
  const onPaidCalls: Knock[] = []
  const config: KnockConfig = { endpoint: '', price: PRICE, chainId, token: USDC, vault: payTo }
  const app = createApp({
    config,
    payTo,
    tokenDomain: { name, version },
    facilitatorUrl: fac.url,
    db,
    onPaid: async (k) => void onPaidCalls.push(k),
    settlementOf: settlementChecker(rpc as PublicClient, USDC, payTo),
  })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  cleanup.push(() => server.close())
  config.endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/knock`

  const input = { from: payer.address, message: 'hello from the fork', public: true }
  const post = (headers: Record<string, string> = {}) =>
    fetch(config.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(input),
    })
  const rows = () => db.prepare('SELECT * FROM knocks').all() as Knock[]
  const balances = async () => ({ payer: await usdc(payer.address), payTo: await usdc(payTo) })

  step('(a) unpaid knock -> 402 with the ENS terms')
  const unpaid = await post()
  assert.equal(unpaid.status, 402)
  const required = b64json(unpaid.headers.get('payment-required')!)
  const [terms] = required.accepts
  assert.equal(terms.network, `eip155:${chainId}`)
  assert.equal(terms.amount, PRICE.toString())
  assert.ok(isAddressEqual(terms.asset, USDC) && isAddressEqual(terms.payTo, payTo))
  assert.deepEqual([terms.extra.name, terms.extra.version], [name, version])
  console.log('402 ok:', JSON.stringify(terms))

  step('(b) pay with the SDK -> 200 PAID, settled on the fork')
  let signedRequest: Request | undefined
  const recording: typeof fetch = (i, init) => {
    const req = new Request(i, init)
    if (req.headers.has('payment-signature')) signedRequest = req.clone()
    return fetch(req)
  }
  const before = await balances()
  const r = await knockResolved(config, input, payer, { fetch: recording, log: console.log })
  console.log('knock result:', { id: r.id, status: r.status, paymentTx: r.paymentTx })
  assert.equal(r.status, 'PAID')
  assert.match(r.paymentTx ?? '', /^0x[0-9a-f]{64}$/, 'PAYMENT-RESPONSE carries the settlement tx hash')
  const receipt = await rpc.getTransactionReceipt({ hash: r.paymentTx as Hex })
  assert.equal(receipt.status, 'success')
  assert.ok(isAddressEqual(receipt.from, fac.address), 'facilitator paid the gas')
  const after = await balances()
  assert.equal(after.payTo - before.payTo, PRICE, 'payTo +price')
  assert.equal(before.payer - after.payer, PRICE, 'payer -price')
  const [row] = rows()
  assert.equal(rows().length, 1)
  assert.equal(row.id, r.id)
  assert.equal(row.status, 'PAID')
  assert.equal(row.paymentTx, r.paymentTx)
  assert.equal(row.sender, getAddress(payer.address))
  assert.equal(row.amount, PRICE.toString())
  assert.equal(onPaidCalls.length, 1, 'onPaid called once')
  assert.deepEqual(onPaidCalls[0], row, 'onPaid got the PAID row')

  step('(c) replay the exact same signed request -> refused, nothing settled')
  const replay = await fetch(signedRequest!)
  console.log(`replay: HTTP ${replay.status} ${await replay.text()}`)
  assert.notEqual(replay.status, 200)
  assert.deepEqual(await balances(), after)
  assert.equal(rows().length, 1)
  assert.equal(onPaidCalls.length, 1)

  step('(d) terms that differ from ENS are never signed; a payment signed for another payTo is refused')
  const other = privateKeyToAddress(generatePrivateKey())
  for (const wrong of [{ vault: other }, { price: PRICE - 1n }, { price: PRICE + 1n }])
    await assert.rejects(knockResolved({ ...config, ...wrong }, input, payer), /do not match the ENS records/)
  const forged = await payClient({ ...config, vault: other }, payer).createPaymentPayload({
    ...required,
    accepts: [{ ...terms, payTo: other }],
  })
  const forgedRes = await post({ 'payment-signature': Buffer.from(JSON.stringify(forged)).toString('base64') })
  console.log(`payment signed for another payTo: HTTP ${forgedRes.status}`)
  assert.equal(forgedRes.status, 402)
  assert.deepEqual(await balances(), after)
  assert.equal(rows().length, 1)

  step('(e) the same fresh payment submitted twice concurrently -> at most one settles')
  const fresh = await payClient(config, payer).createPaymentPayload(required)
  const header = { 'payment-signature': Buffer.from(JSON.stringify(fresh)).toString('base64') }
  const both = await Promise.all([post(header), post(header)])
  const statuses = both.map((x) => x.status)
  console.log(`concurrent: HTTP ${statuses.join(', ')}; ${await Promise.all(both.map((x) => x.text()))}`)
  assert.equal(statuses.filter((s) => s === 200).length, 1, 'exactly one of the two is accepted')
  const final = await balances()
  assert.equal(final.payTo - after.payTo, PRICE, 'settled once')
  assert.equal(after.payer - final.payer, PRICE, 'charged once')
  const nonce = (fresh.payload as { authorization: { nonce: string } }).authorization.nonce
  const dup = rows().filter((k) => k.paymentNonce === nonce)
  assert.equal(dup.length, 1)
  assert.equal(dup[0].status, 'PAID')
  assert.equal(onPaidCalls.length, 2)

  step(
    '(f) settlement fails (facilitator has no gas) -> 402, knock kept hidden; the same payment works once it can settle',
  )
  await anvilRpc('anvil_setBalance', [fac.address, '0x0'])
  const retry = await payClient(config, payer).createPaymentPayload(required)
  const retryHeader = { 'payment-signature': Buffer.from(JSON.stringify(retry)).toString('base64') }
  const failed = await post(retryHeader)
  console.log(`settle failure: HTTP ${failed.status} ${await failed.text()}`)
  assert.equal(failed.status, 402)
  assert.deepEqual(await balances(), final)
  // Kept, not deleted: a failed settle call does not prove the money did not move. Hidden until it settles.
  assert.equal(rows().length, 3)
  assert.equal(rows()[2].status, 'VERIFIED')
  await anvilRpc('anvil_setBalance', [fac.address, toHex(10n ** 18n)])
  const retried = await post(retryHeader)
  console.log(`same payment after gas restored: HTTP ${retried.status} ${await retried.text()}`)
  assert.equal(retried.status, 200, 'a failed settlement does not burn the nonce')
  assert.equal(final.payer - (await usdc(payer.address)), PRICE)
  assert.equal(rows().length, 3, 'the retry settled the same knock, no duplicate')
  assert.equal(rows()[2].status, 'PAID')

  step('(g) reconcile: a stale unsettled knock whose payment landed anyway becomes PAID; an unused one is dropped')
  const landed = await payClient(config, payer).createPaymentPayload(required)
  const a = (landed.payload as { authorization: Record<string, string>; signature: Hex }).authorization
  const sig = (landed.payload as { signature: Hex }).signature
  const relayer = privateKeyToAccount(facilitatorKey) // anyone may submit an EIP-3009 authorization
  const settledBehindOurBack = await createWalletClient({
    account: relayer,
    chain: baseSepolia,
    transport: http(rpcUrl),
  }).writeContract({
    address: USDC,
    abi: authAbi,
    functionName: 'transferWithAuthorization',
    args: [
      a.from as Address,
      a.to as Address,
      BigInt(a.value),
      BigInt(a.validAfter),
      BigInt(a.validBefore),
      a.nonce as Hex,
      sig,
    ],
  })
  await rpc.waitForTransactionReceipt({ hash: settledBehindOurBack })
  const old = Date.now() - 11 * 60 * 1000
  const addRow =
    db.prepare(`INSERT INTO knocks (id, sender, claimedFrom, message, amount, paymentNonce, status, createdAt)
    VALUES (?, ?, 'x', 'm', ?, ?, 'VERIFIED', ?)`)
  addRow.run('g-landed', payer.address, PRICE.toString(), a.nonce, old)
  addRow.run('g-unused', payer.address, PRICE.toString(), toHex(randomBytes(32)), old)
  addRow.run('g-young', payer.address, PRICE.toString(), toHex(randomBytes(32)), Date.now()) // still settleable: keep
  // The attack: settlement failed, then the payer cancels the authorization (sets authorizationState too).
  const cancelNonce = toHex(randomBytes(32))
  const cancelSig = await payer.signTypedData({
    domain: { name, version, chainId, verifyingContract: USDC },
    types: {
      CancelAuthorization: [
        { name: 'authorizer', type: 'address' },
        { name: 'nonce', type: 'bytes32' },
      ],
    },
    primaryType: 'CancelAuthorization',
    message: { authorizer: payer.address, nonce: cancelNonce },
  })
  const cancelTx = await createWalletClient({
    account: relayer,
    chain: baseSepolia,
    transport: http(rpcUrl),
  }).writeContract({
    address: USDC,
    abi: authAbi,
    functionName: 'cancelAuthorization',
    args: [payer.address, cancelNonce, cancelSig],
  })
  await rpc.waitForTransactionReceipt({ hash: cancelTx })
  assert.equal(
    await rpc.readContract({
      address: USDC,
      abi: authAbi,
      functionName: 'authorizationState',
      args: [payer.address, cancelNonce],
    }),
    true,
    'a cancelled authorization reads as used',
  )
  addRow.run('g-cancelled', payer.address, PRICE.toString(), cancelNonce, old)
  const calls = onPaidCalls.length
  await app.reconcile()
  const byId = (id: string) => rows().find((k) => k.id === id)
  assert.equal(byId('g-landed')?.status, 'PAID', 'landed payment recovered')
  const paidRows = rows().filter((k) => k.status === 'PAID').length // the stub onPaid never moves rows past PAID
  assert.equal(onPaidCalls.length, calls + paidRows, 'onPaid once per PAID row, including the recovered one')
  assert.ok(onPaidCalls.slice(calls).some((k) => k.id === 'g-landed'))
  assert.equal(byId('g-unused'), undefined, 'expired unused authorization dropped')
  assert.equal(byId('g-young')?.status, 'VERIFIED', 'recent unsettled knock left alone')
  assert.equal(byId('g-cancelled'), undefined, 'a cancelled (never paid) authorization is dropped, not refunded')
  assert.equal(byId('g-landed')?.paymentTx, settledBehindOurBack, 'recovered knock records the real payment tx')

  console.log('\nPASS: x402 fork e2e')
} catch (e) {
  console.error('\nFAIL:', e)
  process.exitCode = 1
} finally {
  for (const c of cleanup.reverse()) await c()
}
