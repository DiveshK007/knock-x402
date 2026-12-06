'use client'
// The scroll story. A sticky stage holds the door; four beats scroll over it. Scrolling knocks, lights and opens the
// door, then a threshold after the last beat walks the camera through the doorway and the hall light fades to the
// page's paper, where #knock (the form and the feed) begins. Every "Knock" link plays that same walk.
// The 3D door loads lazily, after first paint, only with WebGL and when motion is welcome; the SVG door is the poster
// and the fallback (it opens at step 3 without moving).
import dynamic from 'next/dynamic'
import { Component, useEffect, useRef, useState } from 'react'
import { explorerAddress, explorerTx, fmt, short, type FeedKnock } from '../lib'
import { STATUS, ago, useNow } from '../ui'
import { lockLabel, type HomeData } from './data'
import type { DoorApi } from './door-3d'
import { lenisRef } from './motion'
import './story.css'

const Door3D = dynamic(() => import('./door-3d'), { ssr: false })

// The builder's own real knocks, for visitors without a wallet: NEXT_PUBLIC_DEMO_KNOCKS="replied:<id>,pending:<id>".
const demo: Record<string, string> = Object.fromEntries(
  (process.env.NEXT_PUBLIC_DEMO_KNOCKS ?? '')
    .split(',')
    .map((x) => x.trim().split(':') as [string, string])
    .filter(([kind, id]) => kind && id),
)

function canRender3D() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return false
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const ss = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const easeInOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2)

// An easing for the walk: time -> distance, with 3.5x the time per pixel between a and b (the doorway) and soft ends.
// Built from a smooth time density, so speed never jumps.
function paced(a: number, b: number) {
  const N = 64
  const T = [0]
  const w = (s: number) =>
    1 + 2.5 * ss(a - 0.04, a + 0.02, s) * (1 - ss(b - 0.02, b + 0.04, s)) + 2 * (1 - ss(0, 0.12, s)) + 2 * ss(0.88, 1, s)
  for (let i = 1; i <= N; i++) T.push(T[i - 1] + w((i - 0.5) / N))
  return (t: number) => {
    const x = clamp01(t) * T[N]
    let i = 1
    while (i < N && T[i] < x) i++
    return (i - 1 + (x - T[i - 1]) / (T[i] - T[i - 1])) / N
  }
}

