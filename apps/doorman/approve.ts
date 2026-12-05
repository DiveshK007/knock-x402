// Issue 6: the owner's phone approves (Ignore) or cancels + releases (Reply) a pending refund.
// The doorman builds the unsigned meta-transactions, the phone wallet signs their EIP-712 typed data,
// the doorman verifies each signature against the contract digest and broadcasts. The owner key never leaves the phone.
import { fromJson, toJson, type KnockConfig } from '@knock/sdk'
import type { MetaTransaction, Vault } from '@knock/sdk/vault'
import express, { type Express } from 'express'
import { isAddress, isAddressEqual, isHex, type Address, type Hex } from 'viem'
import type { Db, Knock } from './db'

type Action = 'ignore' | 'reply'
// Prepared payloads wait here for the phone's signatures. Expiry is enforced by the contract (5-minute deadline),
// so an expired signature is refused on chain, not here. Entries are dropped after an hour.
const pending = new Map<string, { action: Action; unsigned: MetaTransaction[]; at: number }>()
const KEEP_MS = 60 * 60 * 1000

export function mountApprove(app: Express, o: { db: Db; vault?: Vault; config: KnockConfig }) {
  const { db, vault, config } = o
  const get = db.prepare<[string], Knock>('SELECT * FROM knocks WHERE id = ?')
  const save = db.prepare(`UPDATE knocks SET status = ?, actionTxs = ?, reply = ? WHERE id = ?`)
  const json = express.text({ type: '*/*', limit: '64kb' })
  const send = (res: express.Response, status: number, body: unknown) =>
    res.status(status).type('application/json').send(toJson(body))

  // Full knock for the approve page. The id is an unguessable UUID sent only to the owner's Telegram.
  app.get('/knocks/:id', (req, res) => {
    const k = get.get(req.params.id)
    if (!k || k.status === 'VERIFIED') return void send(res, 404, { error: 'no such knock' })
    const { paymentNonce, ...rest } = k
    send(res, 200, {
      ...rest,
      actionTxs: k.actionTxs ? JSON.parse(k.actionTxs) : [],
      vault: config.vault,
      token: config.token,
      chainId: config.chainId,
    })
  })

  app.post('/knocks/:id/prepare', json, async (req, res) => {
    try {
      const k = get.get(req.params.id)
      const { action, owner } = fromJson<{ action: Action; owner: Address }>(req.body || '{}')
      if (!vault) return void send(res, 503, { error: 'vault not configured' })
      if (!k || k.status !== 'DELIVERED' || !k.refundTxId)
        return void send(res, 409, { error: 'knock has no pending refund' })
      if (action !== 'ignore' && action !== 'reply')
        return void send(res, 400, { error: 'action must be ignore or reply' })
      if (!isAddress(owner) || !isAddressEqual(owner, await vault.guard.owner()))
        return void send(res, 403, { error: 'connect the vault owner wallet' })
      const txId = BigInt(k.refundTxId)
      const prepared = await vault.prepare(
        owner,
        action === 'ignore'
          ? [{ kind: 'approve', txId }] // signed approval of the queued refund: not time-locked
          : [
              { kind: 'cancel', txId },
              { kind: 'release', token: config.token, to: owner, amount: BigInt(k.amount) }, // fee: vault -> owner
            ],
      )
      pending.set(k.id, { action, unsigned: prepared.map((p) => p.unsigned), at: Date.now() })
      for (const [id, p] of pending) if (Date.now() - p.at > KEEP_MS) pending.delete(id)
      send(res, 200, { typedData: prepared.map((p) => p.typedData) })
    } catch (e) {
      send(res, 502, { error: errText(e) })
    }
  })

  app.post('/knocks/:id/submit', json, async (req, res) => {
    const k = get.get(req.params.id)
    const p = pending.get(req.params.id)
    const body = fromJson<{ action: Action; signatures: Hex[]; reply?: string }>(req.body || '{}')
    if (!vault || !k || !p || p.action !== body.action) return void send(res, 409, { error: 'prepare first' })
    if (
      !Array.isArray(body.signatures) ||
      body.signatures.length !== p.unsigned.length ||
      !body.signatures.every((s) => isHex(s))
    )
      return void send(res, 400, { error: `expected ${p.unsigned.length} signatures` })
    if (body.action === 'reply' && (typeof body.reply !== 'string' || !body.reply.trim() || body.reply.length > 1000))
      return void send(res, 400, { error: 'reply text is required (max 1000 chars)' })
    pending.delete(k.id) // one attempt per preparation: a retry prepares fresh payloads with fresh nonces
    const txs: string[] = []
    try {
      // In order: one signer's meta-transactions must land in nonce order.
      for (const [i, unsigned] of p.unsigned.entries()) {
        txs.push((await vault.submit(unsigned, body.signatures[i])).hash)
        // After the cancel the refund is gone: record it at once, even if the release then fails.
        save.run(body.action === 'ignore' ? 'REFUNDED' : 'REPLIED', JSON.stringify(txs), body.reply ?? null, k.id)
      }
      send(res, 200, { status: body.action === 'ignore' ? 'REFUNDED' : 'REPLIED', txs })
    } catch (e) {
      send(res, 409, { error: errText(e), txs })
    }
  })
}

const errText = (e: unknown) => {
  const x = e as { shortMessage?: string; message?: string; errorName?: string }
  return x.errorName ?? x.shortMessage ?? x.message ?? String(e)
}
