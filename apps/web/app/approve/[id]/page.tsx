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
import { Bone, CheckIcon, LockIcon, Timeline } from '../../k/[id]/parts'
import { Narrow, STATUS, StatusBadge, Tx, ago } from '../../ui'

type Busy = { step: number; total: number; title: string; hint: string }
// What each signature does, in the order the doorman prepares them (ignore: approve; reply: cancel + release).
const SIGS = {
  ignore: ['approve the queued refund'],
  reply: ['cancel the queued refund', 'release the fee to you'],
  release: ['release the fee to you'],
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
  const [busy, setBusy] = useState<Busy>()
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
    const labels = SIGS[action === 'ignore' ? 'ignore' : k.status === 'REPLYING' ? 'release' : 'reply']
    try {
      setBusy({
        step: 1,
        total: labels.length + 3,
        title: 'Connect your wallet',
        hint: `Approve the connection, and the switch to ${r.chain.name} if your wallet asks.`,
      })
      const w = await connectWallet(r.chain) // re-read each time: the user may have switched account or chain
      setWallet(w)
      setBusy({
        step: 2,
        total: labels.length + 3,
        title: 'Preparing the vault transactions',
        hint: 'The doorman reads the signer nonce and txCounter now. Signatures expire in 5 minutes.',
      })
      const { token, typedData } = await api<{ token: string; typedData: Parameters<Wallet['signTypedData']>[0][] }>(
        `${r.api}/knocks/${id}/prepare`,
        { action, owner: w.account.address },
      )
      const signatures: Hex[] = []
      for (const [i, td] of typedData.entries()) {
        setBusy({
          step: 3 + i,
          total: typedData.length + 3,
          title: `Signature ${i + 1} of ${typedData.length}: ${typedData.length === labels.length ? labels[i] : 'vault transaction'}`,
          hint: 'Your wallet shows EIP-712 typed data. Check it and tap Sign. No gas.',
        })
        signatures.push(await w.signTypedData({ ...td, account: w.account }))
      }
      setBusy({
        step: typedData.length + 3,
        total: typedData.length + 3,
        title: 'Broadcasting',
        hint: 'The doorman sends your signed transactions and pays the gas.',
      })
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
      setBusy(undefined)
    }
  }

  if (error && !k)
    return (
      <Narrow>
        <h1 className="font-display text-[clamp(2.2rem,8vw,3rem)]">
          {/no such knock/i.test(error) ? 'No knock behind this link.' : 'This knock could not be opened.'}
        </h1>
        <p role="alert" className="mt-5 rounded-lg border border-door/40 bg-door/5 p-4 break-words text-door-deep">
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
          <p className="text-[0.9375rem] text-muted">Reading ENS and the doorman…</p>
          <Bone className="mt-3 h-12 w-52" />
          <Bone className="mt-4 h-5 w-full max-w-sm" />
          <Bone className="mt-6 h-36 rounded-[10px]" />
          <Bone className="mt-10 h-7 w-44" />
          <Bone className="mt-4 h-72 rounded-[10px]" />
          <Bone className="mt-4 h-40 rounded-[10px]" />
        </div>
      </Narrow>
    )

  const pendingRefund = k.status === 'DELIVERED'
  const replying = k.status === 'REPLYING' // refund cancelled on chain, fee release still to finish
  const decided = k.status === 'REPLIED' || k.status === 'REFUNDED'
  const amount = fmt(r, k.amount)
  const canReply = !!(reply || k.reply)?.trim()
  const refund = k.refundTxId ? `refund #${k.refundTxId}` : 'the queued refund'
  const txs = [...new Set([...k.actionTxs, ...(result?.txs ?? [])])]
  const errorBox = (
    <p role="alert" className="rounded-lg border border-door/40 bg-door/5 p-3.5 break-words text-door-deep">
      {error}
    </p>
  )
  return (
    <Narrow>
      <p className="text-[0.9375rem] text-muted">
        A knock on {r.name} · {ago(k.createdAt, Date.now())}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="font-display text-[clamp(2.2rem,8vw,3.25rem)]">{amount}</h1>
        <StatusBadge status={k.status} />
      </div>
      {pendingRefund && (
        <p className="mt-3 text-lg leading-snug text-ink/80">
          Reply to keep it, or ignore it to refund the sender now.
        </p>
      )}

      <figure className="panel mt-6 p-5 sm:p-6">
        <figcaption className="text-[0.875rem] break-words text-muted">
          From {k.fromName ? `${k.fromName}, ` : ''}
          {k.senderEns ? (
            <>
              <strong className="font-semibold text-moss">{k.senderEns}</strong>{' '}
              <span className="inline-flex items-center gap-1 rounded-full bg-moss/10 px-2 py-px align-[0.08em] text-[0.75rem] font-semibold whitespace-nowrap text-moss">
                <CheckIcon className="size-3" />
                ENS verified against the payer
              </span>
            </>
          ) : (
            k.claimedFrom
          )}
        </figcaption>
        <p className="mt-3 text-lg break-words whitespace-pre-wrap">{k.message}</p>
        {k.replyTo && <p className="mt-3 text-[0.9375rem] break-words text-muted">Reply to: {k.replyTo}</p>}
      </figure>

      {(pendingRefund || replying) && (
        <section aria-labelledby="decide" className="mt-10">
          <h2 id="decide" className="font-display text-[1.75rem]">
            Your decision
          </h2>
          <div aria-live="polite">
            {busy && (
              <div className="panel mt-4 p-5">
                <p className="flex items-center justify-between gap-3 text-[0.8125rem] font-semibold">
                  <span className="text-door">
                    Step {busy.step} of {busy.total}
                  </span>
                  {wallet && <span className="font-normal text-muted">Wallet {short(wallet.account.address)}</span>}
                </p>
                <span className="mt-2.5 flex gap-1" aria-hidden="true">
                  {Array.from({ length: busy.total }, (_, i) => (
                    <span key={i} className={`h-1.5 flex-1 rounded-full ${i < busy.step ? 'bg-door' : 'bg-ink/12'}`} />
                  ))}
                </span>
                <p className="mt-4 flex items-start gap-2.5 text-lg leading-snug font-semibold">
                  <span
                    className="mt-1.5 size-3.5 shrink-0 rounded-full border-2 border-door border-t-transparent motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                  {busy.title}
                </p>
                <p className="mt-1.5 text-[0.9375rem] text-muted">{busy.hint}</p>
              </div>
            )}
          </div>
          {error && <div className="mt-4">{errorBox}</div>}
          {!busy && (
            <div className="mt-4 space-y-4">
              <div className="panel p-5 sm:p-6">
                <h3 className="text-xl leading-tight font-bold">
                  {replying ? 'Finish your reply' : `Reply and keep ${amount}`}
                </h3>
                <p className="mt-1.5 text-[0.9375rem] text-ink/80">
                  {replying
                    ? `The refund is already cancelled. This releases ${amount} from the vault to you.`
                    : `Cancels ${refund} and releases ${amount} from the vault to you.`}{' '}
                  <strong className="font-semibold whitespace-nowrap text-ink">
                    {replying ? '1 signature' : '2 signatures'}
                  </strong>
                </p>
                <label htmlFor="reply" className="mt-4 block text-[0.9375rem] font-semibold">
                  Your reply <span className="font-normal text-muted">(the sender sees it)</span>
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
                {k.reply && !reply.trim() && (
                  <p className="mt-1.5 text-[0.875rem] break-words text-muted">
                    Leave it empty to send your saved reply: &ldquo;{k.reply}&rdquo;
                  </p>
                )}
                <button
                  disabled={!canReply}
                  onClick={() => decide('reply')}
                  aria-describedby={canReply ? undefined : 'reply-hint'}
                  className="btn btn-door mt-3 w-full py-3.5 text-[1.0625rem]"
                >
                  {replying ? `Release ${amount} to you` : `Reply and keep ${amount}`}
                </button>
                {!canReply && (
                  <p id="reply-hint" className="mt-2 text-center text-[0.875rem] text-muted">
                    Write a reply to enable.
                  </p>
                )}
              </div>
              {pendingRefund && (
                <div className="rounded-[10px] border border-ink/15 p-5 sm:p-6">
                  <h3 className="text-xl leading-tight font-bold">Ignore and refund now</h3>
                  <p className="mt-1.5 text-[0.9375rem] text-ink/80">
                    Approves {refund} now, skipping the time lock: {amount} goes back to the payer{' '}
                    <Tx href={explorerAddress(r, k.sender)}>{short(k.sender)}</Tx>.{' '}
                    <strong className="font-semibold whitespace-nowrap text-ink">1 signature</strong>
                  </p>
                  <button
                    onClick={() => decide('ignore')}
                    className="btn btn-ghost mt-4 w-full py-3.5 text-[1.0625rem]"
                  >
                    Refund {amount} now
                  </button>
                </div>
              )}
            </div>
          )}
          <p className="mt-4 flex gap-2.5 text-[0.875rem] text-muted">
            <LockIcon className="mt-0.5 size-4 shrink-0" />
            <span>
              <strong className="font-semibold text-ink">What you sign:</strong> EIP-712 typed data for the vault, shown
              in your wallet. No gas: the doorman broadcasts. Signatures expire in 5 minutes.
            </span>
          </p>
        </section>
      )}

      <div aria-live="polite" className="mt-5 space-y-3 text-[0.9375rem]">
        {error && !(pendingRefund || replying) && errorBox}
        {result && !decided && (
          <p className="rounded-lg border border-moss/40 bg-moss/8 p-3.5 text-moss">
            {result.txs.length} transaction(s) broadcast. Status now:{' '}
            {STATUS[result.status as keyof typeof STATUS]?.label ?? result.status}.
          </p>
        )}
      </div>

      {decided && (
        <section aria-labelledby="done" className="panel mt-8 p-5 sm:p-6">
          <div className="flex items-start gap-4">
            <span
              className={`grid size-11 shrink-0 place-items-center rounded-full text-paper ${k.status === 'REPLIED' ? 'bg-door' : 'bg-moss'}`}
            >
              <CheckIcon className="size-6" />
            </span>
            <div className="min-w-0">
              <h2 id="done" className="font-display text-[1.6rem]">
                {k.status === 'REPLIED' ? 'Replied' : 'Refunded'}
              </h2>
              <p className="mt-1.5 text-[0.9375rem] text-ink/80">
                {k.status === 'REPLIED'
                  ? `You kept the ${amount} fee.`
                  : `${amount} went back to the payer ${short(k.sender)}.`}{' '}
                {result ? 'Done just now' : 'Settled'} on {r.chain.name}; nothing left to sign.
              </p>
            </div>
          </div>
          {k.status === 'REPLIED' && k.reply && (
            <blockquote className="mt-5 rounded-lg border-l-4 border-door bg-paper p-4 text-lg break-words whitespace-pre-wrap">
              {k.reply}
            </blockquote>
          )}
          <p className="mt-4 text-[0.9375rem] text-ink/80">
            <strong className="font-semibold text-ink">Next for the sender:</strong>{' '}
            {k.status === 'REPLIED'
              ? 'their status page shows your reply, and that you kept the fee for answering.'
              : `their status page shows the refund; the ${amount} is back in their wallet.`}
          </p>
          {txs.length > 0 && (
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[0.9375rem]">
              {txs.map((h, i) => (
                <Tx key={h} href={explorerTx(r, h)}>
                  Transaction {i + 1}
                  <span aria-hidden="true"> ↗</span>
                </Tx>
              ))}
            </p>
          )}
        </section>
      )}

      <section aria-labelledby="chain" className="mt-12 border-t border-ink/15 pt-8">
        <h2 id="chain" className="font-display text-[1.75rem]">
          On chain
        </h2>
        <p className="mt-1 text-[0.9375rem] text-muted">
          {r.chain.name}, vault <Tx href={explorerAddress(r, r.vault)}>{short(r.vault)}</Tx>
        </p>
        <Timeline r={r} k={k} view="owner" />
      </section>
    </Narrow>
  )
}
