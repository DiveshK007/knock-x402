// Fork test for pnpm setup-vault: drives its API exactly like the phone page does, using an anvil-unlocked
// account as "the wallet" (eth_sendTransaction + eth_signTypedData_v4, the same EIP-1193 calls the page makes).
// Run: pnpm tsx scripts/e2e-setup-fork.ts
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createPublicClient, http, parseEther, toHex, type Hex } from 'viem'
import { generatePrivateKey, privateKeyToAddress } from 'viem/accounts'
import { baseSepolia } from 'viem/chains'

const PORT = 8650
const API = 'http://127.0.0.1:4050'
const rpcUrl = `http://127.0.0.1:${PORT}`
const anvil = spawn('anvil', ['--fork-url', 'https://sepolia.base.org', '--port', String(PORT), '--silent'])
const pc = createPublicClient({ chain: baseSepolia, transport: http(rpcUrl) })
const rpc = <T>(method: string, params: unknown[]) => pc.request({ method, params } as never) as Promise<T>
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
let server: ReturnType<typeof spawn> | undefined
const stop = () => (server?.kill(), anvil.kill())

try {
  for (let i = 0; i < 60; i++)
    if (await pc.getChainId().catch(() => 0)) break
    else await sleep(500)
  const [owner] = await rpc<Hex[]>('eth_accounts', [])
  const doormanKey = generatePrivateKey()
  await rpc('anvil_setBalance', [privateKeyToAddress(doormanKey), toHex(parseEther('1'))])
  const envFile = join(mkdtempSync(join(tmpdir(), 'knock-')), '.env')
  writeFileSync(envFile, '')
  server = spawn('pnpm', ['-s', 'tsx', 'scripts/setup-vault.ts'], {
    env: {
      ...process.env,
      OWNER_ADDRESS: owner,
      DOORMAN_KEY: doormanKey,
      ENS_OWNER_KEY: generatePrivateKey(),
      RECOVERY_ADDRESS: privateKeyToAddress(generatePrivateKey()), // a separate cold wallet
      USDC_BASE_SEPOLIA: '0x036CbD53842c5426634e7929541eC2318f3dCF7e', // test value: Base Sepolia USDC (Circle docs)
      BASE_SEPOLIA_RPC_URL: rpcUrl,
      SETUP_PORT: '4050',
      SETUP_TUNNEL: '0',
      KNOCK_ENV_FILE: envFile,
    },
    stdio: ['ignore', 'inherit', 'inherit'],
  })
  const api = async <T>(path: string, body?: unknown): Promise<T> => {
    const r = await fetch(API + path, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) })
    const j = await r.json()
    if (!r.ok) throw new Error(`${path}: ${j.error}`)
    return j
  }
  for (let i = 0; i < 60; i++)
    if (
      await fetch(API + '/').then(
        () => true,
        () => false,
      )
    )
      break
    else await sleep(500)

  const page = await (await fetch(API + '/')).text()
  if (!page.includes('Knock vault setup')) throw new Error('page not served')
  // A stranger cannot set VAULT_ADDRESS with a tx that is not the owner's mint from the official factory.
  const strangerTx = await rpc<Hex>('eth_sendTransaction', [{ from: owner, to: owner, value: '0x0' }])
  const stranger = await fetch(API + '/api/minted', { method: 'POST', body: JSON.stringify({ hash: strangerTx }) })
  if (stranger.ok) throw new Error('setup accepted a non-mint tx as the vault')
  const tx = await api<Record<string, Hex>>('/api/mint', {})
  const hash = await rpc<Hex>('eth_sendTransaction', [tx]) // what the phone wallet does
  const { vault } = await api<{ vault: Hex }>('/api/minted', { hash })
  console.log(`minted ${vault}`)
  if (!readFileSync(envFile, 'utf8').includes(`VAULT_ADDRESS=${vault}`)) throw new Error('VAULT_ADDRESS not written')

  const { token, typedData } = await api<{ token: string; typedData: string[] }>('/api/config/prepare', {})
  console.log(`${typedData.length} payloads to sign`)
  const signatures = []
  for (const td of typedData) signatures.push(await rpc<Hex>('eth_signTypedData_v4', [owner, td])) // phone signs
  await api('/api/config/prepare', {}) // a stranger prepares meanwhile: the owner's token must still work
  const done = await api<{ txs: string[]; problems: string[] }>('/api/config/submit', { token, signatures })
  if (done.problems.length) throw new Error(`gaps after configure: ${done.problems.join('; ')}`)
  const again = await api<{ typedData: string[] }>('/api/config/prepare', {})
  if (again.typedData.length) throw new Error('configure is not idempotent: work left after success')
  const info = await api<{ problems: string[] }>('/api/info')
  if (info.problems.length) throw new Error('info reports problems')
  console.log(`PASS: setup-vault mint + ${done.txs.length} config batches, check-vault clean, idempotent`)
} finally {
  stop()
}