export function Story(d: HomeData) {
  const { name, r, feed, balance, error } = d
  const track = useRef<HTMLElement>(null)
  const beats = useRef<HTMLDivElement>(null)
  const spacer = useRef<HTMLDivElement>(null)
  const curtain = useRef<HTMLDivElement>(null)
  const progress = useRef(0) // 0..1 through the beats, read by the 3D scene every frame
  const enter = useRef(0) // 0..1 through the threshold: the walk through the door
  const walking = useRef(false) // a Knock link is playing the walk: the copy steps aside
  const api = useRef<DoorApi | null>(null)
  const [use3d, setUse3d] = useState(false)
  const [ready, setReady] = useState(false)
  const [poster, setPoster] = useState<0 | 1 | 2>(0) // poster door: closed, lit, open

  // 3D only after first paint, when the browser is idle, so it never competes with ENS resolution.
  useEffect(() => {
    const go = () => setUse3d(canRender3D())
    if (!('requestIdleCallback' in window)) return void setTimeout(go, 300)
    const id = requestIdleCallback(go, { timeout: 1500 })
    return () => cancelIdleCallback(id)
  }, [])

  // Scroll position -> progress and enter. Geometry is cached (a ResizeObserver refreshes it), so a scroll event is
  // two divisions and three style writes. Lenis is the only smoothing; the door follows this value directly.
  const walkOn = use3d && ready
  useEffect(() => {
    const g = { top: 0, beats: 1, spacer: 0 }
    const update = () => {
      const y = scrollY - g.top
      const travel = Math.max(1, g.beats - innerHeight)
      progress.current = clamp01(y / travel)
      const e = g.spacer ? clamp01((y - travel) / g.spacer) : 0
      enter.current = e
      if (curtain.current) {
        // The hall light floods the view, then cools to the page's paper: #knock starts on the same colour.
        curtain.current.style.opacity = String(ss(0.62, 0.86, e))
        curtain.current.style.backgroundColor = `color-mix(in oklab, var(--color-paper) ${Math.round(ss(0.8, 0.98, e) * 100)}%, #f7d29a)`
      }
      if (beats.current) beats.current.style.opacity = walking.current ? '0' : String(1 - ss(0, 0.18, e))
      api.current?.invalidate()
    }
    const measure = () => {
      if (!track.current || !beats.current) return
      g.top = track.current.getBoundingClientRect().top + scrollY
      g.beats = beats.current.offsetHeight
      g.spacer = spacer.current?.offsetHeight ?? 0
      update()
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(track.current!)
    ro.observe(document.body)
    addEventListener('scroll', update, { passive: true })
    return () => {
      ro.disconnect()
      removeEventListener('scroll', update)
    }
  }, [walkOn])

  // The poster has no animation: it shows the door lit at steps 1 and 2 and open at step 3.
  useEffect(() => {
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => e.isIntersecting && setPoster(Number((e.target as HTMLElement).dataset.door) as 0 | 1 | 2)),
      { rootMargin: '-50% 0px -50% 0px' },
    )
    beats.current?.querySelectorAll('[data-door]').forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])

  // A real knock arrived (the 10 s feed poll grew): the door knocks, if it is on screen. Never on the first load.
  const seen = useRef<number>(undefined)
  useEffect(() => {
    if (!feed) return
    if (seen.current !== undefined && feed.length > seen.current && (track.current?.getBoundingClientRect().bottom ?? 0) > 0)
      api.current?.knock()
    seen.current = feed.length
  }, [feed])

  // Every link to #knock (hero, step 3, the header button) walks through the door instead of jumping: a timed Lenis
  // scroll down the same track, so it is the scroll story played for you. Any wheel, touch or key hands control back.
  useEffect(() => {
    if (!walkOn) return
    const onClick = (ev: MouseEvent) => {
      const a = (ev.target as Element | null)?.closest?.('a[href="#knock"], a[href="/#knock"]')
      const lenis = lenisRef.current
      const to = document.getElementById('knock')
      if (!a || !lenis || !to || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return
      ev.preventDefault()
      ev.stopPropagation() // ours, not Lenis's own anchor scroll
      const top = to.getBoundingClientRect().top
      walking.current = top > innerHeight // only hide the copy when the walk crosses the story
      // Spend the time where the story is: slow through the doorway, quick over the copy and the paper.
      const t = track.current!
      const doorAt = t.getBoundingClientRect().top + beats.current!.offsetHeight - innerHeight // e = 0, relative to now
      const span = top - 16 // Lenis lands 16 px short (the section's scroll margin)
      const easing = walking.current ? paced(doorAt / span, (doorAt + (spacer.current?.offsetHeight ?? 0)) / span) : easeInOut
      const stop = () => {
        walking.current = false
        for (const t of ['wheel', 'touchstart', 'keydown'] as const) removeEventListener(t, stop)
        dispatchEvent(new Event('scroll'))
      }
      for (const t of ['wheel', 'touchstart', 'keydown'] as const) addEventListener(t, stop, { passive: true })
      lenis.scrollTo(to, {
        duration: Math.min(3.2, 1.1 + (Math.abs(top) / innerHeight) * 0.35),
        easing,
        force: true,
        onComplete: () => {
          stop()
          if (a.hasAttribute('data-focus-message')) document.getElementById('message')?.focus({ preventScroll: true })
        },
      })
    }
    addEventListener('click', onClick, true)
    return () => removeEventListener('click', onClick, true)
  }, [walkOn])

  // "Send an unpaid request": the probe lives far below the story, so jump there rather than replay the whole walk.
  const toProbe = (ev: React.MouseEvent) => {
    const el = document.getElementById('probe') ?? document.getElementById('agents')
    if (!el) return
    ev.preventDefault()
    ev.stopPropagation()
    if (lenisRef.current) lenisRef.current.scrollTo(el, { immediate: true, force: true })
    else el.scrollIntoView()
    if (el.id === 'probe') (el.matches('button') ? el : el.querySelector('button'))?.focus({ preventScroll: true })
  }

  const price = r ? fmt(r, r.price) : 'a small fee'
  const counts = (s: string) => feed?.filter((k) => k.status === s).length ?? 0
  const unknockable = `Can't read ${name || 'the name'}'s records right now.`

  return (
    <section ref={track} aria-labelledby="story-title" className="relative">
      <div className="sticky top-0 h-svh overflow-hidden bg-paper" aria-hidden="true">
        <DoorPoster name={name} hidden={ready} state={poster} />
        {use3d && (
          <Fallback onError={() => (setUse3d(false), setReady(false))}>
            <Door3D
              name={name}
              label={r ? fmt(r, r.price) : undefined}
              progress={progress}
              enter={enter}
              api={api}
              onReady={() => setReady(true)}
            />
          </Fallback>
        )}
        <div ref={curtain} className="pointer-events-none absolute inset-0 opacity-0" />
      </div>

      <div ref={beats} className="pointer-events-none relative -mt-[100svh] transition-opacity duration-300">
        <Beat hero door={0}>
          <h1 id="story-title" className="font-display text-[clamp(2.5rem,5.6vw,4.75rem)]">
            Paid messages for ENS names
          </h1>
          <p className="mt-5 max-w-[40ch] text-lg text-ink/80 sm:text-xl">
            Send {name || 'an ENS name'} a message for {price}. If they reply, they keep the fee. If they tap Ignore, it
            goes back to you at once. Agents use the same endpoint from code.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
            <a href="#knock" data-focus-message className="btn btn-door">
              Knock on {name || 'a name'}
            </a>
            <a href="#knock" className="font-semibold underline underline-offset-4">
              See recent knocks
            </a>
          </div>
          {error ? (
            <p role="status" className="mt-6 max-w-[46ch] rounded border border-door/40 bg-door/5 p-3.5 text-door-deep">
              {name || 'This name'} can&apos;t receive knocks right now.{' '}
              <a href="#live" className="font-semibold underline">
                See which ENS records are missing
              </a>
              .
            </p>
          ) : (
            <Latest {...d} />
          )}
          <NoWallet onProbe={toProbe} />
          {walkOn && (
            <p className="mt-6 text-sm text-muted">
              Scroll to follow one knock, or{' '}
              <button type="button" className="font-semibold text-ink underline" onClick={() => api.current?.knock()}>
                knock on the door
              </button>{' '}
              yourself.
            </p>
          )}
        </Beat>

        <Beat id="pay" step={1} door={1} title={`The sender pays ${price}`}>
          <p>
            Before the message is delivered, the sender signs one payment for {price}: no gas, no token approval, no
            account. A person signs in their wallet; an agent signs in code. The standards are x402 (payment over HTTP)
            and EIP-3009 (a signed USDC transfer).
          </p>
          <Fact>
            {r ? (
              <>
                Price from {name}&apos;s ENS record <span className="font-mono">knock.price</span>, read just now:{' '}
                <span className="font-mono">{r.price}</span> base units = {price}.
              </>
            ) : error ? (
              unknockable
            ) : (
              'Reading the price from ENS…'
            )}
          </Fact>
        </Beat>

        <Beat id="vault" step={2} door={1} title="The fee is held, refund filed">
          <p>
            The payment goes into a Bloxchain vault{r ? ` on ${r.chain.name}` : ''}, not to the owner. Knock&apos;s
            server, the doorman, files a refund to the sender at once, behind {lockLabel(feed)}. It can file refunds but
            can&apos;t move money anywhere else: it tried, and the transaction reverted.
          </p>
          <Fact>
            {r ? (
              <>
                Vault{' '}
                <a className="pointer-events-auto font-mono underline" href={explorerAddress(r, r.vault)}>
                  {short(r.vault)}
                </a>{' '}
                holds {balance === undefined ? '…' : fmt(r, balance)} right now.
              </>
            ) : error ? (
              unknockable
            ) : (
              'Reading the vault address from ENS…'
            )}
          </Fact>
        </Beat>

        <Beat id="decide" step={3} door={2} title="The owner replies or ignores">
          <p>
            The owner gets the message on Telegram with a link. Reply: two wallet signatures cancel the refund and pay
            the fee to the owner. Ignore: one signature sends the refund now, without waiting for the time lock. Knock
            pays the gas for both.
          </p>
          <Fact>
            {feed
              ? `${feed.length} knock${feed.length === 1 ? '' : 's'} so far: ${counts('REPLIED')} replied, ${counts('REFUNDED')} refunded, ${counts('DELIVERED')} awaiting reply.`
              : error
                ? unknockable
                : 'Reading the knocks from the doorman…'}
          </Fact>
          <a href="#knock" data-focus-message className="btn btn-door mt-2">
            Send a knock to {name || 'a name'}
          </a>
        </Beat>
      </div>
      {walkOn && <div ref={spacer} aria-hidden="true" className="story-spacer" />}
    </section>
  )
}

