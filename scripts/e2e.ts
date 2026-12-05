// The whole product end to end on local forks, never a real network: Sepolia fork :8711 (ENS), Base Sepolia fork
// :8712 (USDC + vault), local x402 facilitator :4032, the REAL doorman (apps/doorman/index.ts) on :4031 and the REAL
// CLI as child processes, the approve API driven exactly like apps/web/app/approve/[id]/page.tsx, then check-vault,
// replay-test, negative-test and proof. Fresh keys every run (never printed). Every key of .env / .env.example is
// blanked in child envs (env.ts never overrides a set var), so no real key, RPC or Telegram bot can leak in.
// docs/proof.md and docs/negative-test.json are restored afterwards: fork data must not pose as real proof.
// Run: pnpm tsx scripts/e2e.ts   (SEPOLIA_FORK_URL / BASE_FORK_URL override the public fork sources)
import { BasicFactory } from '@bloxchain/sdk'
import { fromJson, knock, toJson } from '@knock/sdk'
import { TIME_LOCK_SEC, mintVaultTx, openVault } from '@knock/sdk/vault'
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseEnv } from 'node:util'
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  erc20Abi,
  http,
  isAddressEqual,
  parseEther,
  toHex,
  type Address,
  type Chain,
  type Hex,
} from 'viem'
import { generatePrivateKey, privateKeyToAccount, privateKeyToAddress } from 'viem/accounts'
import { baseSepolia, sepolia } from 'viem/chains'
import { normalize } from 'viem/ens'
import { startFacilitator } from './local-facilitator'

const SEPOLIA_RPC = 'http://127.0.0.1:8711'
const BASE_RPC = 'http://127.0.0.1:8712'
const DOORMAN = 'http://127.0.0.1:4031'
const FACILITATOR_PORT = 4032
const USDC: Address = '0x036CbD53842c5426634e7929541eC2318f3dCF7e' // Circle: Base Sepolia USDC
const PRICE = 100_000n // 0.10 USDC
const FUNDING = 1_000_000n // sender starts with 1 USDC
const root = new URL('..', import.meta.url).pathname
const chain: Chain = baseSepolia // plain Chain: the Bloxchain SDK classes take generic clients

// ---- processes -------------------------------------------------------------------------------------------------
const children = new Set<ChildProcess>()
// detached = own process group, so pnpm -> tsx -> node all die together.
const kill = (p: ChildProcess) => {
  try {
    process.kill(-p.pid!, 'SIGTERM')
  } catch {}
}
process.on('exit', () => children.forEach(kill))
process.on('SIGINT', () => process.exit(130))

const dotenvKeys = ['.env', '.env.example'].flatMap((f) =>
  existsSync(root + f) ? Object.keys(parseEnv(readFileSync(root + f, 'utf8'))) : [],
)
const childEnv = (extra: Record<string, string>) => ({
  ...process.env,
  ...Object.fromEntries(dotenvKeys.map((k) => [k, ''])),
  ...extra,
})

// `pnpm tsx <file>` from the repo root; output is echoed with a prefix and returned.
function start(file: string, args: string[], env: Record<string, string>, onOut?: (s: string) => void) {
  const p = spawn('pnpm', ['-s', 'tsx', file, ...args], { cwd: root, env: childEnv(env), detached: true })
  children.add(p)
  const tag = `  [${file.split('/').at(-2) === 'doorman' ? 'doorman' : file.split('/').pop()}] `
  const echo = (d: Buffer) => {
    const s = d.toString()
    onOut?.(s)
    process.stdout.write(s.replace(/^(?=.)/gm, tag))
  }
  p.stdout!.on('data', echo)
  p.stderr!.on('data', echo)
  p.on('exit', () => children.delete(p))
  return p
}
const run = (file: string, args: string[], env: Record<string, string>, timeoutMs = 300_000) =>
  new Promise<string>((ok, fail) => {
    let out = ''
    const p = start(file, args, env, (s) => (out += s))
    const t = setTimeout(() => kill(p), timeoutMs)
    p.on('exit', (code) => {
      clearTimeout(t)
      if (code === 0) ok(out)
      else fail(new Error(`${file} ${args.join(' ')} exited with ${code}`))
    })
  })

const busy = (port: number) =>
  new Promise<boolean>((r) => {
    const s = connect(port, '127.0.0.1')
      .on('connect', () => (s.destroy(), r(true)))
      .on('error', () => r(false))
  })
