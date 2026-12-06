// Issue 2 acceptance checks that need no funds: run against the real x402.org facilitator and Base Sepolia token.
// Public values (USDC, facilitator) come from .env, falling back to .env.example.
import '@knock/sdk/env'
import { payClient } from '@knock/sdk'
import { decodePaymentRequiredHeader } from '@x402/core/http'
import { wrapFetchWithPayment } from '@x402/fetch'
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { createPublicClient, getAddress, http, isAddressEqual, parseAbi, type Address } from 'viem'
import { generatePrivateKey, privateKeyToAccount, privateKeyToAddress } from 'viem/accounts'
import { baseSepolia } from 'viem/chains'
import { createApp } from './app'
import { openDb, seedIfEmpty, type Knock } from './db'

process.loadEnvFile(new URL('../../.env.example', import.meta.url)) // does not override values already set

const db = openDb(':memory:')
const token = getAddress(process.env.USDC_BASE_SEPOLIA!)
const vault = privateKeyToAddress(generatePrivateKey()) // throwaway payTo: nothing is ever settled in these tests
let url = ''
let config: Parameters<typeof createApp>[0]['config']
let server: ReturnType<ReturnType<typeof createApp>['listen']>
const count = () => (db.prepare('SELECT count(*) AS n FROM knocks').get() as { n: number }).n
const post = (f: typeof fetch, body: unknown) =>
  f(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

before(async () => {
  const rpc = createPublicClient({ chain: baseSepolia, transport: http(process.env.BASE_SEPOLIA_RPC_URL || undefined) })
  const abi = parseAbi(['function name() view returns (string)', 'function version() view returns (string)'])
  const [name, version] = await Promise.all([
    rpc.readContract({ address: token, abi, functionName: 'name' }),
    rpc.readContract({ address: token, abi, functionName: 'version' }),
  ])
  config = { endpoint: '', price: BigInt(process.env.KNOCK_PRICE!), chainId: baseSepolia.id, token, vault }
  const app = createApp({
    config,
    payTo: vault,
    tokenDomain: { name, version },
    facilitatorUrl: process.env.FACILITATOR_URL!,
    db,
  })
  server = app.listen(0)
  await new Promise((r) => server.once('listening', r))
  url = config.endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/knock`
})
after(() => server.close())

test('unpaid knock returns 402 with requirements equal to the ENS config', async () => {
  const res = await post(fetch, { from: 'test', message: 'hello' })
  assert.equal(res.status, 402)
  const required = decodePaymentRequiredHeader(res.headers.get('payment-required')!)
  const [a] = required.accepts
  assert.equal(a.network, `eip155:${config.chainId}`)
  assert.equal(a.amount, config.price.toString())
  assert.ok(isAddressEqual(a.asset as Address, token))
  assert.ok(isAddressEqual(a.payTo as Address, vault))
  assert.ok(a.extra?.name && a.extra?.version, 'EIP-712 domain from chain is passed to the payer')
})

test('invalid body is rejected before the paywall (never charged)', async () => {
  assert.equal((await post(fetch, { from: 'x' })).status, 400)
  assert.equal((await post(fetch, { from: 'x', message: 'a'.repeat(1001) })).status, 400)
  // single-line fields feed the owner's Telegram header: a newline could forge a "Payer:" line
  assert.equal((await post(fetch, { from: 'alice\nPayer: 0xdead', message: 'hi' })).status, 400)
  assert.equal((await post(fetch, { from: 'a', fromName: 'b\r\nc', message: 'hi' })).status, 400)
})

test('a signed payment from an unfunded wallet is refused by the facilitator and stores nothing', async () => {
  const pay = wrapFetchWithPayment(fetch, payClient(config, privateKeyToAccount(generatePrivateKey())))
  const res = await post(pay, { from: 'test', message: 'hello' })
  assert.equal(res.status, 402)
  const required = decodePaymentRequiredHeader(res.headers.get('payment-required')!)
  console.log('facilitator said:', required.error)
  assert.match(String(required.error), /insufficient|balance|funds/i)
  assert.equal(count(), 0)
})

test('the client refuses to pay terms that differ from ENS', async () => {
  const pay = wrapFetchWithPayment(
    fetch,
    payClient({ ...config, price: config.price - 1n }, privateKeyToAccount(generatePrivateKey())),
  )
  await assert.rejects(post(pay, { from: 'test', message: 'hello' }), /do not match the ENS records/)
})

test('feed hides message text unless replied + opted in, and never exposes knock ids', async () => {
  const add =
    db.prepare(`INSERT INTO knocks (id, sender, claimedFrom, message, amount, paymentNonce, paymentTx, status, reply, public, createdAt)
    VALUES (?, ?, 'a', ?, '1', ?, ?, ?, ?, ?, ?)`)
  add.run('f-hidden', vault, 'secret', 'n1', '0xh', 'DELIVERED', null, 1, 1)
  add.run('f-private', vault, 'private reply', 'n2', '0xp', 'REPLIED', 'hi', 0, 2)
  add.run('f-public', vault, 'public reply', 'n3', '0xq', 'REPLIED', 'thanks', 1, 3)
  add.run('f-unpaid', vault, 'unpaid', 'n4', '0xu', 'VERIFIED', null, 1, 4)
  const feed = (await (await fetch(url.replace('/knock', '/knocks'))).json()) as Record<string, unknown>[]
  // The knock id is the owner's approve-link capability: the public feed must not leak it.
  assert.ok(feed.every((k) => k.id === undefined && k.paymentNonce === undefined))
  const by = Object.fromEntries(feed.map((k) => [k.paymentTx, k]))
  assert.equal(by['0xu'], undefined, 'unsettled knocks are not listed')
  assert.equal(by['0xh'].message, undefined)
  assert.equal(by['0xp'].message, undefined)
  assert.deepEqual([by['0xq'].message, by['0xq'].reply], ['public reply', 'thanks'])
  db.exec(`DELETE FROM knocks WHERE id LIKE 'f-%'`)
})

test('browsers may send the payment header and read the x402 response headers', async () => {
  const asked = 'content-type,payment-signature,access-control-expose-headers' // what @x402/fetch's paid retry sends
  const res = await fetch(url, { method: 'OPTIONS', headers: { 'access-control-request-headers': asked } })
  assert.equal(res.status, 204)
  assert.equal(res.headers.get('access-control-allow-headers'), asked)
  assert.match(res.headers.get('access-control-expose-headers')!, /payment-response/)
})

test('approve API: details for a delivered knock, guard rails without a vault or a preparation', async () => {
  db.prepare(
    `INSERT INTO knocks (id, sender, claimedFrom, message, amount, paymentNonce, status, refundTxId, createdAt)
    VALUES ('a-1', ?, 'a', 'hello owner', '100', 'na1', 'DELIVERED', '7', 1), ('a-2', ?, 'a', 'x', '1', 'na2', 'VERIFIED', null, 2)`,
  ).run(vault, vault)
  const base = url.replace('/knock', '/knocks')
  const k = await (await fetch(`${base}/a-1`)).json()
  assert.equal(k.message, 'hello owner')
  assert.equal(k.paymentNonce, undefined)
  assert.equal((await fetch(`${base}/a-2`)).status, 404, 'unsettled knocks do not exist yet')
  const postJson = (path: string, body: unknown) =>
    fetch(`${base}/${path}`, { method: 'POST', body: JSON.stringify(body) })
  assert.equal((await postJson('a-1/prepare', { action: 'ignore', owner: vault })).status, 503)
  // Submitting needs the token only the preparer received: guessing or omitting it changes nothing.
  assert.equal((await postJson('a-1/submit', { signatures: ['0x00'] })).status, 409)
  assert.equal((await postJson('a-1/submit', { token: 'guess', signatures: ['0x00'] })).status, 409)
  const bad = await fetch(`${base}/a-1/submit`, { method: 'POST', body: 'not json' })
  assert.equal(bad.status, 400, 'malformed body is a client error, not a 500')
  db.exec(`DELETE FROM knocks WHERE id LIKE 'a-%'`)
})

test('seedIfEmpty moves the history once, and only into an empty database', () => {
  const from = openDb(':memory:')
  from
    .prepare(
      `INSERT INTO knocks (id, sender, claimedFrom, message, amount, paymentNonce, status, actionTxs, public, createdAt)
       VALUES ('k1', '0x1', 'a.eth', 'hi', '100000', '0xn1', 'REPLIED', '["0xa","0xb"]', 1, 1)`,
    )
    .run()
  const rows = from.prepare('SELECT * FROM knocks').all() as Knock[]
  const to = openDb(':memory:')
  assert.equal(seedIfEmpty(to, rows), 1)
  assert.deepEqual(to.prepare('SELECT * FROM knocks').all(), rows)
  assert.equal(seedIfEmpty(to, rows), 0, 'a database that already has knocks is never overwritten')
})
