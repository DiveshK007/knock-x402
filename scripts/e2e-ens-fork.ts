// Fork test: register-ens.ts + set-records.ts (run unchanged as child processes) against an anvil fork of Sepolia,
// then resolveKnock() must return exactly what was written. Never sends a transaction to a real network.
// Run: pnpm tsx scripts/e2e-ens-fork.ts  (starts `anvil --fork-url <SEPOLIA_RPC_URL or public RPC> --port 8701`
// unless a Sepolia fork already listens there; kills it at the end)
import { encodeEvmAsset, ensClient, getEnsData, KEYS, resolveKnock } from '@knock/sdk'
import '@knock/sdk/env' // loads .env, so SEPOLIA_RPC_URL (if set) is the fork source
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { homedir } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import {
  createTestClient,
  createWalletClient,
  http,
  labelhash,
  parseAbi,
  parseEther,
  publicActions,
  zeroAddress,
} from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { sepolia } from 'viem/chains'
import { normalize } from 'viem/ens'

const PORT = 8701
const ETH_REGISTRY = '0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4' // Sepolia ENSv2, docs.ens.domains/learn/deployments
const RPC = `http://127.0.0.1:${PORT}`
const forkUrl = process.env.SEPOLIA_RPC_URL ?? 'https://ethereum-sepolia-rpc.publicnode.com'
const root = new URL('..', import.meta.url).pathname
const PATH = `${process.env.PATH}:${homedir()}/.foundry/bin`
const test = createTestClient({ mode: 'anvil', chain: sepolia, transport: http(RPC) }).extend(publicActions)

let anvil: ChildProcess | undefined
if ((await test.getChainId().catch(() => 0)) !== sepolia.id) {
  anvil = spawn('anvil', ['--fork-url', forkUrl, '--port', String(PORT), '--silent'], {
    env: { ...process.env, PATH },
    stdio: 'inherit',
  })
  for (let i = 0; (await test.getChainId().catch(() => 0)) !== sepolia.id; i++) {
    if (i > 60) throw new Error(`anvil fork did not start on ${RPC}`)
    await sleep(500)
  }
}

// Runs a repo script with the fork as its only RPC; resolves on exit code 0.
const run = (file: string, extra: Record<string, string>) =>
  new Promise<void>((ok, fail) =>
    spawn(process.execPath, ['--import', 'tsx', file], {
      cwd: root,
      env: { ...process.env, ...extra, SEPOLIA_RPC_URL: RPC },
      stdio: 'inherit',
    }).on('exit', (code) => (code === 0 ? ok() : fail(new Error(`${file} exited with ${code}`)))),
  )

// Stand-in for Sepolia's 12 s blocks, sped up: commit-reveal waits on chain time.
const ticker = setInterval(() => {
  test
    .increaseTime({ seconds: 15 })
    .then(() => test.mine({ blocks: 1 }))
    .catch(() => {})
}, 1000)

try {
  const ownerKey = generatePrivateKey()
  const owner = privateKeyToAccount(ownerKey).address
  await test.setBalance({ address: owner, value: parseEther('1') })
  assert.equal(await test.getBalance({ address: owner }), parseEther('1'))

  const name = normalize(`knock-e2e-${randomBytes(4).toString('hex')}.eth`)
  const usdc = '0x036CbD53842c5426634e7929541eC2318f3dCF7e' // Circle USDC on Base Sepolia
  const vault = privateKeyToAccount(generatePrivateKey()).address
  const records = {
    ENS_NAME: name,
    ENS_OWNER_KEY: ownerKey,
    PUBLIC_DOORMAN_URL: 'https://doorman.example/',
    KNOCK_PRICE: '100000',
    USDC_BASE_SEPOLIA: usdc,
    VAULT_ADDRESS: vault,
  }

  console.log('\n== set records before registering (must fail, not write to 0x0)')
  await assert.rejects(run('scripts/set-records.ts', records))
  console.log(`\n== register ${name} for ${owner}`)
  await run('scripts/register-ens.ts', records)
  const resolver = await test.getEnsResolver({ name })
  console.log('\n== register again (must skip)')
  await run('scripts/register-ens.ts', records)
  console.log('\n== owner unsets the resolver; register again (must skip and repair)')
  const ownerWallet = createWalletClient({
    account: privateKeyToAccount(ownerKey),
    chain: sepolia,
    transport: http(RPC),
  })
  const unset = await ownerWallet.writeContract({
    address: ETH_REGISTRY,
    abi: parseAbi(['function setResolver(uint256 anyId, address resolver)']),
    functionName: 'setResolver',
    args: [BigInt(labelhash(name.split('.')[0])), zeroAddress],
  })
  assert.equal((await test.waitForTransactionReceipt({ hash: unset })).status, 'success')
  assert.equal(await test.getEnsResolver({ name }), zeroAddress)
  await run('scripts/register-ens.ts', records)
  assert.equal(await test.getEnsResolver({ name }), resolver)
  console.log('\n== set records')
  await run('scripts/set-records.ts', records)

  const config = await resolveKnock(name, RPC)
  console.log('\nresolveKnock:', config)
  assert.deepEqual(config, {
    endpoint: 'https://doorman.example/knock',
    price: 100000n,
    chainId: 84532,
    token: usdc,
    vault,
  })
  // ENSIP-24 data record comes back byte-for-byte.
  assert.equal(await getEnsData(ensClient(RPC), name, KEYS.payment), encodeEvmAsset(84532, usdc))
  console.log('\nPASS: ENS register + set-records + resolveKnock on the Sepolia fork')
} finally {
  clearInterval(ticker)
  anvil?.kill()
}