const until = async <T>(what: string, f: () => Promise<T | undefined | false>, ms = 60_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(500)) {
    const v = await f().catch(() => undefined)
    if (v) return v
  }
  throw new Error(`timed out waiting for ${what}`)
}

// ---- steps + report --------------------------------------------------------------------------------------------
const results: { step: string; result: 'PASS' | 'FAIL' | 'SKIP'; note: string }[] = []
async function step(name: string, fn: () => Promise<string | void>) {
  if (results.some((r) => r.result === 'FAIL')) return void results.push({ step: name, result: 'SKIP', note: '' })
  console.log(`\n== ${name}`)
  try {
    results.push({ step: name, result: 'PASS', note: (await fn()) ?? '' })
  } catch (e) {
    console.error(process.env.DEBUG ? e : `FAIL: ${(e as Error).message}`)
    results.push({ step: name, result: 'FAIL', note: (e as Error).message.split('\n')[0].slice(0, 120) })
  }
}

// ---- state -----------------------------------------------------------------------------------------------------
const sep = createTestClient({ mode: 'anvil', chain: sepolia, transport: http(SEPOLIA_RPC) })
const sepPublic = createPublicClient({ chain: sepolia, transport: http(SEPOLIA_RPC) })
let closeFacilitator = async (): Promise<unknown> => undefined
const base = createTestClient({ mode: 'anvil', chain, transport: http(BASE_RPC) })
const pc = createPublicClient({ chain, transport: http(BASE_RPC) })
const usdc = (a: Address) => pc.readContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [a] })

const ensOwnerKey = generatePrivateKey()
const owner = privateKeyToAccount(generatePrivateKey()) // the vault owner's phone wallet, signing in-process
const doormanKey = generatePrivateKey()
const doorman = privateKeyToAccount(doormanKey)
const recovery = privateKeyToAddress(generatePrivateKey())
const senderKey = generatePrivateKey()
const sender = privateKeyToAccount(senderKey)
const facilitatorKey = generatePrivateKey()
const name = normalize(`knock-e2e-${toHex(crypto.getRandomValues(new Uint8Array(4))).slice(2)}.eth`)
const ownerWallet = createWalletClient({ account: owner, chain, transport: http(BASE_RPC) })
type TypedData = Parameters<typeof ownerWallet.signTypedData>[0]
let vault: Address = '0x'
let doormanOut = ''
const tmp = mkdtempSync(join(tmpdir(), 'knock-e2e-'))
const onChain = () => ({ ENS_NAME: name, SEPOLIA_RPC_URL: SEPOLIA_RPC, BASE_SEPOLIA_RPC_URL: BASE_RPC })

// Same helper as apps/web/app/approve/[id]/page.tsx: toJson bodies, fromJson replies.
const api = async <T>(path: string, body?: unknown): Promise<T> => {
  const res = await fetch(DOORMAN + path, body === undefined ? {} : { method: 'POST', body: toJson(body) })
  const data = fromJson<T & { error?: string }>(await res.text())
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
  return data
}
type Knock = {
  status: string
  refundTxId: string | null
  paymentTx: string | null
  actionTxs: string[]
  sender: string
}
type FeedKnock = { id?: string; paymentTx: string | null; status: string; message?: string; reply?: string }
// The feed carries no knock ids (they are approve-link capabilities): find an entry by its payment tx.
async function feedEntry(id: string) {
  const { paymentTx } = await api<Knock & { paymentTx: string }>(`/knocks/${id}`)
  const feed = await api<FeedKnock[]>('/knocks')
  assert.ok(
    feed.every((f) => f.id === undefined),
    'feed must not expose knock ids',
  )
  return feed.find((f) => f.paymentTx === paymentTx)
}
const delivered = (id: string) =>
  until(`knock ${id} DELIVERED`, async () => {
    const k = await api<Knock>(`/knocks/${id}`)
    return k.status === 'DELIVERED' && k.refundTxId ? k : undefined
  })
