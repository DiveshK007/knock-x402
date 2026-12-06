// Node-only. Loads the repo-root .env (absent in hosted deploys, where vars are injected).
try {
  process.loadEnvFile(new URL('../../.env', import.meta.url))
} catch {}

// Entry points print one-line errors; DEBUG=1 shows the full error.
process.on('uncaughtException', (e: Error & { shortMessage?: string }) => {
  console.error(process.env.DEBUG ? e : `error: ${e.shortMessage ?? e.message}`)
  process.exit(1)
})

export function env(key: string): string {
  const v = process.env[key]?.trim()
  if (!v) throw new Error(`${key} is not set: fill it in .env (see .env.example and docs/MANUAL_STEPS.md)`)
  return v
}
