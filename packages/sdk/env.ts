// Node-only. Loads the repo-root .env (absent in hosted deploys, where vars are injected).
try {
  process.loadEnvFile(new URL('../../.env', import.meta.url))
} catch {}

export function env(key: string): string {
  const v = process.env[key]?.trim()
  if (!v) throw new Error(`${key} is not set: fill it in .env (see .env.example and MANUAL_STEPS.md)`)
  return v
}
