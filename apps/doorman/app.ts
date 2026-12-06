// x402 v2 server. Source: @x402/express README (github.com/x402-foundation/x402, v2.33.0).
import type { KnockConfig } from '@knock/sdk'
import { HTTPFacilitatorClient } from '@x402/core/server'
import { decodePaymentSignatureHeader } from '@x402/core/http'
import type { PaymentPayload } from '@x402/core/types'
import { ExactEvmScheme } from '@x402/evm/exact/server'
import { paymentMiddleware, x402ResourceServer } from '@x402/express'
import express, { type RequestHandler } from 'express'
import { randomUUID } from 'node:crypto'
import { getAddress, type Address, type Hex } from 'viem'
import { mountApprove } from './approve'
import type { Db, Knock } from './db'
import type { Vault } from '@knock/sdk/vault'

export type DoormanOptions = {
  config: KnockConfig // resolved from the doorman's own ENS name at boot
  payTo: Address
  tokenDomain: { name: string; version: string } // EIP-712 domain of the token, read from chain
  facilitatorUrl: string
  db: Db
  vault?: Vault // Issue 3+: the Bloxchain account; without it, knocks are paid but nothing is refundable
  onPaid?: (k: Knock) => Promise<void> // Issue 4: vault refund request + Telegram (must be idempotent)
  // For reconcile(): the payment tx of an unsettled knock, null if it provably never paid (see settlement.ts).
  settlementOf?: (k: Knock) => Promise<Hex | null>
}

// An exact-EVM authorization is valid for maxTimeoutSeconds (300 s by default); past this, unused means never.
const SETTLE_WINDOW_MS = 10 * 60 * 1000

export const errMsg = (e: unknown) => (e as { shortMessage?: string }).shortMessage ?? (e as Error).message

// EIP-3009 authorization inside an exact-EVM payload.
const authOf = (p: PaymentPayload) =>
  (p.payload as { authorization?: { from: string; to: string; nonce: string; value: string } }).authorization

const str = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max
// Single-line fields end up in the owner's Telegram header: no newlines or other control characters.
const line = (v: unknown, max: number) => str(v, max) && !/[\u0000-\u001f\u007f]/.test(v as string)
const optBool = (v: unknown) => v === undefined || typeof v === 'boolean'

// Runs before the paywall, so a bad body is never charged.
const validate: RequestHandler = (req, res, next) => {
  const b = req.body ?? {}
  if (!line(b.from, 200)) return void res.status(400).json({ error: '"from" is required (one line, max 200 chars)' })
  if (!str(b.message, 1000)) return void res.status(400).json({ error: '"message" is required (max 1000 chars)' })
  if (!(b.fromName === undefined || line(b.fromName, 100)))
    return void res.status(400).json({ error: '"fromName" is one line, max 100 chars' })
  if (!(b.replyTo === undefined || line(b.replyTo, 200)))
    return void res.status(400).json({ error: '"replyTo" is one line, max 200 chars' })
  if (!optBool(b.public)) return void res.status(400).json({ error: '"public" must be a boolean' })
  next()
}

