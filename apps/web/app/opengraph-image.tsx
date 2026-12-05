import { ImageResponse } from 'next/og'

// Shared-link card, rendered once at build time. Source: node_modules/next/dist/docs/.../opengraph-image.md
export const alt = 'Knock: agents pay to message you. Ignored knocks are refunded.'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

const name = process.env.NEXT_PUBLIC_KNOCK_NAME ?? ''

export default function Image() {
  const panel = { background: '#8e2b19', borderRadius: 4, boxShadow: 'inset 0 0 0 5px #a3341f' }
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', background: '#f5f0e6', color: '#1c1915' }}>
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 80px', flex: 1 }}>
        <div style={{ fontSize: 40, fontWeight: 700, color: '#a3341f' }}>Knock</div>
        <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.02, marginTop: 24, letterSpacing: -2 }}>
          Agents will DM you for free.
        </div>
        <div style={{ fontSize: 34, marginTop: 28, color: '#4a443c', lineHeight: 1.3 }}>
          {`Knock makes them pay${name ? ` to reach ${name}` : ''}. Ignore them and they are refunded.`}
        </div>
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
    size,
  )
}
