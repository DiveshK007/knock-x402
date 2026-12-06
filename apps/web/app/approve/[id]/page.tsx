'use client'
// Issue 6: the owner decides on one knock from their phone wallet.
// Ignore = sign approval of the queued refund (sender gets the fee back now).
// Reply  = sign cancel of the refund + a one-signature release of the fee to the owner.
// The doorman prepares the payloads and broadcasts; this page only asks the wallet for EIP-712 signatures.
// Lean on purpose: no three.js, no smooth scroll (it opens from a Telegram link on a phone).
import { fromJson, toJson } from '@knock/sdk/json'
import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { isAddressEqual, type Address, type Hex } from 'viem'
import {
  connectWallet,
  defaultName,
  explorerAddress,
  explorerTx,
  fmt,
  injectedWallet,
  load,
  short,
  vaultOwner,
  type Knock,
  type Resolved,
  type Wallet,
} from '../../lib'
import { Bone, CheckIcon, DoormanStatus, KnockDoor, LockIcon, Timeline } from '../../k/[id]/parts'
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

  const [owner, setOwner] = useState<Address>()
  const [visitor, setVisitor] = useState<Address>() // an already-connected wallet that is not the vault owner

  const refresh = async (res: Resolved) => setK(await api<Knock>(`${res.api}/knocks/${id}`))
  useEffect(() => {
    load(defaultName)
      .then(async (res) => (setR(res), await refresh(res)))
      .catch((e) => setError(e.message.split('\n')[0]))
  }, [id])

  // Visitor mode: read the vault owner on chain, and the wallet's current account without a prompt (eth_accounts).
  useEffect(() => {
    if (!r) return
    vaultOwner(r).then(async (o) => {
      setOwner(o)
      const [a] = ((await injectedWallet()?.request({ method: 'eth_accounts' }).catch(() => [])) ?? []) as Address[]
      if (a && !isAddressEqual(a, o)) setVisitor(a)
    }, () => {}) // no owner read: the generic owner note still shows
  }, [r])

  useEffect(() => {
    if (!r || !k) return
    const from = k.senderEns ?? short(k.sender)
    document.title =
      k.status === 'DELIVERED' || k.status === 'REPLYING'
        ? `Decide: ${fmt(r, k.amount)} from ${from}`
        : `${STATUS[k.status]?.label ?? k.status} · Knock from ${from}`
  }, [r, k])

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
        hint: 'Knock is getting the transactions ready for your wallet. Signatures expire after 5 minutes.',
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
          hint: 'Your wallet shows typed data (EIP-712) for the vault. Check it and tap Sign. No gas.',
        })
        signatures.push(await w.signTypedData({ ...td, account: w.account }))
      }
      setBusy({
        step: typedData.length + 3,
        total: typedData.length + 3,
        title: 'Sending the transactions',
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
          {/no such knock/i.test(error) ? 'No knock behind this link' : 'This knock can’t be opened right now'}
        </h1>
        <p role="alert" className="mt-5 rounded-lg border border-door/40 bg-door/5 p-4 break-words text-door-deep">
          {/no such knock/i.test(error)
            ? `The doorman${r ? ` for ${r.name}` : ''} has no paid knock with this id. Open the link from your Telegram message again; it must be complete.`
            : error}
        </p>
        <a href="/" className="btn btn-ghost mt-8">
          Go to the home page
        </a>
      </Narrow>
    )
  if (!r || !k)
    return (
      <Narrow>
        <div aria-busy="true">
          <p className="text-[0.9375rem] text-muted">Reading ENS and the doorman…</p>
          {r && <DoormanStatus api={r.api} className="mt-2" />}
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
  const ownerTxNames =
    k.status === 'REFUNDED' ? ['Refund sent'] : k.status === 'REPLIED' ? ['Refund cancelled', 'Fee released'] : []
  // The doorman's 403 for a non-owner wallet, in plain words.
  const message = /vault owner wallet/i.test(error)
    ? `This wallet (${wallet ? short(wallet.account.address) : 'the one you connected'}) is not the vault owner${owner ? ` (${short(owner)})` : ''}. Only ${r.name}'s owner can reply or refund. Nothing was signed.`
    : error
  const errorBox = (
    <p role="alert" className="rounded-lg border border-door/40 bg-door/5 p-3.5 break-words text-door-deep">
      {message}
    </p>
  )
  const sigs = (n: number) => (
    <span className="inline-flex items-center gap-1.5 text-[0.875rem] font-semibold whitespace-nowrap text-ink">
      <span aria-hidden="true" className="flex gap-0.5">
        {Array.from({ length: n }, (_, i) => (
          <Nib key={i} />
        ))}
      </span>
      {n === 1 ? '1 signature' : `${n} signatures`}
    </span>
  )
  return (
    <Narrow>
      <p className="text-[0.9375rem] text-muted">
        A knock on {r.name}, {ago(k.createdAt, Date.now())}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <KnockDoor status={k.status} className="h-12 w-11 shrink-0 text-ink/70" />
        <h1 className="font-display text-[clamp(2.2rem,8vw,3.25rem)] tabular-nums">{amount}</h1>
        <StatusBadge status={k.status} />
      </div>
      <p className="mt-3 text-[0.9375rem] text-muted">
        Owner view. Anyone with this link can read the message; only the wallet that owns {r.name}&rsquo;s vault
        {owner ? (
          <>
            {' '}
            (<Tx href={explorerAddress(r, owner)}>{short(owner)}</Tx>, read on chain just now)
          </>
        ) : null}{' '}
        can sign.
        {visitor && (pendingRefund || replying) && (
          <>
            {' '}
            Your connected wallet <span className="font-mono text-[0.8125rem]">{short(visitor)}</span> is not that
            wallet, so the buttons below won&rsquo;t work for it. Nothing here moves funds without the owner&rsquo;s
            signature.
          </>
        )}
      </p>
      <DoormanStatus api={r.api} className="mt-2" />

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
        <p className="mt-3 text-[1.25rem] leading-normal break-words whitespace-pre-wrap">{k.message}</p>
        {k.replyTo && <p className="mt-3 text-[0.9375rem] break-words text-muted">Reply to: {k.replyTo}</p>}
      </figure>

      {(pendingRefund || replying) && (
        <section aria-labelledby="decide" className="mt-10">
          <h2 id="decide" className="font-display text-[1.75rem]">
            {replying ? 'Finish your reply' : 'Reply or Ignore'}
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
            <div className={`mt-4 grid gap-4 ${pendingRefund ? 'sm:grid-cols-2' : ''}`}>
              <div className="panel flex flex-col p-5">
                <h3 className="text-lg leading-tight font-bold">
                  {replying ? 'Release the fee' : `Reply and keep ${amount}`}
                </h3>
                <p className="mt-2 text-2xl font-semibold text-brass-ink tabular-nums">+{amount} to you</p>
                <p className="mt-1 text-[0.9375rem] text-ink/80">
                  {replying
                    ? 'The refund is already cancelled. This releases the fee from the vault to you.'
                    : `Cancels ${refund} and releases the fee.`}
                </p>
                <p className="mt-2">{sigs(replying ? 1 : 2)}</p>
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
                  className="btn btn-door mt-3 w-full py-3"
                >
                  {replying ? `Release ${amount} to you` : 'Send reply'}
                </button>
                {!canReply && (
                  <p id="reply-hint" className="mt-2 text-center text-[0.875rem] text-muted">
                    Write a reply first.
                  </p>
                )}
              </div>
              {pendingRefund && (
                <div className="flex flex-col rounded-[10px] border border-ink/15 p-5">
                  <h3 className="text-lg leading-tight font-bold">Ignore and refund</h3>
                  <p className="mt-2 text-2xl font-semibold tabular-nums">
                    {amount} <span className="text-[0.9375rem] font-normal text-muted">back to</span>{' '}
                    <Tx href={explorerAddress(r, k.sender)}>
                      <span className="font-mono text-[0.9375rem]">{short(k.sender)}</span>
                    </Tx>
                  </p>
                  <p className="mt-1 text-[0.9375rem] text-ink/80">
                    Now, without waiting for the time lock. Approves {refund}.
                  </p>
                  <p className="mt-2">{sigs(1)}</p>
                  <button onClick={() => decide('ignore')} className="btn btn-ghost mt-4 w-full py-3 sm:mt-auto">
                    Refund {amount} now
                  </button>
                </div>
              )}
            </div>
          )}
          <p className="mt-4 flex gap-2.5 text-[0.875rem] text-muted">
            <LockIcon className="mt-0.5 size-4 shrink-0" />
            <span>
              <strong className="font-semibold text-ink">What you sign:</strong> your wallet shows typed data (EIP-712)
              for the vault. Knock sends the transactions and pays the gas. Signatures expire after 5 minutes.
            </span>
          </p>
        </section>
      )}

      <div aria-live="polite" className="mt-5 space-y-3 text-[0.9375rem]">
        {error && !(pendingRefund || replying) && errorBox}
        {result && !decided && (
          <p className="rounded-lg border border-moss/40 bg-moss/8 p-3.5 text-moss">
            {result.txs.length === 1 ? '1 transaction sent' : `${result.txs.length} transactions sent`}. Status:{' '}
            {STATUS[result.status as keyof typeof STATUS]?.label ?? result.status}.
          </p>
        )}
      </div>

      {decided && (
        <section aria-labelledby="done" className="panel mt-8 p-5 sm:p-6">
          <div className="flex items-start gap-4">
            <KnockDoor status={k.status} className="h-14 w-12 shrink-0 text-ink/70" />
            <div className="min-w-0">
              <h2 id="done" className="font-display text-[1.6rem]">
                {k.status === 'REPLIED' ? 'Replied' : 'Refunded'}
              </h2>
              <p className="mt-1.5 text-[0.9375rem] text-ink/80">
                {k.status === 'REPLIED'
                  ? `${r.name} kept the ${amount} fee.`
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
              ? 'their status page shows the reply, and that the fee was kept for answering.'
              : `their status page shows the refund; the ${amount} is back in their wallet.`}
          </p>
          {txs.length > 0 && (
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[0.9375rem]">
              {txs.map((h, i) => (
                <Tx key={h} href={explorerTx(r, h)}>
                  {ownerTxNames[i] ?? `Transaction ${i + 1}`}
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

// A pen nib: one per wallet signature.
const Nib = () => (
  <svg viewBox="0 0 16 16" className="size-3.5 text-brass-ink">
    <path
      d="M8 1.5 12.5 7 8 14.5 3.5 7z M8 14.5V9"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <circle cx="8" cy="8" r="1.1" fill="currentColor" />
  </svg>
)
