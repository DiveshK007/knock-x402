'use client'
// Home: the story (scroll-driven door that opens onto the knock form and the feed), then how a knock works, the live
// ENS records, the developer section, the name checker and the credits.
// The only input is a name (?name= overrides the default); everything else is read live from ENS, the chain and the doorman.
import { useEffect, useState } from 'react'
import { Agents, AnyName, BuiltWith, Replay } from './_home/extras'
import { Feed } from './_home/feed'
import { Flow } from './_home/flow'
import { KnockForm } from './_home/knock-form'
import { Live } from './_home/live'
import { lenisRef } from './_home/motion'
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

  // Feed and vault balance, every 10 s while the tab is visible, and at once when it comes back.
  const r = d.r
  useEffect(() => {
    if (!r) return
    const get = () => {
      if (document.hidden) return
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
    addEventListener('visibilitychange', get)
    return () => {
      clearInterval(t)
      removeEventListener('visibilitychange', get)
    }
  }, [r])

  // Smooth scroll, loaded lazily and only when motion is welcome.
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let gone = false
    import('lenis').then(({ default: Lenis }) => {
      if (!gone) lenisRef.current = new Lenis({ autoRaf: true, lerp: 0.1, wheelMultiplier: 0.9, anchors: { offset: 0 } })
    })
    return () => {
      gone = true
      lenisRef.current?.destroy()
      lenisRef.current = undefined
    }
  }, [])

  return (
    <main id="main">
      <Story {...d} />
      {/* No top border: the story's walk through the door ends on the same paper this section starts on. */}
      <section id="knock" aria-labelledby="knock-title" className="scroll-mt-4">
        <div className="mx-auto grid max-w-6xl gap-14 px-5 py-20 sm:px-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:py-28">
          <div className="min-w-0">
            <KnockForm {...d} />
          </div>
          <div className="min-w-0">
            <Feed {...d} />
          </div>
        </div>
      </section>
      <Flow {...d} />
      <Replay {...d} />
      <Live {...d} />
      <Agents {...d} />
      <AnyName {...d} />
      <BuiltWith {...d} />
    </main>
  )
}
