import { ImageResponse } from 'next/og'

// Shared-link card, rendered once at build time. Source: node_modules/next/dist/docs/.../opengraph-image.md
export const alt = 'Knock: pay a small fee to message an ENS name; the owner replies and keeps it, or taps Ignore and it is refunded.'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

const name = process.env.NEXT_PUBLIC_KNOCK_NAME ?? ''

// Archivo at the site's two widths (expanded for the plate and headline, normal for the line under it). The card
// still renders in the default font if Google Fonts can't be reached at build time.
async function archivo(axes: string) {
  try {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@${axes}`)).text()
    const src = css.match(/src: url\((.+?)\) format\('truetype'\)/)?.[1]
    return src ? await (await fetch(src)).arrayBuffer() : undefined
  } catch {
    return undefined
  }
}

export default async function Image() {
  const [wide, text] = await Promise.all([archivo('125,800'), archivo('100,400')])
  const fonts = [
    ...(wide ? [{ name: 'Archivo Expanded', data: wide, weight: 800 as const }] : []),
    ...(text ? [{ name: 'Archivo', data: text, weight: 400 as const }] : []),
  ]
  const panel = { background: '#8e2b19', borderRadius: 4, boxShadow: 'inset 0 0 0 5px #a3341f' }
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        background: '#f5f0e6',
        color: '#1c1915',
        fontFamily: 'Archivo',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 80px', flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          <div style={{ fontSize: 40, fontWeight: 800, fontFamily: 'Archivo Expanded' }}>Knock</div>
          {name && (
            <div
              style={{
                display: 'flex',
                fontSize: 24,
                fontWeight: 800,
                fontFamily: 'Archivo Expanded',
                color: '#3d2c0c',
                padding: '6px 14px',
                borderRadius: 3,
                background: 'linear-gradient(#e2c27a, #9c7428)',
              }}
            >
              {name}
            </div>
          )}
        </div>
        <div
          style={{
            fontSize: 68,
            fontWeight: 800,
            fontFamily: 'Archivo Expanded',
            lineHeight: 1.02,
            marginTop: 28,
            letterSpacing: -2,
          }}
        >
          Paid messages for ENS names
        </div>
        <div style={{ fontSize: 34, marginTop: 28, color: '#4a443c', lineHeight: 1.3 }}>
          {`Pay a small fee to message ${name || 'an ENS name'}. Reply keeps it. Ignore sends it back.`}
        </div>
        <div style={{ fontSize: 24, marginTop: 36, color: '#6b6359' }}>Testnets only. No real money moves.</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', width: 360, paddingRight: 80 }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            width: 260,
            height: 520,
            background: '#a3341f',
            borderRadius: '130px 130px 0 0',
            padding: '150px 26px 26px',
            gap: 18,
            position: 'relative',
          }}
        >
          <div style={{ display: 'flex', gap: 18, height: 70 }}>
            <div style={{ flex: 1, ...panel }} />
            <div style={{ flex: 1, ...panel }} />
          </div>
          <div style={{ display: 'flex', gap: 18, height: 130 }}>
            <div style={{ flex: 1, ...panel }} />
            <div style={{ flex: 1, ...panel }} />
          </div>
          <div style={{ display: 'flex', gap: 18, flex: 1 }}>
            <div style={{ flex: 1, ...panel }} />
            <div style={{ flex: 1, ...panel }} />
          </div>
          <div
            style={{
              position: 'absolute',
              left: 108,
              top: 214,
              width: 44,
              height: 44,
              borderRadius: 22,
              border: '7px solid #d9b45e',
            }}
          />
        </div>
      </div>
    </div>,
    { ...size, fonts },
  )
}
