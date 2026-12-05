// One command that says where you are: checks every requirement in order and prints the next thing to do.
// Read-only. Run: pnpm status
import { KEYS, resolveKnock } from '@knock/sdk'
import '@knock/sdk/env'
import { openVault } from '@knock/sdk/vault'
import {
  createPublicClient,
  erc20Abi,
  formatEther,
  formatUnits,
  getAddress,
  http,
  isAddress,
  isAddressEqual,
  parseEther,
  type Address,
  type Hex,
} from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { baseSepolia, sepolia } from 'viem/chains'
import { normalize } from 'viem/ens'

type Check = { name: string; ok: boolean; detail: string; next?: string }
const checks: Check[] = []
const add = (c: Check) => (checks.push(c), c.ok)
const e = (k: string) => process.env[k]?.trim() ?? ''

const sep = createPublicClient({ chain: sepolia, transport: http(e('SEPOLIA_RPC_URL') || undefined) })
const base = createPublicClient({ chain: baseSepolia, transport: http(e('BASE_SEPOLIA_RPC_URL') || undefined) })
const addr = (k: string) => (e(k) ? privateKeyToAccount(e(k) as Hex).address : undefined)
const ensOwner = addr('ENS_OWNER_KEY')
const doorman = addr('DOORMAN_KEY')
const sender = addr('SENDER_KEY')
const usdc = isAddress(e('USDC_BASE_SEPOLIA')) ? getAddress(e('USDC_BASE_SEPOLIA')) : undefined
const price = BigInt(e('KNOCK_PRICE') || '0')

