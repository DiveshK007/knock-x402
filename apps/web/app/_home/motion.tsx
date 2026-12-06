'use client'
// Home-page motion: reveal-once for [data-reveal] blocks and a count-up for live numbers. Both stand still with
// prefers-reduced-motion (the CSS in globals.css only hides content when motion is welcome).
import { useEffect, useRef, useState } from 'react'

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// Marks every [data-reveal] block present at mount with data-in as it enters the viewport. Blocks already on screen
// (or scrolled past) are marked before hiding is switched on, so nothing visible blinks out.
export function useReveal() {
  useEffect(() => {
    if (still()) return
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (!e.isIntersecting) return
          e.target.setAttribute('data-in', '')
          io.unobserve(e.target)
        }),
      { rootMargin: '0px 0px -10% 0px' },
    )
    for (const el of document.querySelectorAll('[data-reveal]:not([data-in])'))
      if (el.getBoundingClientRect().top < innerHeight * 0.9) el.setAttribute('data-in', '')
      else io.observe(el)
    document.documentElement.classList.add('reveal-on')
    return () => {
      io.disconnect()
      document.documentElement.classList.remove('reveal-on')
    }
  }, [])
}

// Counts up from 0 the first time it is on screen with a value; later changes (the 10 s refresh) show at once.
// Screen readers get only the final value.
export function CountUp({
  value,
  format,
  fallback,
}: {
  value?: number
  format: (n: number) => string
  fallback: React.ReactNode
}) {
  const el = useRef<HTMLSpanElement>(null)
  const played = useRef(false)
  const [shown, setShown] = useState<number>()

  useEffect(() => {
    if (value === undefined) return
    if (played.current || !el.current || still()) return void ((played.current = true), setShown(value))
    let raf = 0
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      played.current = true
      const t0 = performance.now()
      const tick = (t: number) => {
        const p = Math.min(1, (t - t0) / 1100)
        setShown(p === 1 ? value : value * (1 - (1 - p) ** 3))
        if (p < 1) raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    })
    io.observe(el.current)
    return () => {
      io.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [value])

  if (value === undefined) return <>{fallback}</>
  return (
    <span ref={el}>
      <span aria-hidden="true">{format(shown ?? 0)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  )
}
