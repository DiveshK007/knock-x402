// 404: a shut door and the way home. Server component, no client script.
import { DoorGlyph } from './brand'

export const metadata = { title: 'Page not found' }

export default function NotFound() {
  return (
    <main id="main" className="mx-auto flex min-h-[80svh] max-w-xl flex-col justify-center px-5 pt-24 pb-16">
      <DoorGlyph className="h-20 w-auto self-start" />
      <p className="label mt-8">Error 404</p>
      <h1 className="font-title mt-2 text-[clamp(1.75rem,2.4vw+1rem,2.625rem)]">No one lives at this address</h1>
      <p className="mt-4 text-[1.125rem] leading-[1.5] text-ink-soft">
        The link may be cut short. A knock&rsquo;s status link looks like /k/ followed by a long id, and an approve link
        like /approve/ followed by one.
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
        <a href="/" className="btn btn-door">
          Go to the home page
        </a>
        <a href="/#knock" className="underline">
          Send a knock
        </a>
      </div>
    </main>
  )
}
