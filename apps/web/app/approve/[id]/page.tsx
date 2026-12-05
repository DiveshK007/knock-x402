'use client'
// Issue 6: the owner decides on one knock from their phone wallet.
// Ignore = sign approval of the queued refund (sender gets the fee back now).
// Reply  = sign cancel of the refund + a one-signature release of the fee to the owner.
// The doorman prepares the payloads and broadcasts; this page only asks the wallet for EIP-712 signatures.
// Lean on purpose: no three.js, no smooth scroll (it opens from a Telegram link on a phone).
import { fromJson, toJson } from '@knock/sdk/json'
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
  type Knock,
  type Resolved,
  type Wallet,
} from '../../lib'
import { Countdown, Narrow, StatusBadge, Tx } from '../../ui'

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
      <Narrow>
        <h1 className="font-display text-4xl">
          {/no such knock/i.test(error) ? 'No knock behind this link.' : 'This knock could not be opened.'}
        </h1>
        <p role="alert" className="mt-4 rounded-lg border border-door/40 bg-door/5 p-4 text-door-deep">
          {/no such knock/i.test(error)
            ? `The doorman${r ? ` for ${r.name}` : ''} has no paid knock with this id. Open the link from your Telegram message again; it must be complete.`
            : error}
        </p>
        <a href="/" className="btn btn-ghost mt-8">
          Back to the front door
        </a>
      </Narrow>
    )
  if (!r || !k)
    return (
      <Narrow>
        <div aria-busy="true">
          <p className="text-muted">Loading the knock from ENS and the doorman…</p>
          <div className="mt-6 h-10 w-2/3 animate-pulse rounded bg-ink/8" />
          <div className="mt-6 h-36 animate-pulse rounded-lg bg-ink/6" />
        </div>
      </Narrow>
    )

  const now = Date.now() / 1000
  const pendingRefund = k.status === 'DELIVERED'
  const replying = k.status === 'REPLYING' // refund cancelled on chain, fee release still to finish
  const amount = fmt(r, k.amount)
  return (
    <Narrow>
      <p className="text-[0.9375rem] text-muted">A knock on {r.name}</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-[clamp(2.2rem,8vw,3.25rem)]">{amount}</h1>
        <StatusBadge status={k.status} />
      </div>

      <figure className="panel mt-6 p-5">
        <figcaption className="text-[0.875rem] break-words text-muted">
          From {k.fromName ? `${k.fromName}, ` : ''}
          {k.senderEns ? (
            <>
              <strong className="font-semibold text-moss">{k.senderEns}</strong> (ENS name verified against the payer)
            </>
          ) : (
            k.claimedFrom
          )}
        </figcaption>
        <p className="mt-3 text-lg whitespace-pre-wrap">{k.message}</p>
        {k.replyTo && <p className="mt-3 text-[0.9375rem] break-words text-muted">Reply to: {k.replyTo}</p>}
      </figure>

      {(pendingRefund || replying) && (
        <section aria-labelledby="decide" className="mt-8 space-y-5">
          <h2 id="decide" className="sr-only">
            Your decision
          </h2>
          <div>
            <label htmlFor="reply" className="block font-semibold">
              Reply and keep the fee
            </label>
            <textarea
              id="reply"
              maxLength={1000}
              rows={3}
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              placeholder="Your answer goes to the sender"
              className="field mt-1.5 resize-y"
            />
            <button
              disabled={!!busy || !(reply || k.reply)?.trim()}
              onClick={() => decide('reply')}
              className="btn btn-door mt-3 w-full flex-col items-start gap-0.5 py-3.5 text-left"
            >
              <span className="text-[1.0625rem]">{replying ? 'Finish reply' : 'Reply'}</span>
              <span className="text-[0.875rem] font-normal opacity-90">
                {replying
                  ? `The refund is cancelled; release ${amount} to you (1 signature)`
                  : `Cancel the refund and release ${amount} to you (2 signatures)`}
              </span>
            </button>
          </div>
          {pendingRefund && (
            <button
              disabled={!!busy}
              onClick={() => decide('ignore')}
              className="btn btn-ghost w-full flex-col items-start gap-0.5 py-3.5 text-left"
            >
              <span className="text-[1.0625rem]">Ignore</span>
              <span className="text-[0.875rem] font-normal opacity-80">
                Refund {amount} to the sender now (1 signature)
              </span>
            </button>
          )}
        </section>
      )}

      <div aria-live="polite" className="mt-5 space-y-2 text-[0.9375rem]">
        {wallet && <p className="text-muted">Wallet {short(wallet.account.address)}</p>}
        {busy && (
          <p className="flex items-center gap-2">
            <span
              className="size-3 animate-spin rounded-full border-2 border-door border-t-transparent"
              aria-hidden="true"
            />
            {busy}
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-lg border border-door/40 bg-door/5 p-3.5 text-door-deep">
            {error}
          </p>
        )}
        {result && (
          <p className="rounded-lg border border-moss/40 bg-moss/8 p-3.5 text-moss">
            Done: {result.status}. {result.txs.length} transaction(s) broadcast.
          </p>
        )}
      </div>

      <section aria-label="Decoded refund request" className="mt-10 border-t border-ink/15 pt-6 text-[0.9375rem]">
        <h2 className="font-semibold">On chain</h2>
        <dl className="mt-3 grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-4 gap-y-2">
          <dt className="text-muted">Refund</dt>
          <dd>
            #{k.refundTxId ?? '–'}: {amount} from vault <Tx href={explorerAddress(r, r.vault)}>{short(r.vault)}</Tx> to
            the payer <Tx href={explorerAddress(r, k.sender)}>{short(k.sender)}</Tx>
          </dd>
          {k.releaseTime && pendingRefund && (
            <>
              <dt className="text-muted">Time lock</dt>
              <dd>
                {k.releaseTime > now ? (
                  <>
                    Blocked until {new Date(k.releaseTime * 1000).toLocaleString()} (<Countdown until={k.releaseTime} />
                    ). Your signed decision is not time-locked.
                  </>
                ) : (
                  'Passed.'
                )}
              </dd>
            </>
          )}
          <dt className="text-muted">Transactions</dt>
          <dd className="flex flex-wrap gap-x-4 gap-y-1">
            {k.paymentTx && <Tx href={explorerTx(r, k.paymentTx)}>Payment</Tx>}
            {k.refundRequestTx && <Tx href={explorerTx(r, k.refundRequestTx)}>Refund request</Tx>}
            {k.actionTxs.map((h, i) => (
              <Tx key={h} href={explorerTx(r, h)}>
                Owner action {i + 1}
              </Tx>
            ))}
          </dd>
          {k.reply && (
            <>
              <dt className="text-muted">Your reply</dt>
              <dd className="whitespace-pre-wrap">{k.reply}</dd>
            </>
          )}
        </dl>
      </section>
    </Narrow>
  )
}
