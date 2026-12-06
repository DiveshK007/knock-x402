import { chainById, ensClient, resolveKnock, senderIdentity, txUrl } from '@knock/sdk'
import { env } from '@knock/sdk/env'
import { openVault } from '@knock/sdk/vault'
import {
  createPublicClient,
  formatUnits,
  getAddress,
  http,
  isAddressEqual,
  parseAbi,
  type Address,
  type Hex,
  type PublicClient,
} from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { existsSync, readFileSync } from 'node:fs'
import { createApp, errMsg } from './app'
import { settlementChecker } from './settlement'
import { openDb, seedIfEmpty, type Knock } from './db'
import { notify, telegramConfigured, untilText } from './notify'

// The doorman reads its own name at boot: price, token, chain and vault come from ENS, not from config.
const name = env('ENS_NAME')
const config = await resolveKnock(name, process.env.SEPOLIA_RPC_URL)
const payTo = getAddress(env('VAULT_ADDRESS'))
if (!isAddressEqual(payTo, config.vault))
  throw new Error(`${name} vault record is ${config.vault} but VAULT_ADDRESS is ${payTo}: run pnpm set-records`)

const chain = chainById(config.chainId)
if (!chain) throw new Error(`unknown chain ${config.chainId}`)
const rpcUrl = process.env.BASE_SEPOLIA_RPC_URL
const rpc = createPublicClient({ chain, transport: http(rpcUrl || undefined) })
// EIP-3009 signatures use the token's EIP-712 domain; read it (and display units) from the token itself.
const erc20 = parseAbi([
  'function name() view returns (string)',
  'function version() view returns (string)',
  'function decimals() view returns (uint8)',
  'function symbol() view returns (string)',
])
const read = <F extends 'name' | 'version' | 'decimals' | 'symbol'>(functionName: F) =>
  rpc.readContract({ address: config.token, abi: erc20, functionName })
const [tokenName, tokenVersion, decimals, symbol] = await Promise.all([
  read('name'),
  read('version'),
  read('decimals'),
  read('symbol'),
])

// Issue 2 runs with a plain wallet as payTo; the refund flow needs the Bloxchain account (a contract).
const isVault = ((await rpc.getCode({ address: payTo })) ?? '0x').length > 2
const doorman = privateKeyToAccount(env('DOORMAN_KEY') as Hex)
const vault = isVault ? openVault({ address: payTo, chain, account: doorman, rpcUrl }) : undefined
const publicBase = env('PUBLIC_BASE_URL').replace(/\/$/, '')

const db = openDb(process.env.DB_PATH || new URL('knock.sqlite', import.meta.url).pathname)
// History for a fresh host (`pnpm doorman:export`): KNOCK_SEED_B64 (a private host variable) or seed.json
// (gitignored). Imported only into an empty database, so a host without a persistent disk restarts from it.
const seedFile = new URL('seed.json', import.meta.url)
const seed = process.env.KNOCK_SEED_B64
  ? Buffer.from(process.env.KNOCK_SEED_B64, 'base64').toString('utf8')
  : existsSync(seedFile) && readFileSync(seedFile, 'utf8')
if (seed) console.log(`seeded ${seedIfEmpty(db, JSON.parse(seed))} knocks`)
const getKnock = db.prepare<[string], Knock>('SELECT * FROM knocks WHERE id = ?')
const setRequestTx = db.prepare(`UPDATE knocks SET refundRequestTx = ? WHERE id = ?`)
const setDelivered = db.prepare(
  `UPDATE knocks SET refundTxId = ?, refundRequestTx = ?, releaseTime = ?, status = 'DELIVERED' WHERE id = ?`,
)
const setNotified = db.prepare(`UPDATE knocks SET notifiedAt = ? WHERE id = ?`)
const setSenderEns = db.prepare(`UPDATE knocks SET senderEns = ? WHERE id = ?`)
const ens = ensClient(process.env.SEPOLIA_RPC_URL)
const usdc = (amount: string) => `${formatUnits(BigInt(amount), decimals)} ${symbol}`
const delivering = new Set<string>()

// Issue 4: after settlement, queue the refund (vault -> payer) behind the time lock, then tell the owner.
// Idempotent (reconcile() re-runs it): a broadcast request is recovered from its hash, never filed twice.
async function deliver(k0: Knock) {
  if (delivering.has(k0.id)) return
  delivering.add(k0.id)
  try {
    let k = getKnock.get(k0.id)!
    if (vault && !k.refundTxId) {
      const r =
        (k.refundRequestTx ? await vault.recoverRequest(k.refundRequestTx as Hex) : undefined) ??
        (await vault.requestTransfer(config.token, k.sender as Address, BigInt(k.amount), (hash) =>
          setRequestTx.run(hash, k.id),
        ))
      setDelivered.run(r.txId.toString(), r.hash, Number(r.releaseTime), k.id)
      console.log(`knock ${k.id}: refund request txId ${r.txId} ${txUrl(config.chainId, r.hash)}`)
      k = getKnock.get(k.id)!
    }
    if (k.notifiedAt) return
    // ENS as the sender's identity: shown as verified only if it resolves to the wallet that paid.
    // Bounded: reverse lookups can wait on offchain gateways, and the owner's notice must not wait with them.
    const who = await Promise.race([
      senderIdentity(ens, k.claimedFrom, k.sender as Address).catch(() => null),
      new Promise<null>((r) => setTimeout(() => r(null), 8000)),
    ])
    if (who) setSenderEns.run(who.name, k.id)
    const refundLine = k.refundTxId
      ? `Refund queued, approvable in ${untilText(k.releaseTime!)}.\n${txUrl(config.chainId, k.refundRequestTx!)}`
      : 'No vault yet (payTo is a plain wallet): refund not queued.'
    const from = who
      ? `${who.name} ✓ verified (${who.how})${k.fromName ? `, "${k.fromName}"` : ''}`
      : `${k.fromName ? `${k.fromName} / ` : ''}${k.claimedFrom} (not ENS-verified)`
    await notify(
      `New knock: ${usdc(k.amount)}\nFrom: ${from}\nPayer: ${k.sender}\n\n${k.message}\n\n${refundLine}`,
      `${publicBase}/approve/${k.id}`,
    )
    setNotified.run(Date.now(), k.id)
  } finally {
    delivering.delete(k0.id)
  }
}

const app = createApp({
  config,
  payTo,
  tokenDomain: { name: tokenName, version: tokenVersion },
  facilitatorUrl: env('FACILITATOR_URL'),
  db,
  vault,
  onPaid: deliver,
  settlementOf: settlementChecker(rpc as PublicClient, config.token, payTo),
})
const port = Number(process.env.PORT || 4021)
app.listen(port, () => {
  console.log(`doorman for ${name} on :${port}`, { ...config, price: usdc(config.price.toString()) })
  if (!vault) console.warn(`payTo ${payTo} is not a contract: running without refunds until the vault exists (Issue 3)`)
  if (!telegramConfigured) console.warn('TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID not set: notifications are logged only')
})
// Finish anything a crash, timeout or RPC error left half-done: now, then every minute.
const reconcile = () => app.reconcile().catch((e) => console.error(`reconcile failed: ${errMsg(e)}`))
reconcile()
setInterval(reconcile, 60_000).unref()