export function createApp(o: DoormanOptions) {
  const { db, config } = o
  const network = `eip155:${config.chainId}` as const
  const markPaid = db.prepare(
    `UPDATE knocks SET paymentTx = ?, status = 'PAID' WHERE paymentNonce = ? AND status = 'VERIFIED'`,
  )
  const byNonce = db.prepare<[string], Knock>('SELECT * FROM knocks WHERE paymentNonce = ?')
  const staleUnsettled = db.prepare<[number], Knock>(`SELECT * FROM knocks WHERE status = 'VERIFIED' AND createdAt < ?`)
  const unfinished = db.prepare<[], Knock>(
    `SELECT * FROM knocks WHERE status = 'PAID' OR (status = 'DELIVERED' AND notifiedAt IS NULL)`,
  )
  const dropById = db.prepare(`DELETE FROM knocks WHERE id = ? AND status = 'VERIFIED'`)
  // Log the message only: error objects can carry URLs with secrets (Telegram bot token, RPC API keys).
  const paid = (k: Knock) =>
    o.onPaid?.(k).catch((e) => console.error(`knock ${k.id}: after-payment step failed: ${errMsg(e)}`))
  const insert =
    db.prepare(`INSERT INTO knocks (id, sender, claimedFrom, fromName, replyTo, message, amount, paymentNonce, status, createdAt, public)
    VALUES (@id, @sender, @claimedFrom, @fromName, @replyTo, @message, @amount, @paymentNonce, 'VERIFIED', @createdAt, @public)`)

  const server = new x402ResourceServer(new HTTPFacilitatorClient({ url: o.facilitatorUrl }))
    .register(network, new ExactEvmScheme())
    .onAfterSettle(async ({ paymentPayload, result }) => {
      const nonce = authOf(paymentPayload as PaymentPayload)?.nonce
      if (!nonce || !markPaid.run(result.transaction, nonce).changes) return
      paid(byNonce.get(nonce)!)
    })
  // A failed settle is NOT proof the money did not move (timeouts, settlement_pending): the row stays VERIFIED
  // (hidden, the client got 402) until reconcile() reads the authorization on chain.

  // Run at boot and on a timer: finish knocks that a crash, timeout or RPC error left half-done.
  async function reconcile(now = Date.now()) {
    for (const k of staleUnsettled.all(now - SETTLE_WINDOW_MS)) {
      const tx = await o.settlementOf?.(k).catch(() => undefined) // undefined: RPC trouble, try next time
      if (tx === null)
        dropById.run(k.id) // never paid while the authorization was valid
      else if (tx) markPaid.run(tx, k.paymentNonce) // delivered by the loop below
    }
    for (const k of unfinished.all()) await paid(k)
  }

  const paywall = paymentMiddleware(
    {
      'POST /knock': {
        accepts: [
          {
            scheme: 'exact',
            network,
            payTo: o.payTo,
            price: { amount: config.price.toString(), asset: config.token, extra: o.tokenDomain },
          },
        ],
        description: 'Knock: deliver one message. Ignored knocks are refunded.',
        mimeType: 'application/json',
      },
    },
    server,
  )

  const app = express()
  // Hosts (Render, the Cloudflare tunnel) terminate TLS: take the scheme from X-Forwarded-Proto so the x402 resource
  // URL is https. Nothing here uses the client IP, so trusting the proxy headers changes nothing else.
  app.set('trust proxy', true)
  // Browsers pay from another origin: allow the x402 headers in and let the client read them back.
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    // Echo the preflight's list: @x402/fetch's paid retry also sends Access-Control-Expose-Headers as a request header.
    res.setHeader(
      'Access-Control-Allow-Headers',
      req.header('access-control-request-headers') ?? 'content-type, payment-signature, x-payment',
    )
    res.setHeader('Access-Control-Expose-Headers', 'payment-required, payment-response, x-payment-response')
    if (req.method === 'OPTIONS') return void res.sendStatus(204)
    next()
  })
  app.post('/knock', express.json({ limit: '8kb' }), validate, paywall, (req, res) => {
    // Only reached with a facilitator-verified payment; settlement runs after this responds.
    const payload = decodePaymentSignatureHeader(String(req.header('payment-signature') ?? req.header('x-payment')))
    const auth = authOf(payload)
    // The facilitator settles whichever authorization type the payload carries (Permit2 wins if present), but we
    // record sender/amount/nonce from the EIP-3009 one: accept only plain EIP-3009 that pays exactly our terms.
    // A 4xx here makes the middleware cancel settlement.
    const p = payload.payload as Record<string, unknown>
    if (!auth || 'permit2Authorization' in p)
      return void res.status(400).json({ error: 'unsupported payment payload (EIP-3009 expected)' })
    if (getAddress(auth.to) !== getAddress(o.payTo) || BigInt(auth.value) !== config.price)
      return void res.status(400).json({ error: 'payment authorization does not match the price and recipient' })
    const id = randomUUID()
    try {
      insert.run({
        id,
        sender: getAddress(auth.from),
        claimedFrom: req.body.from,
        fromName: req.body.fromName ?? null,
        replyTo: req.body.replyTo ?? null,
        public: req.body.public === true ? 1 : 0,
        message: req.body.message,
        amount: config.price.toString(),
        paymentNonce: auth.nonce,
        createdAt: Date.now(),
      })
    } catch (e) {
      if ((e as { code?: string }).code !== 'SQLITE_CONSTRAINT_UNIQUE') throw e
      // Same signed payment again. Not settled yet: let it retry settlement under the one existing knock.
      // Already settled: 4xx makes the middleware cancel settlement, so it is never charged twice.
      const existing = byNonce.get(auth.nonce)!
      if (existing.status !== 'VERIFIED') return void res.status(409).json({ error: 'payment already used' })
      return void res.json({ id: existing.id, status: 'PAID' })
    }
    res.json({ id, status: 'PAID' })
  })
  // Public feed: tx links for every paid knock; text only when the owner replied and the sender opted in.
  const feed = db.prepare<[], Knock>(
    `SELECT * FROM knocks WHERE status != 'VERIFIED' ORDER BY createdAt DESC LIMIT 100`,
  )
  app.get('/knocks', (_req, res) => {
    res.json(
      // No id: the knock id is the owner's approve-link capability (GET /knocks/:id shows the message).
      feed.all().map(({ id, message, reply, claimedFrom, fromName, replyTo, paymentNonce, releaseTx, ...k }) => ({
        ...k,
        actionTxs: k.actionTxs ? JSON.parse(k.actionTxs) : [],
        ...(k.status === 'REPLIED' && k.public ? { message, reply } : {}),
      })),
    )
  })
  mountApprove(app, { db, vault: o.vault, config })
  app.get('/health', (_req, res) => void res.json({ ok: true, endpoint: config.endpoint }))
  return Object.assign(app, { reconcile })
}
