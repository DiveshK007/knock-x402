'use client'
// The scroll story. A sticky stage holds the door; four beats scroll over it. Scrolling knocks, lights and opens the door.
// The 3D door loads lazily, only with WebGL and when motion is welcome; the SVG door is the poster and the fallback.
import dynamic from 'next/dynamic'
import { Component, useEffect, useRef, useState } from 'react'
import { explorerAddress, fmt, short } from '../lib'
import { lockLabel, type HomeData } from './data'

const Door3D = dynamic(() => import('./door-3d'), { ssr: false })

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

export function Story(d: HomeData) {
  const { name, r, feed, balance, error } = d
  const track = useRef<HTMLElement>(null)
  const progress = useRef(0) // 0..1 through the story, read by the 3D scene every frame
  const [use3d, setUse3d] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    setUse3d(canRender3D())
    const onScroll = () => {
      const el = track.current
      if (!el) return
      const box = el.getBoundingClientRect()
      progress.current = Math.min(1, Math.max(0, -box.top / Math.max(1, box.height - innerHeight)))
    }
    onScroll()
    addEventListener('scroll', onScroll, { passive: true })
    addEventListener('resize', onScroll)
    return () => {
      removeEventListener('scroll', onScroll)
      removeEventListener('resize', onScroll)
    }
  }, [])

  const price = r ? fmt(r, r.price) : 'a small fee'
  const counts = (s: string) => feed?.filter((k) => k.status === s).length ?? 0
  const unknockable = `${name || 'This name'} cannot be knocked on right now, so there is nothing to read here.`
  const cta = (
    <a href="#knock" className="btn btn-door">
      Knock on {name || 'a name'}
    </a>
  )

  return (
    <section ref={track} aria-labelledby="story-title" className="relative">
      <div className="sticky top-0 h-svh overflow-hidden bg-paper" aria-hidden="true">
        <DoorPoster name={name} hidden={ready} />
        {use3d && (
          <Fallback onError={() => (setUse3d(false), setReady(false))}>
            <Door3D name={name} progress={progress} onReady={() => setReady(true)} />
          </Fallback>
        )}
      </div>

      <div className="pointer-events-none relative -mt-[100svh]">
        <Beat hero>
          <h1 id="story-title" className="font-display text-[clamp(2.6rem,6vw,5rem)]">
            Agents will DM you for free.
          </h1>
          <p className="mt-5 max-w-[34ch] text-lg text-ink/80 sm:text-xl">
            Knock makes them pay to reach {name || 'you'}, and makes ignoring them free.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            {cta}
            <a href="#live" className="btn btn-ghost">
              See it running live
            </a>
          </div>
          {error ? (
            <p
              role="status"
              className="mt-6 max-w-[46ch] rounded-lg border border-door/40 bg-door/5 p-3.5 text-door-deep"
            >
              {name || 'This name'} cannot be knocked on right now.{' '}
              <a href="#live" className="font-semibold underline">
                See what its ENS records are missing
              </a>
              .
            </p>
          ) : (
            <Proof {...d} />
          )}
          {use3d && <p className="mt-10 hidden text-sm text-muted md:block">Scroll, and the door answers.</p>}
        </Beat>

        <Beat id="pay" step={1} title="Knock makes them pay.">
          <p>
            Before a message reaches you, the sender pays {price} over x402. It is one EIP-3009 signature: no gas, no
            account, no approval transaction. Agents do it in code; people do it in their wallet.
          </p>
          <Fact>
            {r
              ? `knock.price on ${name} reads ${r.price}: that is ${price}.`
              : error
                ? unknockable
                : 'Reading the price from ENS…'}
          </Fact>
        </Beat>

        <Beat id="vault" step={2} title="The fee waits in a vault, refund already queued.">
          <p>
            The payment lands in a Bloxchain governed vault{r ? ` on ${r.chain.name}` : ''}. In the same moment the
            doorman queues a refund to the sender behind {lockLabel(feed)}. The doorman can queue refunds; it cannot pay
            itself, and a mined revert proves it.
          </p>
          <Fact>
            {r ? (
              <>
                Vault{' '}
                <a className="pointer-events-auto underline" href={explorerAddress(r, r.vault)}>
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

        <Beat id="decide" step={3} title="Reply and keep it. Ignore it and they are refunded.">
          <p>
            Your phone gets the message. Reply, and your wallet signs a cancel of the refund and a release of the fee to
            you. Tap Ignore, and one signature approves the queued refund: the sender has their money back at once, no
            waiting out the lock.
          </p>
          <Fact>
            {feed
              ? `${feed.length} knock${feed.length === 1 ? '' : 's'} so far: ${counts('REPLIED')} replied, ${counts('REFUNDED')} refunded, ${counts('DELIVERED')} waiting for an answer.`
              : error
                ? unknockable
                : 'Reading the knocks from the doorman…'}
          </Fact>
          <div className="mt-6">{cta}</div>
        </Beat>
      </div>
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
  title,
  hero,
  children,
}: {
  id?: string
  step?: number
  title?: string
  hero?: boolean // phones: start just under the door (its bottom is at ~52svh) and run past the fold if tall
  children: React.ReactNode
}) {
  return (
    <div
      id={id}
      className={`flex min-h-svh md:items-center md:pt-0 md:pb-0 ${hero ? 'items-start pt-[54svh] pb-6' : 'items-end pb-6'}`}
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-8">
        <div className="pointer-events-auto rounded-xl bg-paper/92 p-5 shadow-[0_8px_30px_-12px_rgb(28_25_21/0.35)] backdrop-blur-sm sm:p-7 md:max-w-[33rem] lg:bg-transparent lg:p-0 lg:shadow-none lg:backdrop-blur-none">
          {title ? (
            <>
              <h2 className="flex items-baseline gap-4 font-display text-[clamp(1.9rem,3.6vw,3rem)]">
                <span className="font-sans text-base font-semibold tracking-normal text-door tabular-nums">
                  {step}/3
                </span>
                {title}
              </h2>
              <div className="mt-5 max-w-[46ch] space-y-4 text-ink/85 sm:text-lg">{children}</div>
            </>
          ) : (
            children
          )}
        </div>
      </div>
    </div>
  )
}

// Live facts under the hero buttons, from the data the page already polls. Bars while loading, not zeros.
function Proof({ r, feed, feedError, balance }: HomeData) {
  const n = (s?: string) => (feed ? (s ? feed.filter((k) => k.status === s).length : feed.length) : undefined)
  const facts: [string, string | number | undefined][] = [
    ['Knocks paid', n()],
    ['Refunds queued', n('DELIVERED')],
    ['Replied', n('REPLIED')],
    ['In the vault', r && balance !== undefined ? fmt(r, balance) : undefined],
  ]
  return (
    <div className="mt-7">
      <p className="flex items-center gap-2 text-[0.8125rem] font-semibold text-muted">
        <span className="relative flex size-2" aria-hidden="true">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-door opacity-50 motion-reduce:hidden" />
          <span className="relative inline-flex size-2 rounded-full bg-door" />
        </span>
        Live on testnet, from the chain and the doorman
      </p>
      <dl className="mt-2.5 grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-0">
        {facts.map(([label, value], i) => (
          <div key={label} className={`min-w-0 sm:pr-5 ${i ? 'sm:border-l sm:border-ink/15 sm:pl-5' : ''}`}>
            <dt className="text-[0.8125rem] text-muted">{label}</dt>
            <dd className="mt-0.5 text-lg font-semibold whitespace-nowrap tabular-nums">
              {value ?? (feedError && i < 3 ? '–' : <span className="inline-block h-4 w-10 animate-pulse rounded bg-ink/10 align-middle" />)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

const Fact = ({ children }: { children: React.ReactNode }) => (
  <p className="border-l-2 border-brass pl-3 text-[0.9375rem] text-brass-ink">{children}</p>
)

// The door as SVG, laid out like the 3D scene: right of centre on wide screens, upper half on phones.
export function DoorPoster({ name, hidden }: { name: string; hidden?: boolean }) {
  const fs = Math.min(4.6, 46 / Math.max(8, name.length))
  return (
    <div className={`absolute inset-0 transition-opacity duration-700 ${hidden ? 'opacity-0' : 'opacity-100'}`}>
      <div className="absolute inset-x-0 bottom-0 h-[24%] bg-[#ddd3c2] md:h-[13%]" />
      <svg
        viewBox="0 0 180 325"
        className="absolute top-[30%] left-1/2 h-[44svh] -translate-x-1/2 -translate-y-1/2 md:top-1/2 md:left-[68%] md:h-[74svh]"
      >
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
            <stop offset="0" stopColor="#f4d9a4" />
            <stop offset="1" stopColor="#7b6a55" />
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
        {/* step */}
        <rect x="4" y="305" width="172" height="17" rx="1" fill="#cfc4b1" />
      </svg>
    </div>
  )
}