// A WebGL or chunk-load failure must leave the poster, not a broken page.
class Fallback extends Component<{ onError: () => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  componentDidCatch = () => this.props.onError()
  render = () => (this.state.failed ? null : this.props.children)
}

function Beat({
  id,
  step,
  door,
  title,
  hero,
  children,
}: {
  id?: string
  step?: number
  door: 0 | 1 | 2 // the poster's state while this beat is on screen
  title?: string
  hero?: boolean
  children: React.ReactNode
}) {
  return (
    <div id={id} data-door={door} data-hero={hero || undefined} className="story-beat">
      <div className="story-plate">
        <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
          <div className="story-copy">
            {title ? (
              <>
                <p className="label text-[0.8125rem] font-semibold text-muted">{step} of 3</p>
                <h2 className="mt-2 font-display text-[clamp(1.6rem,3vw,2.5rem)]">{title}</h2>
                <div className="mt-4 max-w-[46ch] space-y-4 text-ink/85 sm:text-lg">{children}</div>
              </>
            ) : (
              children
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// One line that proves it is live: the most recent real knock, read from the feed the page already polls.
function Latest({ r, feed, feedError }: HomeData) {
  const now = useNow(30_000)
  const k = feed?.reduce<FeedKnock | undefined>((a, b) => (!a || b.createdAt > a.createdAt ? b : a), undefined)
  let line: React.ReactNode
  if (feedError)
    line = "The doorman isn't answering right now. It sleeps when idle; the first request can take about 50 s."
  else if (feed && !k) line = 'No knocks yet.'
  else if (k && r) {
    const amount = fmt(r, k.amount)
    line = (
      <>
        Latest knock: {k.senderEns ?? <span className="font-mono">{short(k.sender)}</span>} paid{' '}
        {k.paymentTx ? (
          <a className="underline" href={explorerTx(r, k.paymentTx)}>
            {amount}
          </a>
        ) : (
          amount
        )}
        , {ago(k.createdAt, now)}. {STATUS[k.status]?.label ?? k.status}.
      </>
    )
  } else line = <span className="inline-block h-4 w-64 max-w-full animate-pulse rounded bg-ink/10 align-middle" />
  return (
    <p className="mt-7 flex items-start gap-2.5 text-[0.9375rem] text-ink/80">
      <span aria-hidden="true" className="mt-[0.45em] size-2 shrink-0 rounded-full bg-brass" />
      <span>{line}</span>
    </p>
  )
}

// Real things to open without a wallet: the unpaid 402, a finished knock, and the owner's screen.
function NoWallet({ onProbe }: { onProbe: (ev: React.MouseEvent) => void }) {
  return (
    <div className="mt-6 text-[0.9375rem]">
      <p className="label text-[0.8125rem] font-semibold text-muted">No wallet? Try these</p>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
        <li>
          <a href="#probe" onClick={onProbe} className="underline underline-offset-4">
            Send an unpaid request
          </a>
        </li>
        {demo.replied && (
          <li>
            <a href={`/k/${demo.replied}`} className="underline underline-offset-4">
              Open a finished knock
            </a>
          </li>
        )}
        {demo.pending && (
          <li>
            <a href={`/approve/${demo.pending}`} className="underline underline-offset-4">
              Open the owner&apos;s screen
            </a>
          </li>
        )}
      </ul>
    </div>
  )
}

const Fact = ({ children }: { children: React.ReactNode }) => (
  <p className="readout text-[0.9375rem] text-brass-ink">{children}</p>
)

// The door as SVG, laid out like the 3D scene (story.css): right of centre on wide screens, top on the rest.
// state 1 lights the fanlight (someone is home); state 2 shows the leaf swung open onto the warm hall.
export function DoorPoster({ name, hidden, state = 0 }: { name: string; hidden?: boolean; state?: 0 | 1 | 2 }) {
  const fs = Math.min(4.6, 46 / Math.max(8, name.length))
  return (
    <div className={`absolute inset-0 transition-opacity duration-700 ${hidden ? 'opacity-0' : 'opacity-100'}`}>
      <div className="story-floor absolute inset-x-0 bottom-0 bg-[#f1e3cb]" />
      <svg viewBox="0 0 180 325" className="story-door absolute -translate-x-1/2 -translate-y-1/2">
        <defs>
          <linearGradient id="lacquer" x1="0" x2="1">
            <stop offset="0" stopColor="#8e2b19" />
            <stop offset=".45" stopColor="#ad3a23" />
            <stop offset="1" stopColor="#7d2414" />
          </linearGradient>
          <linearGradient id="brass" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e2c27a" />
            <stop offset="1" stopColor="#9c7428" />
          </linearGradient>
          <radialGradient id="glass" cx=".5" cy="1" r="1">
            <stop offset="0" stopColor={state ? '#ffe2ae' : '#f4d9a4'} />
            <stop offset="1" stopColor={state ? '#f6c983' : '#7b6a55'} />
          </radialGradient>
          <radialGradient id="hall" cx=".55" cy=".35" r=".8">
            <stop offset="0" stopColor="#ffe2ae" />
            <stop offset=".45" stopColor="#d98f45" />
            <stop offset="1" stopColor="#4a3426" />
          </radialGradient>
        </defs>
        {/* entablature, pilasters, arch */}
        <rect x="8" y="6" width="164" height="17" rx="1.5" fill="#f3eee4" stroke="#d8cdb9" strokeWidth=".6" />
        <rect x="20" y="23" width="18" height="282" fill="#f3eee4" stroke="#d8cdb9" strokeWidth=".6" />
        <rect x="142" y="23" width="18" height="282" fill="#f3eee4" stroke="#d8cdb9" strokeWidth=".6" />
        <path d="M34 79a56 56 0 0 1 112 0" fill="none" stroke="#f3eee4" strokeWidth="9" />
        <path d="M40 305V79a50 50 0 0 1 100 0v226z" fill="#4a3426" />
        {/* fanlight */}
        <path d="M42 79a48 48 0 0 1 96 0z" fill="url(#glass)" />
        {Array.from({ length: 7 }, (_, i) => {
          const a = ((i + 1) * Math.PI) / 8
          return (
            <line
              key={i}
              x1={90}
              y1={79}
              x2={90 - Math.cos(a) * 48}
              y2={79 - Math.sin(a) * 48}
              stroke="#f3eee4"
              strokeWidth="1.6"
            />
          )
        })}
        <path d="M78 79a12 12 0 0 1 24 0z" fill="#f3eee4" />
        <rect x="40" y="79" width="100" height="6" fill="#f3eee4" />
        {state === 2 ? (
          <>
            {/* open: the lit hall, and the leaf seen edge-on against the hinge */}
            <rect x="40.5" y="85" width="99" height="220" fill="url(#hall)" />
            <path d="M40.5 85 L58 95 L58 295 L40.5 305z" fill="url(#lacquer)" />
          </>
        ) : (
          <>
            {/* door leaf and six raised panels */}
            <rect x="40.5" y="85" width="99" height="220" fill="url(#lacquer)" />
            {[
              [97, 36],
              [145, 60],
              [229, 54],
            ].flatMap(([y, h]) =>
              [52, 94].map((x) => (
                <g key={`${x}-${y}`}>
                  <rect x={x} y={y} width="34" height={h} rx="1.2" fill="#000" opacity=".22" />
                  <rect x={x + 2.2} y={y + 2.2} width="29.6" height={h - 4.4} rx="1" fill="url(#lacquer)" />
                  <rect x={x + 2.2} y={y + 2.2} width="29.6" height="1" fill="#fff" opacity=".12" />
                </g>
              )),
            )}
            {/* knocker, knob, letter plate with the name */}
            <circle cx="90" cy="139" r="2.8" fill="url(#brass)" />
            <circle cx="90" cy="147.5" r="8.4" fill="none" stroke="url(#brass)" strokeWidth="2.4" />
            <circle cx="90" cy="181" r="4" fill="url(#brass)" />
            <rect x="69" y="209" width="42" height="15" rx="1.2" fill="url(#brass)" />
            <rect x="74" y="211.2" width="32" height="3.6" rx=".6" fill="#5b4316" opacity=".55" />
            <text
              x="90"
              y="221.4"
              textAnchor="middle"
              fontSize={fs}
              fill="#3d2c0c"
              style={{ fontFamily: 'var(--font-archivo)', fontVariationSettings: "'wdth' 125", fontWeight: 800 }}
            >
              {name}
            </text>
          </>
        )}
        {/* step */}
        <rect x="4" y="305" width="172" height="17" rx="1" fill="#cfc4b1" />
      </svg>
    </div>
  )
}