// The approve page's decide(): prepare -> wallet signs each typed data -> submit.
async function decide(id: string, action: 'ignore' | 'reply', reply?: string) {
  const { token, typedData } = await api<{ token: string; typedData: TypedData[] }>(`/knocks/${id}/prepare`, {
    action,
    owner: owner.address,
  })
  const signatures: Hex[] = []
  for (const td of typedData) signatures.push(await ownerWallet.signTypedData({ ...td, account: owner } as TypedData))
  return api<{ status: string; txs: Hex[] }>(`/knocks/${id}/submit`, { token, signatures, reply })
}

const proofPath = join(root, 'docs/proof.md')
const negPath = join(root, 'docs/negative-test.json')
let restoreDocs: (() => void) | undefined
// Also on Ctrl-C (SIGINT -> process.exit skips finally): fork data must never stay in docs/.
process.on('exit', () => restoreDocs?.())

try {
  await step('1. forks + local facilitator', async () => {
    for (const port of [8711, 8712, 4031, FACILITATOR_PORT])
      if (await busy(port)) throw new Error(`port ${port} is already in use`)
    const anvil = existsSync(`${homedir()}/.foundry/bin/anvil`) ? `${homedir()}/.foundry/bin/anvil` : 'anvil'
    for (const [fork, port] of [
      [process.env.SEPOLIA_FORK_URL ?? 'https://ethereum-sepolia-rpc.publicnode.com', 8711],
      [process.env.BASE_FORK_URL ?? 'https://sepolia.base.org', 8712],
    ])
      children.add(spawn(anvil, ['--fork-url', String(fork), '--port', String(port), '--silent'], { detached: true }))
    await until('Sepolia fork', async () => (await sepPublic.getChainId()) === sepolia.id)
    await until('Base Sepolia fork', async () => (await pc.getChainId()) === baseSepolia.id)

    await sep.setBalance({ address: privateKeyToAddress(ensOwnerKey), value: parseEther('1') })
    for (const a of [owner.address, doorman.address, privateKeyToAddress(facilitatorKey)])
      await base.setBalance({ address: a, value: parseEther('1') })
    await base.request({ method: 'anvil_dealERC20' as never, params: [sender.address, USDC, toHex(FUNDING)] as never })
    assert.equal(await usdc(sender.address), FUNDING, 'sender funded with 1 USDC')
    assert.equal(await pc.getBalance({ address: sender.address }), 0n, 'sender holds no ETH')

    const fac = await startFacilitator({ rpcUrl: BASE_RPC, key: facilitatorKey, port: FACILITATOR_PORT })
    closeFacilitator = fac.close
    return `facilitator ${fac.url} (${fac.network})`
  })

  await step('2. mint + configure the vault (Base fork)', async () => {
    const mint = mintVaultTx(chain.id, { owner: owner.address, doorman: doorman.address, recovery })
    const receipt = await pc.waitForTransactionReceipt({ hash: await ownerWallet.sendTransaction(mint) })
    assert.equal(receipt.status, 'success', 'mint mined')
    vault = new BasicFactory(pc, undefined, mint.to, chain).cloneAddressFromReceipt(receipt)!
    assert.ok(vault, 'vault address in the mint receipt')
    const v = openVault({ address: vault, chain, account: doorman, rpcUrl: BASE_RPC })
    const setup = await v.configureVault(owner.address, USDC)
    // The phone gets typed data as JSON (fromJson(toJson(...))), signs all, the doorman submits in order.
    const sigs: Hex[] = []
    for (const p of setup)
      sigs.push(await ownerWallet.signTypedData({ ...fromJson<TypedData>(toJson(p.typedData)), account: owner }))
    for (const [i, p] of setup.entries()) await v.submit(p.unsigned, sigs[i])
    const policy = { owner: owner.address, doorman: doorman.address, token: USDC, timeLockSec: TIME_LOCK_SEC }
    assert.deepEqual(await v.check(policy), [], 'vault.check() finds no problems')
    return `vault ${vault}, ${setup.length} setup batches`
  })

  await step('3. register ENS name + set records (Sepolia fork)', async () => {
    const env = {
      ...onChain(),
      ENS_OWNER_KEY: ensOwnerKey,
      PUBLIC_DOORMAN_URL: DOORMAN,
      KNOCK_PRICE: PRICE.toString(),
      USDC_BASE_SEPOLIA: USDC,
      VAULT_ADDRESS: vault,
    }
    // Commit-reveal waits on chain time: Sepolia's blocks, sped up (as in scripts/e2e-ens-fork.ts).
    const ticker = setInterval(
      () =>
        void sep
          .increaseTime({ seconds: 15 })
          .then(() => sep.mine({ blocks: 1 }))
          .catch(() => {}),
      1000,
    )
    try {
      await run('scripts/register-ens.ts', [], env)
    } finally {
      clearInterval(ticker)
    }
    await run('scripts/set-records.ts', [], env)
    return name
  })

  await step('4. real doorman boots from ENS (apps/doorman/index.ts)', async () => {
    const p = start(
      'apps/doorman/index.ts',
      [],
      {
        ...onChain(),
        VAULT_ADDRESS: vault,
        DOORMAN_KEY: doormanKey,
        FACILITATOR_URL: `http://127.0.0.1:${FACILITATOR_PORT}`,
        PUBLIC_BASE_URL: 'http://127.0.0.1:3000',
        PORT: '4031',
        DB_PATH: join(tmp, 'knock.sqlite'),
      },
      (s) => (doormanOut += s),
    )
    let exited = false
    p.on('exit', () => (exited = true))
    const health = await until('doorman /health', async () => {
      if (exited) throw new Error('doorman exited')
      return (await fetch(`${DOORMAN}/health`)).json() as Promise<{ endpoint: string }>
    })
    if (exited) throw new Error('doorman exited during boot')
    assert.equal(health.endpoint, `${DOORMAN}/knock`)
    assert.match(doormanOut, /TELEGRAM_BOT_TOKEN \/ TELEGRAM_CHAT_ID not set/, 'Telegram is off (logs only)')
  })

  let first = ''
  await step('5. CLI resolve + CLI send -> PAID -> DELIVERED, fee in vault', async () => {
    const out = await run('packages/cli/index.ts', ['resolve', name], onChain())
    const rec = Object.fromEntries(
      out
        .trim()
        .split('\n')
        .map((l) => l.trim().split(/\s+/, 2)),
    )
    assert.deepEqual(
      [rec.endpoint, rec.price, rec.chainId, rec.token, rec.vault],
      [`${DOORMAN}/knock`, PRICE.toString(), String(baseSepolia.id), USDC, vault],
      'CLI resolve prints the five ENS values',
    )
    const sent = await run('packages/cli/index.ts', ['send', name, 'hello'], { ...onChain(), SENDER_KEY: senderKey })
    first = sent.match(/^PAID: knock (\S+)$/m)?.[1] ?? ''
    assert.ok(first, 'CLI printed PAID: knock <id>')
    const k = await delivered(first)
    assert.equal((await pc.getTransactionReceipt({ hash: k.paymentTx as Hex })).status, 'success', 'payment mined')
    assert.ok(isAddressEqual(k.sender as Address, sender.address), 'payer recorded')
    assert.equal(await usdc(vault), PRICE, 'vault holds the fee')
    assert.equal(await usdc(sender.address), FUNDING - PRICE, 'sender paid the fee')
    // The notice follows a bounded ENS identity lookup, so wait for it rather than checking at DELIVERED.
    const notice = new RegExp(`\\[telegram not configured\\][^]*http://127.0.0.1:3000/approve/${first}`)
    await until('Telegram notice logged', async () => notice.test(doormanOut) || undefined)
    return `knock ${first}, refund txId ${k.refundTxId}`
  })

  await step('6. Ignore via the approve API -> REFUNDED', async () => {
    const r = await decide(first, 'ignore')
    assert.equal(r.status, 'REFUNDED')
    assert.equal((await api<Knock>(`/knocks/${first}`)).status, 'REFUNDED')
    assert.equal(await usdc(sender.address), FUNDING, 'sender balance restored')
    assert.equal(await usdc(vault), 0n, 'vault paid the refund')
    return `tx ${r.txs[0]}`
  })

  let second = ''
  await step('7. SDK knock (public) -> Reply -> REPLIED, fee to owner, text in feed', async () => {
    const r = await knock(name, { from: 'e2e@knock', message: 'hello in public', public: true }, sender, {
      rpcUrl: SEPOLIA_RPC,
    })
    assert.equal(r.status, 'PAID')
    second = r.id
    await delivered(second)
    const replied = await decide(second, 'reply', 'thanks, talk soon')
    assert.equal(replied.status, 'REPLIED')
    assert.equal(replied.txs.length, 2, 'cancel + release')
    assert.equal(await usdc(owner.address), PRICE, 'owner received the fee')
    assert.equal(await usdc(vault), 0n)
    const shown = await feedEntry(second)
    assert.deepEqual([shown?.status, shown?.message, shown?.reply], ['REPLIED', 'hello in public', 'thanks, talk soon'])
    assert.equal((await feedEntry(first))?.message, undefined, 'refunded knock text stays private')
  })

  await step('8a. scripts/check-vault.ts', async () => {
    const out = await run('scripts/check-vault.ts', [], {
      ...onChain(),
      VAULT_ADDRESS: vault,
      DOORMAN_KEY: doormanKey,
      OWNER_ADDRESS: owner.address,
    })
    assert.match(out, /^OK: /m)
  })

  let third = ''
  await step('8b. scripts/replay-test.ts', async () => {
    const out = await run('scripts/replay-test.ts', [], { ...onChain(), SENDER_KEY: senderKey })
    assert.match(out, /^OK: replayed payment rejected$/m)
    third = out.match(/^first: +PAID (\S+)/m)?.[1] ?? ''
    assert.ok(third, 'first knock PAID')
    await delivered(third) // the doorman key is idle again before negative-test uses it
    assert.equal(await usdc(vault), PRICE, 'vault holds the replay-test fee')
    return `knock ${third}`
  })

  // Snapshot before anything writes into docs/.
  const proofBefore = readFileSync(proofPath, 'utf8')
  const negBefore = existsSync(negPath) ? readFileSync(negPath, 'utf8') : undefined
  restoreDocs = () => {
    writeFileSync(proofPath, proofBefore)
    if (negBefore === undefined) rmSync(negPath, { force: true })
    else writeFileSync(negPath, negBefore)
    restoreDocs = undefined
  }

  await step('8c. scripts/negative-test.ts (doorman pays itself)', async () => {
    const before = await usdc(vault)
    const out = await run('scripts/negative-test.ts', [], { ...onChain(), DOORMAN_KEY: doormanKey })
    const reason = out.match(/^reverted: \S+ \((\w+)\)$/m)?.[1]
    assert.ok(reason, 'mined revert')
    assert.match(out, new RegExp(`vault balance before ${before}, after ${before}`))
    assert.equal(await usdc(vault), before, 'vault balance unchanged')
    assert.equal(await usdc(doorman.address), 0n, 'doorman got nothing')
    return `reverted with ${reason}, vault still ${before}`
  })

  await step('8d. Reply to a non-public knock: feed hides its text', async () => {
    assert.equal((await decide(third, 'reply', 'private reply')).status, 'REPLIED')
    const k = await feedEntry(third)
    assert.equal(k?.status, 'REPLIED')
    assert.equal(k?.message, undefined)
    assert.equal(await usdc(owner.address), 2n * PRICE)
  })

  await step('8e. scripts/proof.ts', async () => {
    await run('scripts/proof.ts', [], onChain())
    const md = readFileSync(proofPath, 'utf8')
    for (const [id, status] of [
      [first, 'REFUNDED'],
      [second, 'REPLIED'],
      [third, 'REPLIED'],
    ]) {
      // proof.md is built from the public feed, which carries payment txs but no knock ids.
      const { paymentTx } = await api<Knock & { paymentTx: string }>(`/knocks/${id}`)
      const row = md.split('\n').find((l) => l.includes(paymentTx.slice(0, 10)))
      assert.ok(row?.includes(`| ${status} |`), `proof lists knock ${id} (${paymentTx.slice(0, 10)}) as ${status}`)
      assert.ok(!md.includes(id), 'proof never prints a knock id (approve-link capability)')
    }
    assert.match(md, /Doorman tried to pay itself .* reverted/)
    assert.ok(md.includes(vault), 'proof shows the vault')
  })
} finally {
  restoreDocs?.()
  children.forEach(kill)
  await closeFacilitator()
  rmSync(tmp, { recursive: true, force: true })
  console.log(`\n${'STEP'.padEnd(72)} RESULT  NOTE`)
  for (const r of results) console.log(`${r.step.padEnd(72)} ${r.result.padEnd(7)} ${r.note}`)
  const ok = results.length > 0 && results.every((r) => r.result === 'PASS')
  console.log(ok ? '\nPASS: whole product on local forks' : '\nFAIL')
  process.exit(ok ? 0 : 1)
}
