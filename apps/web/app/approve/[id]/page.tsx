'use client'
// Issue 6: the owner decides on one knock from their phone wallet.
// Ignore = sign approval of the queued refund (sender gets the fee back now).
// Reply  = sign cancel of the refund + a one-signature release of the fee to the owner.
// The doorman prepares the payloads and broadcasts; this page only asks the wallet for EIP-712 signatures.
import { fromJson, toJson } from '@knock/sdk'
import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import type { Hex } from 'viem'
import {
  connectWallet,
  defaultName,
  explorerAddress,
  explorerTx,
  fmt,
  load,
  short,
  type Resolved,
  type Wallet,
} from '../../lib'

type Knock = {
  id: string
  sender: string
  claimedFrom: string
  fromName: string | null
  replyTo: string | null
  message: string
  amount: string
  status: string
  paymentTx: string | null
  refundTxId: string | null
  refundRequestTx: string | null
  releaseTime: number | null
  actionTxs: string[]
  reply: string | null
}

const api = async <T,>(url: string, body?: unknown): Promise<T> => {
  const res = await fetch(url, body === undefined ? {} : { method: 'POST', body: toJson(body) })
  const data = fromJson<T & { error?: string }>(await res.text())
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
  return data
}

export default function Approve() {
  const { id } = useParams<{ id: string }>()
  const [r, setR] = useState<Resolved>()
  const [k, setK] = useState<Knock>()
  const [wallet, setWallet] = useState<Wallet>()
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState<{ status: string; txs: string[] }>()

  const refresh = async (res: Resolved) => setK(await api<Knock>(`${res.api}/knocks/${id}`))
  useEffect(() => {
    load(defaultName)
      .then(async (res) => (setR(res), await refresh(res)))
      .catch((e) => setError(e.message))
  }, [id])

  async function decide(action: 'ignore' | 'reply') {
    if (!r || !k) return
    setError('')
    try {
      const w = await connectWallet(r.chain) // re-read each time: the user may have switched account or chain
      setWallet(w)
      setBusy('Preparing (reads the signer nonce and txCounter now; signatures expire in 5 minutes)…')
      const { token, typedData } = await api<{ token: string; typedData: Parameters<Wallet['signTypedData']>[0][] }>(
        `${r.api}/knocks/${id}/prepare`,
        { action, owner: w.account.address },
      )
      const signatures: Hex[] = []
      for (const [i, td] of typedData.entries()) {
        setBusy(`Sign ${i + 1} of ${typedData.length} in your wallet…`)
        signatures.push(await w.signTypedData({ ...td, account: w.account }))
      }
      setBusy('Broadcasting…')
      setResult(
        await api(`${r.api}/knocks/${id}/submit`, {
          token,
          signatures,
          reply: action === 'reply' ? reply || k.reply : undefined,
        }),
      )
      await refresh(r)
    } catch (e) {
      setError((e as Error).message)
      await refresh(r).catch(() => {}) // drop actions the chain no longer allows
    } finally {
      setBusy('')
    }
  }

  if (error && !k)
    return (
      <p role="alert" className="text-door">
        {error}
      </p>
    )
  if (!r || !k) return <p className="text-muted">Loading knock from ENS and the doorman…</p>

  const now = Date.now() / 1000
  const pendingRefund = k.status === 'DELIVERED'
  const replying = k.status === 'REPLYING' // refund cancelled on chain, fee release still to finish
  return (
    <div className="space-y-6">
      <header>
        <p className="font-mono text-xs uppercase tracking-widest text-muted">Knock on {r.name}</p>
        <h1 className="font-display text-4xl">{fmt(r, k.amount)} knock</h1>
      </header>

      <section className="rounded-lg border border-ink/15 bg-white/60 p-5">
        <p className="text-sm text-muted">
          From {k.fromName ? `${k.fromName} · ` : ''}
          {k.claimedFrom}
        </p>
        <p className="mt-3 whitespace-pre-wrap text-lg">{k.message}</p>
        {k.replyTo && <p className="mt-3 text-sm text-muted">Reply to: {k.replyTo}</p>}
      </section>

      <section aria-label="Decoded refund request" className="space-y-1 font-mono text-sm">
        <p>Status: {k.status}</p>
        <p>
          Refund request #{k.refundTxId ?? '–'}: {fmt(r, k.amount)} from vault{' '}
          <a className="underline" href={explorerAddress(r, r.vault)}>
            {short(r.vault)}
          </a>{' '}
          to{' '}
          <a className="underline" href={explorerAddress(r, k.sender)}>
            {short(k.sender)}
          </a>{' '}
          (the payer)
        </p>
        {k.releaseTime && pendingRefund && (
          <p>
            Time lock:{' '}
            {k.releaseTime > now ? `blocked until ${new Date(k.releaseTime * 1000).toLocaleString()}` : 'passed'}.
            Signed decisions below are not time-locked.
          </p>
        )}
        {k.paymentTx && (
          <p>
            <a className="underline" href={explorerTx(r, k.paymentTx)}>
              Payment tx
            </a>
          </p>
        )}
        {k.refundRequestTx && (
          <p>
            <a className="underline" href={explorerTx(r, k.refundRequestTx)}>
              Refund request tx
            </a>
          </p>
        )}
        {k.actionTxs.map((h, i) => (
          <p key={h}>
            <a className="underline" href={explorerTx(r, h)}>
              Owner action tx {i + 1}
            </a>
          </p>
        ))}
        {k.reply && <p>Your reply: {k.reply}</p>}
      </section>

      {(pendingRefund || replying) && (
        <section className="space-y-4">
          {pendingRefund && (
            <button
              disabled={!!busy}
              onClick={() => decide('ignore')}
              className="w-full rounded-lg border border-ink px-4 py-3 text-left hover:bg-ink hover:text-paper focus-visible:outline-2 disabled:opacity-50"
            >
              <span className="font-semibold">Ignore</span> — refund {fmt(r, k.amount)} to the sender now (1 signature)
            </button>
          )}
          <div className="space-y-2">
            <label htmlFor="reply" className="block text-sm font-semibold">
              Reply and keep the fee
            </label>
            <textarea
              id="reply"
              maxLength={1000}
              rows={3}
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              className="w-full rounded-lg border border-ink/30 bg-white p-3"
            />
            <button
              disabled={!!busy || !(reply || k.reply)?.trim()}
              onClick={() => decide('reply')}
              className="w-full rounded-lg bg-door px-4 py-3 text-left text-paper hover:opacity-90 focus-visible:outline-2 disabled:opacity-50"
            >
              {replying ? (
                <>
                  <span className="font-semibold">Finish reply</span> — the refund is cancelled; release{' '}
                  {fmt(r, k.amount)} to you (1 signature)
                </>
              ) : (
                <>
                  <span className="font-semibold">Reply</span> — cancel the refund and release {fmt(r, k.amount)} to you
                  (2 signatures)
                </>
              )}
            </button>
          </div>
        </section>
      )}

      <div aria-live="polite" className="text-sm">
        {wallet && <p className="text-muted">Wallet {short(wallet.account.address)}</p>}
        {busy && <p>{busy}</p>}
        {error && (
          <p role="alert" className="text-door">
            {error}
          </p>
        )}
        {result && (
          <p>
            Done: {result.status}. {result.txs.length} transaction(s) broadcast.
          </p>
        )}
      </div>
    </div>
  )
}
