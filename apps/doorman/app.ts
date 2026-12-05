// x402 v2 server. Source: @x402/express README (github.com/x402-foundation/x402, v2.33.0).
import type { KnockConfig } from '@knock/sdk'
import { HTTPFacilitatorClient } from '@x402/core/server'
import { decodePaymentSignatureHeader } from '@x402/core/http'
import type { PaymentPayload } from '@x402/core/types'
import { ExactEvmScheme } from '@x402/evm/exact/server'
import { paymentMiddleware, x402ResourceServer } from '@x402/express'
import express, { type RequestHandler } from 'express'
import { randomUUID } from 'node:crypto'
import { getAddress, type Address } from 'viem'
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
  onPaid?: (k: Knock) => Promise<void> // Issue 4: vault refund request + Telegram
}

// EIP-3009 authorization inside an exact-EVM payload.
const authOf = (p: PaymentPayload) =>
  (p.payload as { authorization?: { from: string; nonce: string; value: string } }).authorization

const str = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max
const optStr = (v: unknown, max: number) => v === undefined || str(v, max)
const optBool = (v: unknown) => v === undefined || typeof v === 'boolean'

// Runs before the paywall, so a bad body is never charged.
const validate: RequestHandler = (req, res, next) => {
  const b = req.body ?? {}
  if (!str(b.from, 200)) return void res.status(400).json({ error: '"from" is required (max 200 chars)' })
  if (!str(b.message, 1000)) return void res.status(400).json({ error: '"message" is required (max 1000 chars)' })
  if (!optStr(b.fromName, 100)) return void res.status(400).json({ error: '"fromName" max 100 chars' })
  if (!optStr(b.replyTo, 200)) return void res.status(400).json({ error: '"replyTo" max 200 chars' })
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
  const dropUnpaid = db.prepare(`DELETE FROM knocks WHERE paymentNonce = ? AND status = 'VERIFIED'`)
  const insert =
    db.prepare(`INSERT INTO knocks (id, sender, claimedFrom, fromName, replyTo, message, amount, paymentNonce, status, createdAt, public)
    VALUES (@id, @sender, @claimedFrom, @fromName, @replyTo, @message, @amount, @paymentNonce, 'VERIFIED', @createdAt, @public)`)

  const server = new x402ResourceServer(new HTTPFacilitatorClient({ url: o.facilitatorUrl }))
    .register(network, new ExactEvmScheme())
    .onAfterSettle(async ({ paymentPayload, result }) => {
      const nonce = authOf(paymentPayload as PaymentPayload)?.nonce
      if (!nonce || !markPaid.run(result.transaction, nonce).changes) return
      const k = byNonce.get(nonce)!
      o.onPaid?.(k).catch((e) => console.error(`knock ${k.id}: after-payment step failed:`, e))
    })
    .onSettleFailure(async ({ paymentPayload }) => {
      const nonce = authOf(paymentPayload as PaymentPayload)?.nonce
      if (nonce) dropUnpaid.run(nonce) // client gets 402; no knock without a settled payment
    })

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
  // Browsers pay from another origin: allow the x402 headers in and let the client read them back.
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Headers', 'content-type, payment-signature, x-payment')
    res.setHeader('Access-Control-Expose-Headers', 'payment-required, payment-response, x-payment-response')
    if (req.method === 'OPTIONS') return void res.sendStatus(204)
    next()
  })
  app.post('/knock', express.json({ limit: '8kb' }), validate, paywall, (req, res) => {
    // Only reached with a facilitator-verified payment; settlement runs after this responds.
    const payload = decodePaymentSignatureHeader(String(req.header('payment-signature') ?? req.header('x-payment')))
    const auth = authOf(payload)
    if (!auth) return void res.status(400).json({ error: 'unsupported payment payload (EIP-3009 expected)' })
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
        amount: auth.value,
        paymentNonce: auth.nonce,
        createdAt: Date.now(),
      })
    } catch (e) {
      // 4xx makes the middleware cancel settlement, so a replayed payment is never charged twice.
      if ((e as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE')
        return void res.status(409).json({ error: 'payment already used' })
      throw e
    }
    res.json({ id, status: 'PAID' })
  })
  // Public feed: tx links for every paid knock; text only when the owner replied and the sender opted in.
  const feed = db.prepare<[], Knock>(
    `SELECT * FROM knocks WHERE status != 'VERIFIED' ORDER BY createdAt DESC LIMIT 100`,
  )
  app.get('/knocks', (_req, res) => {
    res.json(
      feed.all().map(({ message, reply, claimedFrom, fromName, replyTo, paymentNonce, ...k }) => ({
        ...k,
        actionTxs: k.actionTxs ? JSON.parse(k.actionTxs) : [],
        ...(k.status === 'REPLIED' && k.public ? { message, reply } : {}),
      })),
    )
  })
  mountApprove(app, { db, vault: o.vault, config })
  app.get('/health', (_req, res) => void res.json({ ok: true, endpoint: config.endpoint }))
  return app
}
