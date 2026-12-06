// Copies the doorman's variables (KEY=value lines for Railway's Variables → Raw Editor) to the clipboard.
// It contains DOORMAN_KEY, so it is never printed: macOS pbcopy, else written to .env.railway (gitignored).
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { DOORMAN_KEYS } from './doorman-env'
import { getEnvValue } from './dotenv'

const keys = DOORMAN_KEYS
const missing = keys.filter((k) => !getEnvValue(k) && !k.endsWith('RPC_URL'))
if (missing.length) console.log(`warning: not set yet: ${missing.join(', ')}`)
const lines = [...keys.filter(getEnvValue).map((k) => `${k}=${getEnvValue(k)}`), 'DB_PATH=/data/knock.sqlite'] // volume path
const copied = spawnSync('pbcopy', { input: lines.join('\n') }).status === 0
if (!copied) writeFileSync(new URL('../.env.railway', import.meta.url), lines.join('\n') + '\n', { mode: 0o600 })
console.log(
  `${lines.length} variables ${copied ? 'copied to the clipboard' : 'written to .env.railway'} (not printed: contains DOORMAN_KEY)`,
)
