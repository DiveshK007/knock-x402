// Issue 6: the owner's phone approves (Ignore) or cancels + releases (Reply) a pending refund.
// The doorman builds the unsigned meta-transactions, the phone wallet signs their EIP-712 typed data,
// the doorman verifies each signature against the contract digest and broadcasts. The owner key never leaves the phone.
// What to offer is read from the refund record ON CHAIN, so a crash or failed receipt never strands the fee.
import { fromJson, toJson, type KnockConfig } from '@knock/sdk'
import type { MetaTransaction, Vault } from '@knock/sdk/vault'
import express, { type Express } from 'express'
import { randomUUID } from 'node:crypto'
import { isAddress, isAddressEqual, isHex, type Address, type Hex } from 'viem'
import type { Db, Knock, Status } from './db'

type Action = 'ignore' | 'reply'
type Step = 'approve' | 'cancel' | 'release'
// Prepared payloads wait for the phone's signatures under a random token only the preparer receives, so nobody
// else can replace or discard them. The contract enforces the 5-minute deadline; entries are dropped after an hour.
const pending = new Map<
  string,
  { knockId: string; action: Action; steps: Step[]; unsigned: MetaTransaction[]; at: number }
>()
const KEEP_MS = 60 * 60 * 1000

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export function mountApprove(app: Express, o: { db: Db; vault?: Vault; config: KnockConfig }) {
  const { db, vault, config } = o
  const get = db.prepare<[string], Knock>('SELECT * FROM knocks WHERE id = ?')
  const setStatus = db.prepare(`UPDATE knocks SET status = ? WHERE id = ?`)
  const setTxs = db.prepare(`UPDATE knocks SET actionTxs = ? WHERE id = ?`)
  const setReleaseTx = db.prepare(`UPDATE knocks SET releaseTx = ? WHERE id = ?`)
  const setReply = db.prepare(`UPDATE knocks SET reply = ? WHERE id = ?`)
  const text = express.text({ type: '*/*', limit: '64kb' })
  const send = (res: express.Response, status: number, body: unknown) =>
    res.status(status).type('application/json').send(toJson(body))
  const body = <T>(raw: unknown): Partial<T> => {
    try {
      const v = fromJson<T>(typeof raw === 'string' && raw ? raw : '{}')
      if (v && typeof v === 'object') return v
    } catch {}
    throw new HttpError(400, 'body must be a JSON object')
  }
  const fail = (res: express.Response, e: unknown) =>
    e instanceof HttpError ? send(res, e.status, { error: e.message }) : send(res, 502, { error: errText(e) })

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

  // Which owner steps are still needed, from chain state. Settles the DB status when the chain is already done.
  async function stepsFor(k: Knock, action: Action): Promise<Step[]> {
    if (!vault || !k.refundTxId) throw new HttpError(409, 'knock has no refund request')
    const st = await vault.recordStatus(BigInt(k.refundTxId))
    const finish = (s: Status, msg: string) => {
      setStatus.run(s, k.id)
      return new HttpError(409, msg)
    }
    if (st === 'COMPLETED') throw finish('REFUNDED', 'already refunded to the sender')
    if (st === 'PENDING') {
      if (k.status !== 'DELIVERED') throw new HttpError(409, `knock is ${k.status}`)
      return action === 'ignore' ? ['approve'] : ['cancel', 'release']
    }
    if (st !== 'CANCELLED') throw new HttpError(409, `refund request is ${st}`)
    if (action === 'ignore') throw new HttpError(409, 'the refund was cancelled: use Reply to release the fee')
    // Cancelled: the fee is released to the owner exactly once. A release that already landed ends it; one that
    // reverted or vanished is offered again (same owner nonce, so at most one of them can ever execute).
    const prev = k.releaseTx
      ? await vault.publicClient.getTransactionReceipt({ hash: k.releaseTx as Hex }).catch(() => null)
      : null
    if (prev?.status === 'success') throw finish('REPLIED', 'already replied: the fee was released')
    return ['release']
  }

  app.post('/knocks/:id/prepare', text, async (req, res) => {
    try {
      const { action, owner } = body<{ action: Action; owner: Address }>(req.body)
      if (!vault) throw new HttpError(503, 'vault not configured')
      const k = get.get(req.params.id)
      if (!k || !['DELIVERED', 'REPLYING', 'REFUNDED', 'REPLIED'].includes(k.status))
        throw new HttpError(409, 'knock has no refund request yet')
      if (action !== 'ignore' && action !== 'reply') throw new HttpError(400, 'action must be ignore or reply')
      if (!owner || !isAddress(owner) || !isAddressEqual(owner, await vault.guard.owner()))
        throw new HttpError(403, 'connect the vault owner wallet')
      const steps = await stepsFor(k, action)
      const txId = BigInt(k.refundTxId!)
      const prepared = await vault.prepare(
        owner,
        steps.map(
          (s) =>
            s === 'release'
              ? { kind: s, token: config.token, to: owner, amount: BigInt(k.amount) } // fee: vault -> owner
              : { kind: s, txId }, // approve = signed approval of the queued refund (not time-locked); cancel
        ),
      )
      for (const [t, p] of pending) if (Date.now() - p.at > KEEP_MS) pending.delete(t)
      const token = randomUUID()
      pending.set(token, { knockId: k.id, action, steps, unsigned: prepared.map((p) => p.unsigned), at: Date.now() })
      send(res, 200, { token, steps, typedData: prepared.map((p) => p.typedData) })
    } catch (e) {
      fail(res, e)
    }
  })

  app.post('/knocks/:id/submit', text, async (req, res) => {
    const txs: string[] = []
    try {
      const b = body<{ token: string; signatures: Hex[]; reply?: string }>(req.body)
      const p = typeof b.token === 'string' ? pending.get(b.token) : undefined
      const k = get.get(req.params.id)
      if (!vault || !k || !p || p.knockId !== k.id) throw new HttpError(409, 'prepare first')
      if (
        !Array.isArray(b.signatures) ||
        b.signatures.length !== p.unsigned.length ||
        !b.signatures.every((s) => isHex(s))
      )
        throw new HttpError(400, `expected ${p.unsigned.length} signatures`)
      if (p.action === 'reply' && (typeof b.reply !== 'string' || !b.reply.trim() || b.reply.length > 1000))
        throw new HttpError(400, 'reply text is required (max 1000 chars)')
      pending.delete(b.token!) // one attempt per preparation: a retry prepares fresh payloads with fresh nonces
      const known: string[] = k.actionTxs ? JSON.parse(k.actionTxs) : []
      // In order: one signer's meta-transactions must land in nonce order. Each hash is saved when broadcast.
      for (const [i, unsigned] of p.unsigned.entries()) {
        const step = p.steps[i]
        await vault.submit(unsigned, b.signatures[i], (hash) => {
          // Reached only after the owner's signature verified and the tx was broadcast: now the reply is real.
          if (p.action === 'reply' && i === 0) setReply.run(b.reply, k.id)
          txs.push(hash)
          setTxs.run(JSON.stringify([...known, ...txs]), k.id)
          if (step === 'release') setReleaseTx.run(hash, k.id)
        })
        setStatus.run(step === 'approve' ? 'REFUNDED' : step === 'cancel' ? 'REPLYING' : 'REPLIED', k.id)
      }
      send(res, 200, { status: get.get(k.id)!.status, txs })
    } catch (e) {
      if (e instanceof HttpError) return void fail(res, e)
      send(res, 409, { error: errText(e), txs }) // e.g. deadline passed: prepare again
    }
  })
}

const errText = (e: unknown) => {
  const x = e as { shortMessage?: string; message?: string; errorName?: string }
  return x.errorName ?? x.shortMessage ?? x.message ?? String(e)
}
