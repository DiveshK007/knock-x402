import type { NextConfig } from 'next'
import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

// Monorepo: take only the browser-safe NEXT_PUBLIC_* values from the repo-root .env (hosted builds set them directly).
const rootEnv = new URL('../../.env', import.meta.url)
if (existsSync(rootEnv))
  for (const [k, v] of Object.entries(parseEnv(readFileSync(rootEnv, 'utf8'))))
    if (k.startsWith('NEXT_PUBLIC_') && !process.env[k]) process.env[k] = v

const nextConfig: NextConfig = {
  // Source: node_modules/next/dist/docs/app/getting-started/css.md (Tailwind via Turbopack loader)
  turbopack: { rules: { '*.css': { loaders: ['@tailwindcss/turbopack'] } } },
  // ERC-8004 agentURI convention: the agent registration file lives under /.well-known on the agent's domain.
  async rewrites() {
    return [{ source: '/.well-known/agent-registration.json', destination: '/api/agent-registration' }]
  },
}
export default nextConfig
