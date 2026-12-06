// Configures the free Render web service the owner created in the dashboard (Render's API cannot create free
// services): sets the doorman's settings, plus the knock history (KNOCK_SEED_B64, from `pnpm doorman:export`), as
// private env vars (never printed); turns auto-deploy off (every deploy restarts on an empty disk); deploys; waits
// for /health; writes PUBLIC_DOORMAN_URL to .env. Run: pnpm deploy:render   Then: pnpm set-records (points ENS here).
// Needs RENDER_API_KEY (Render → Account Settings → API Keys). RENDER_SERVICE overrides the name knock-doorman.
// Docs: https://api-docs.render.com/reference (list services, update env vars, update service, trigger deploy).
import { existsSync, readFileSync } from 'node:fs'
import { DOORMAN_KEYS } from './doorman-env'
import { getEnvValue, setEnvValue } from './dotenv'

const apiKey = getEnvValue('RENDER_API_KEY')
if (!apiKey) throw new Error('set RENDER_API_KEY in .env (Render → Account Settings → API Keys)')
async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(`https://api.render.com/v1${path}`, {
    ...init,
    headers: { authorization: `Bearer ${apiKey}`, accept: 'application/json', 'content-type': 'application/json' },
  })
  const text = await r.text()
  if (!r.ok) throw new Error(`Render ${init.method ?? 'GET'} ${path}: ${r.status} ${text.slice(0, 300)}`)
  return (text ? JSON.parse(text) : undefined) as T
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const name = getEnvValue('RENDER_SERVICE') || 'knock-doorman'
type Service = { id: string; name: string; serviceDetails?: { url?: string } }
const found = await api<{ service: Service }[]>(`/services?name=${encodeURIComponent(name)}&limit=20`)
const service = found.map((f) => f.service).find((s) => s.name === name)
if (!service?.serviceDetails?.url) throw new Error(`no Render web service named ${name}: create it in the dashboard`)
const url = service.serviceDetails.url.replace(/\/$/, '')

const vars = DOORMAN_KEYS.filter(getEnvValue).map((key) => ({ key, value: getEnvValue(key) }))
const seedFile = new URL('../apps/doorman/seed.json', import.meta.url)
if (existsSync(seedFile)) vars.push({ key: 'KNOCK_SEED_B64', value: readFileSync(seedFile).toString('base64') })
await api(`/services/${service.id}/env-vars`, { method: 'PUT', body: JSON.stringify(vars) })
console.log(`env vars set on ${name}: ${vars.map((v) => v.key).join(', ')}`)
await api(`/services/${service.id}`, { method: 'PATCH', body: JSON.stringify({ autoDeploy: 'no' }) })

// The trigger answers with the new deploy, or with no body when one is already queued: then follow the latest.
const triggered = await api<{ id?: string } | undefined>(`/services/${service.id}/deploys`, {
  method: 'POST',
  body: JSON.stringify({ clearCache: 'do_not_clear' }),
})
const deploy = triggered?.id
  ? { id: triggered.id }
  : (await api<{ deploy: { id: string } }[]>(`/services/${service.id}/deploys?limit=1`))[0].deploy
let status = ''
for (let i = 0; i < 90 && !['live', 'build_failed', 'update_failed', 'canceled', 'deactivated'].includes(status); i++) {
  await sleep(10_000)
  const next = (await api<{ status: string }>(`/services/${service.id}/deploys/${deploy.id}`)).status
  if (next !== status) console.log(`deploy ${deploy.id}: ${(status = next)}`)
}
if (status !== 'live') throw new Error(`deploy ended as ${status || 'timeout'}: see the Render dashboard logs`)
const health = await fetch(`${url}/health`).then((r) => r.json() as Promise<{ ok?: boolean }>)
if (!health.ok) throw new Error(`${url}/health did not answer ok`)
setEnvValue('PUBLIC_DOORMAN_URL', url)
console.log(`live: ${url} (PUBLIC_DOORMAN_URL written to .env). Next: pnpm set-records`)
