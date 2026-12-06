// Refreshes apps/doorman/seed.json from the HOSTED doorman before a redeploy (Render keeps no disk, so a new instance
// starts from the seed). Ids are not public, so pass the ids of knocks made since the last seed (from the Telegram
// pings); every row is re-read from GET /knocks/:id, and paymentNonce (never served) comes from the old seed or from
// the token's AuthorizationUsed event in the payment tx. Run: pnpm doorman:seed-from-live <id> [<id>...]
import { readFileSync, writeFileSync } from 'node:fs'
import { createPublicClient, http, keccak256, toHex, type Hex } from 'viem'
import { baseSepolia } from 'viem/chains'
import { getEnvValue } from './dotenv'

const api = (getEnvValue('PUBLIC_DOORMAN_URL') || getEnvValue('PUBLIC_BASE_URL')).replace(/\/$/, '')
const seedFile = new URL('../apps/doorman/seed.json', import.meta.url)
const old: Record<string, unknown>[] = JSON.parse(readFileSync(seedFile, 'utf8'))
const ids = [...new Set([...old.map((k) => k.id as string), ...process.argv.slice(2)])]
const rpc = createPublicClient({ chain: baseSepolia, transport: http(getEnvValue('BASE_SEPOLIA_RPC_URL') || undefined) })
const AUTHORIZATION_USED = keccak256(toHex('AuthorizationUsed(address,bytes32)'))

const rows = []
for (const id of ids) {
  const r = await fetch(`${api}/knocks/${id}`)
  if (!r.ok) throw new Error(`${id}: HTTP ${r.status} from ${api}`)
  const { vault: _v, token, chainId: _c, actionTxs, ...row } = await r.json()
  let paymentNonce = old.find((k) => k.id === id)?.paymentNonce as string | undefined
  if (!paymentNonce) {
    const receipt = await rpc.getTransactionReceipt({ hash: row.paymentTx as Hex })
    const log = receipt.logs.find(
      (l) => l.topics[0] === AUTHORIZATION_USED && l.address.toLowerCase() === String(token).toLowerCase(),
    )
    if (!log?.topics[2]) throw new Error(`${id}: no AuthorizationUsed event in ${row.paymentTx}`)
    paymentNonce = log.topics[2]
  }
  rows.push({ ...row, actionTxs: actionTxs?.length ? JSON.stringify(actionTxs) : null, paymentNonce })
}
writeFileSync(seedFile, JSON.stringify(rows))
console.log(`apps/doorman/seed.json: ${rows.length} knocks from ${api}. Next: pnpm deploy:render`)