async function run() {
  if (
    !add({
      name: 'wallets',
      ok: !!(ensOwner && doorman && sender),
      detail: 'ENS owner, doorman, sender keys in .env',
      next: 'pnpm keys',
    })
  )
    return
  const [ensEth, doormanEth, senderUsdc, ownerEth] = await Promise.all([
    sep.getBalance({ address: ensOwner! }),
    base.getBalance({ address: doorman! }),
    usdc ? base.readContract({ address: usdc, abi: erc20Abi, functionName: 'balanceOf', args: [sender!] }) : 0n,
    isAddress(e('OWNER_ADDRESS')) ? base.getBalance({ address: getAddress(e('OWNER_ADDRESS')) }) : undefined,
  ])
  add({
    name: 'funds: ENS owner',
    ok: ensEth >= parseEther('0.005'),
    detail: `${formatEther(ensEth)} Sepolia ETH at ${ensOwner}`,
    next: `send ~0.05 Sepolia ETH to ${ensOwner}`,
  })
  add({
    name: 'funds: doorman',
    ok: doormanEth >= parseEther('0.0001'), // ~0.00002 ETH for the vault setup at 0.006 gwei; refunds ~0.000002 each
    detail: `${formatEther(doormanEth)} Base Sepolia ETH at ${doorman}`,
    next: `send ~0.01 Base Sepolia ETH to ${doorman}`,
  })
  add({
    name: 'funds: sender',
    ok: senderUsdc >= price && price > 0n,
    detail: `${formatUnits(senderUsdc, 6)} USDC at ${sender}`,
    next: `get Base Sepolia USDC for ${sender} at https://faucet.circle.com`,
  })
  if (
    !add({
      name: 'phone wallet',
      ok: isAddress(e('OWNER_ADDRESS')),
      detail: e('OWNER_ADDRESS') || 'OWNER_ADDRESS not set',
      next: 'put your phone wallet address in .env as OWNER_ADDRESS',
    })
  )
    return
  const recovery = e('RECOVERY_ADDRESS')
  if (
    !add({
      name: 'recovery wallet',
      ok:
        isAddress(recovery) &&
        ![e('OWNER_ADDRESS'), ensOwner, doorman, sender].some(
          (x) => x && isAddressEqual(x as Address, recovery as Address),
        ),
      detail: recovery || 'RECOVERY_ADDRESS not set',
      next: 'put a SEPARATE wallet address you keep offline (e.g. a 2nd account in your phone wallet) in .env as RECOVERY_ADDRESS',
    })
  )
    return
  add({
    name: 'funds: phone wallet',
    ok: !!e('VAULT_ADDRESS') || (ownerEth ?? 0n) >= parseEther('0.0005'),
    detail: `${formatEther(ownerEth ?? 0n)} Base Sepolia ETH (pays the vault deploy)`,
    next: `send ~0.005 Base Sepolia ETH to your phone wallet ${e('OWNER_ADDRESS')}`,
  })
  if (
    !add({
      name: 'ENS name chosen',
      ok: !!e('ENS_NAME'),
      detail: e('ENS_NAME') || 'ENS_NAME not set',
      next: 'put the name you want in .env as ENS_NAME',
    })
  )
    return
  const name = normalize(e('ENS_NAME'))
  const resolver = await sep.getEnsResolver({ name }).catch(() => undefined)
  if (
    !add({
      name: 'ENS name registered',
      ok: !!resolver,
      detail: resolver ? `resolver ${resolver}` : 'no resolver yet',
      next: 'pnpm register-ens',
    })
  )
    return
  const vault = isAddress(e('VAULT_ADDRESS')) ? getAddress(e('VAULT_ADDRESS')) : undefined
  const hasCode = vault ? ((await base.getCode({ address: vault })) ?? '0x').length > 2 : false
  if (
    !add({
      name: 'vault deployed',
      ok: hasCode,
      detail: vault ?? 'VAULT_ADDRESS not set',
      next: 'pnpm setup-vault (opens a page for your phone wallet)',
    })
  )
    return
  const problems = await openVault({
    address: vault!,
    chain: baseSepolia,
    account: privateKeyToAccount(e('DOORMAN_KEY') as Hex),
    rpcUrl: e('BASE_SEPOLIA_RPC_URL'),
  })
    .check({ owner: getAddress(e('OWNER_ADDRESS')), doorman: doorman!, token: usdc!, timeLockSec: 86_400n })
    .catch((x: Error) => [x.message])
  if (
    !add({
      name: 'vault configured',
      ok: !problems.length,
      detail: problems.join('; ') || 'roles, grants, USDC allowlist OK',
      next: 'pnpm setup-vault (finish the 2 signatures)',
    })
  )
    return
  const config = await resolveKnock(name, e('SEPOLIA_RPC_URL') || undefined).catch(() => undefined)
  const endpointOk = !!config && config.endpoint === `${e('PUBLIC_DOORMAN_URL').replace(/\/$/, '')}/knock`
  if (
    !add({
      name: 'ENS records',
      ok: !!config && isAddressEqual(config.vault, vault!) && endpointOk,
      detail: config ? `${KEYS.endpoint}=${config.endpoint}, vault ${config.vault}` : 'records missing',
      next: 'set PUBLIC_DOORMAN_URL in .env, then pnpm set-records',
    })
  )
    return
  add({
    name: 'Telegram',
    ok: !!(e('TELEGRAM_BOT_TOKEN') && e('TELEGRAM_CHAT_ID')),
    detail: e('TELEGRAM_CHAT_ID') ? `chat ${e('TELEGRAM_CHAT_ID')}` : 'not set (knocks are only logged)',
    next: 'create a bot with @BotFather, put TELEGRAM_BOT_TOKEN in .env, then pnpm telegram:setup',
  })
  const health = await fetch(`${e('PUBLIC_DOORMAN_URL').replace(/\/$/, '')}/health`, {
    signal: AbortSignal.timeout(8000),
  })
    .then((r) => r.ok)
    .catch(() => false)
  add({
    name: 'doorman online',
    ok: health,
    detail: e('PUBLIC_DOORMAN_URL'),
    next: 'start the doorman (pnpm doorman, or the Railway deploy)',
  })
  const web = e('PUBLIC_BASE_URL')
    ? await fetch(e('PUBLIC_BASE_URL'), { signal: AbortSignal.timeout(8000) }).then(
        (r) => r.ok,
        () => false,
      )
    : false
  add({
    name: 'web online',
    ok: web,
    detail: e('PUBLIC_BASE_URL') || 'PUBLIC_BASE_URL not set',
    next: 'deploy apps/web (Vercel) and set PUBLIC_BASE_URL',
  })
}

await run()
for (const c of checks) console.log(`${c.ok ? '✓' : '✗'} ${c.name.padEnd(22)} ${c.detail}`)
const todo = checks.find((c) => !c.ok)
console.log(todo ? `\nNEXT: ${todo.next}` : '\nAll set: run pnpm cli send <name> "hello" and watch your phone.')
