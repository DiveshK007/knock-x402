'use client'
// Home: the story (scroll-driven door), how a knock travels, then the live proof that nothing is hard-coded, the knock form and the feed.
// The only input is a name (?name= overrides the default); everything else is read live from ENS, the chain and the doorman.
import { useEffect, useState } from 'react'
import { Agents, AnyName, BuiltWith } from './_home/extras'
import { Feed } from './_home/feed'
import { Flow } from './_home/flow'
import { KnockForm } from './_home/knock-form'
import { Live } from './_home/live'
import { useReveal } from './_home/motion'
import { Story } from './_home/story'
import type { HomeData } from './_home/data'
import { defaultName, load, loadProfile, vaultBalance, type FeedKnock } from './lib'

export default function Home() {
  const [d, setD] = useState<HomeData>({ name: defaultName, error: '', feedError: false })
  const set = (patch: Partial<HomeData>) => setD((x) => ({ ...x, ...patch }))

  useEffect(() => {
    const name = new URLSearchParams(window.location.search).get('name') || defaultName
    set({ name })
    if (!name) return set({ error: 'Set NEXT_PUBLIC_KNOCK_NAME or open this page with ?name=yourname.eth' })
    const t0 = performance.now()
    load(name).then(
      (r) => set({ r, ms: Math.round(performance.now() - t0) }),
      (e) => set({ error: e.message }),
    )
    loadProfile(name).then((profile) => set({ profile }))
  }, [])

  // Feed and vault balance, every 10 s.
  const r = d.r
  useEffect(() => {
    if (!r) return
    const get = () => {
      fetch(`${r.api}/knocks`)
        .then((x) => x.json())
        .then(
          // An error body ({ error }) is not a feed: treat it as the doorman being down, not as data to render.
          (feed: FeedKnock[]) => set(Array.isArray(feed) ? { feed, feedError: false } : { feedError: true }),
          () => set({ feedError: true }),
        )
      vaultBalance(r).then(
        (balance) => set({ balance }),
        () => {},
      )
    }
    get()
    const t = setInterval(get, 10_000)
    return () => clearInterval(t)
  }, [r])

  useReveal()

  // Smooth scroll, loaded lazily and only when motion is welcome.
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let lenis: { destroy(): void } | undefined
    let gone = false
    import('lenis').then(({ default: Lenis }) => {
      if (!gone) lenis = new Lenis({ autoRaf: true, anchors: true, lerp: 0.12 })
    })
    return () => {
      gone = true
      lenis?.destroy()
    }
  }, [])

  return (
    <main id="main">
      <Story {...d} />
      <Flow {...d} />
      <Live {...d} />
      <section id="knock" aria-labelledby="knock-title" className="scroll-mt-4 border-t border-ink/15">
        <div className="mx-auto grid max-w-6xl gap-14 px-5 py-20 sm:px-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:py-28">
          <div data-reveal className="min-w-0">
            <KnockForm {...d} />
          </div>
          <div data-reveal style={{ '--reveal-delay': '150ms' } as React.CSSProperties} className="min-w-0">
            <Feed {...d} />
          </div>
        </div>
      </section>
      <AnyName />
      <Agents {...d} />
      <BuiltWith {...d} />
    </main>
  )
}
