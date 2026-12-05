// Fork test of the Bloxchain vault flows on Base Sepolia (anvil on :8702, started and stopped here; never a real network).
// Owner mints a BasicAccount from the official factory, configures it with vault.configureVault (the owner signs the
// EIP-712 typed data in-process, as the phone wallet would), then the doorman flows run on the real code paths:
// refund request -> Ignore / Reply through apps/doorman (HTTP, JSON like the approve page), the doorman's self-pay
// (scripts/negative-test.ts), an expired signature, and a delayed approve by the doorman.
// Keys are generated per run. Run: pnpm tsx scripts/e2e-vault-fork.ts
import {
  BasicFactory,
  EngineBlox,
  GUARD_CONTROLLER_FUNCTION_SELECTORS as SEL,
  GuardController,
  RUNTIME_RBAC_FUNCTION_SELECTORS as RBAC_SEL,
  RUNTIME_RBAC_OPERATION_TYPES,
  RoleConfigActionType,
  TxAction,
  TxStatus,
  createBitmapFromActions,
  decodeRevert,
  encodeAddFunctionToRole,
  encodeRemoveFunctionFromRole,
  extractRevertData,
  roleConfigBatchExecutionParams,
} from '@bloxchain/sdk'
import { fromJson, toJson } from '@knock/sdk'
import { TIME_LOCK_SEC, mintVaultTx, openVault } from '@knock/sdk/vault'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { homedir } from 'node:os'
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  erc20Abi,
  hashTypedData,
  http,
  isAddressEqual,
  parseEther,
  recoverTypedDataAddress,
  type Address,
  type Chain,
  type Hex,
  zeroAddress,
} from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { baseSepolia } from 'viem/chains'
import { createApp } from '../apps/doorman/app'
import { openDb } from '../apps/doorman/db'
import { selfPay } from './negative-test'

const PORT = 8702
const RPC = `http://127.0.0.1:${PORT}`
const USDC: Address = '0x036CbD53842c5426634e7929541eC2318f3dCF7e' // Base Sepolia USDC (Circle)
const PRICE = 100_000n // 0.10 USDC, the KNOCK_PRICE default
const chain: Chain = baseSepolia // plain Chain: the SDK classes take generic clients

const foundry = `${homedir()}/.foundry/bin/anvil`
// --mnemonic-random: anvil's own dev accounts (used only as a JSON-RPC "browser wallet") get fresh keys each run.
const anvil = spawn(
  existsSync(foundry) ? foundry : 'anvil',
  ['--fork-url', 'https://sepolia.base.org', '--port', String(PORT), '--silent', '--mnemonic-random'],
  { stdio: 'ignore' },
)
process.on('exit', () => anvil.kill())

const ok = (cond: unknown, what: string) => {
  if (!cond) throw new Error(`FAIL: ${what}`)
  console.log(`ok - ${what}`)
}
// Resolves to the error name if `p` was refused, undefined if it went through.
const refused = (p: Promise<unknown>) =>
  p.then(
    () => undefined,
    (e) => {
      const data = extractRevertData(e)
      return (data && decodeRevert(data)?.errorName) || (e as Error).message
    },
  )

const transport = http(RPC)
const pc = createPublicClient({ chain, transport })
const test = createTestClient({ chain, mode: 'anvil', transport })
let server: ReturnType<ReturnType<typeof createApp>['listen']> | undefined

try {
  for (let i = 0; ; i++) {
    if (
      await pc.getChainId().then(
        () => true,
        () => false,
      )
    )
      break
    if (i > 60) throw new Error(`anvil did not start on ${RPC}`)
    await new Promise((r) => setTimeout(r, 500))
  }
  const [owner, doorman, recovery, payer] = [0, 0, 0, 0].map(() => privateKeyToAccount(generatePrivateKey()))
  for (const a of [owner, doorman]) await test.setBalance({ address: a.address, value: parseEther('10') })
  const ownerWallet = createWalletClient({ account: owner, chain, transport })
  const usdc = (a: Address) => pc.readContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [a] })
  // What the phone does: typed data arrives as JSON (packages/sdk/json.ts), then walletClient.signTypedData.
  type TypedData = Parameters<typeof ownerWallet.signTypedData>[0]
  const sign = (td: unknown) =>
    ownerWallet.signTypedData({ ...fromJson<TypedData>(toJson(td)), account: owner } as TypedData)

  // 1. Mint: the owner sends the official factory call itself.
  const mint = mintVaultTx(chain.id, { owner: owner.address, doorman: doorman.address, recovery: recovery.address })
  const mintReceipt = await pc.waitForTransactionReceipt({ hash: await ownerWallet.sendTransaction(mint) })
  ok(mintReceipt.status === 'success', `mint mined (${mintReceipt.gasUsed} gas, limit ${mint.gas})`)
  const address = new BasicFactory(pc, undefined, mint.to, chain).cloneAddressFromReceipt(mintReceipt)!
  ok(address, `vault ${address}`)
  const vault = openVault({ address, chain, account: doorman, rpcUrl: RPC })
  const expectPolicy = { owner: owner.address, doorman: doorman.address, token: USDC, timeLockSec: TIME_LOCK_SEC }
  ok((await vault.check(expectPolicy)).length > 0, 'fresh vault is not ready (check reports gaps)')

  // 2. Configure: owner signs the guard + role batches, doorman broadcasts them in order.
  const setup = await vault.configureVault(owner.address, USDC)
  ok(setup.length === 2, 'configureVault prepares a guard batch and a role batch')
  // Browser-wallet path (eth_signTypedData_v4 over JSON-RPC) signs the same digest the contract built.
  const td = fromJson<TypedData>(toJson(setup[0].typedData)) // [0]: digest built by the contract itself
  ok(
    hashTypedData(td) === setup[0].unsigned.message,
    'typed data after the JSON round trip hashes to the contract digest',
  )
  const [dev] = await createWalletClient({ chain, transport }).getAddresses() // anvil's random dev account
  const devSig = await createWalletClient({ account: dev, chain, transport }).signTypedData({ ...td, account: dev })
  ok(
    isAddressEqual(await recoverTypedDataAddress({ ...td, signature: devSig }), dev),
    'JSON-RPC wallet signature verifies',
  )
  const setupSigs = await Promise.all(setup.map((p) => sign(p.typedData)))
  for (const [i, p] of setup.entries()) {
    const { hash } = await vault.submit(p.unsigned, setupSigs[i])
    console.log(`  config tx ${hash}: ${(await pc.getTransactionReceipt({ hash })).gasUsed} gas`)
  }
  const problems = await vault.check(expectPolicy)
  ok(problems.length === 0, `vault.check() has no problems${problems.length ? `:\n${problems.join('\n')}` : ''}`)
  ok((await vault.configureVault(owner.address, USDC)).length === 0, 'configureVault is idempotent (nothing to send)')

  // 3. Fees arrive in the vault (as if x402 settled into it).
  await test.request({ method: 'anvil_dealERC20' as never, params: [address, USDC, '0xf4240'] as never }) // 1 USDC
  ok((await usdc(address)) === 1_000_000n, 'vault holds 1 USDC')

  // The doorman app, as deployed: approve endpoints on the real vault.
  const db = openDb(':memory:')
  const config = { endpoint: '', price: PRICE, chainId: chain.id, token: USDC, vault: address }
  const app = createApp({
    config,
    payTo: address,
    tokenDomain: { name: 'USDC', version: '2' },
    facilitatorUrl: RPC,
    db,
    vault,
  })
  server = app.listen(0)
  await new Promise((r) => server!.once('listening', r))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const api = async <T>(path: string, body?: unknown): Promise<T> => {
    // same as apps/web/app/approve/[id]/page.tsx
    const res = await fetch(base + path, body === undefined ? {} : { method: 'POST', body: toJson(body) })
    const data = fromJson<T & { error?: string }>(await res.text())
    if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
    return data
  }
  const insert = db.prepare(`INSERT INTO knocks (id, sender, claimedFrom, message, amount, paymentNonce, status,
    refundTxId, refundRequestTx, releaseTime, createdAt) VALUES (?, ?, 'e2e', 'hello', ?, ?, 'DELIVERED', ?, ?, ?, 0)`)
  // The doorman's deliver(): queue the refund vault -> payer behind the time lock.
  const knock = async (id: string) => {
    const r = await vault.requestTransfer(USDC, payer.address, PRICE)
    const rec = await vault.guard.getTransaction(r.txId)
    const { timestamp } = await pc.getBlock({ blockHash: (await pc.getTransactionReceipt({ hash: r.hash })).blockHash })
    ok(
      rec.status === TxStatus.PENDING && r.releaseTime === timestamp + TIME_LOCK_SEC,
      `${id}: refund txId ${r.txId} PENDING, releaseTime = block time + 1 day`,
    )
    insert.run(id, payer.address, PRICE.toString(), id, r.txId.toString(), r.hash, Number(r.releaseTime))
    return r.txId
  }
  const prepare = (id: string, action: string, who: Address = owner.address) =>
    api<{ token: string; typedData: unknown[] }>(`/knocks/${id}/prepare`, { action, owner: who })
  const decide = async (id: string, action: 'ignore' | 'reply', reply?: string) => {
    const { token, typedData } = await prepare(id, action)
    const signatures = []
    for (const t of typedData) signatures.push(await sign(t))
    return api<{ status: string; txs: Hex[] }>(`/knocks/${id}/submit`, { token, signatures, reply })
  }
  const status = (id: string) =>
    (db.prepare('SELECT status FROM knocks WHERE id = ?').get(id) as { status: string }).status

  // 4. Ignore: owner signs the approval of the queued refund; payer gets the fee back now.
  const ignoreTx = await knock('ignore')
  ok(
    (await refused(prepare('ignore', 'ignore', payer.address))) === 'connect the vault owner wallet',
    'prepare refuses a non-owner',
  )
  const payerBefore = await usdc(payer.address)
  const ignored = await decide('ignore', 'ignore')
  ok(ignored.status === 'REFUNDED' && status('ignore') === 'REFUNDED', `Ignore -> REFUNDED (${ignored.txs[0]})`)
  ok((await usdc(payer.address)) === payerBefore + PRICE, 'payer balance +0.10 USDC')
  ok((await vault.guard.getTransaction(ignoreTx)).status === TxStatus.COMPLETED, 'refund record COMPLETED')

  // 5. Reply: cancel the refund + one-signature release to the owner (two payloads, consecutive nonces).
  const replyTx = await knock('reply')
  const ownerBefore = await usdc(owner.address)
  const replied = await decide('reply', 'reply', 'thanks!')
  ok(
    replied.status === 'REPLIED' && replied.txs.length === 2 && status('reply') === 'REPLIED',
    'Reply -> REPLIED (2 txs)',
  )
  ok((await vault.guard.getTransaction(replyTx)).status === TxStatus.CANCELLED, 'refund record CANCELLED')
  ok((await usdc(owner.address)) === ownerBefore + PRICE, 'owner balance +0.10 USDC')

  // 5b. Recovery: the chain moved but the DB did not (receipt wait failed / crash). Next steps come from chain state.
  // Ignore landed, DB still DELIVERED -> prepare marks it REFUNDED and offers nothing (no second payout).
  const lostIgnoreTx = await knock('lost-ignore')
  const [lostApprove] = await vault.prepare(owner.address, [{ kind: 'approve', txId: lostIgnoreTx }])
  await vault.submit(lostApprove.unsigned, await sign(lostApprove.typedData))
  const lostIgnoreErr = await refused(prepare('lost-ignore', 'ignore'))
  ok(
    lostIgnoreErr?.includes('already refunded') && status('lost-ignore') === 'REFUNDED',
    `landed Ignore recovered (${lostIgnoreErr})`,
  )
  // Cancel landed, release never sent -> Reply offers only the release; Ignore is refused.
  const lostCancelTx = await knock('lost-cancel')
  const [lostCancel] = await vault.prepare(owner.address, [{ kind: 'cancel', txId: lostCancelTx }])
  await vault.submit(lostCancel.unsigned, await sign(lostCancel.typedData))
  ok(
    (await refused(prepare('lost-cancel', 'ignore')))?.includes('cancelled'),
    'Ignore refused once the refund is cancelled',
  )
  const releaseOnly = await prepare('lost-cancel', 'reply')
  ok(releaseOnly.typedData.length === 1, 'Reply after a lost cancel prepares the release only')
  const ownerBeforeFinish = await usdc(owner.address)
  const finished = await decide('lost-cancel', 'reply', 'finishing the reply')
  ok(
    finished.status === 'REPLIED' && (await usdc(owner.address)) === ownerBeforeFinish + PRICE,
    'release-only Reply -> REPLIED, owner +fee',
  )
  ok(
    (await refused(prepare('lost-cancel', 'reply')))?.includes('already replied'),
    'a landed release is never offered twice',
  )

  // 6. Negative test (scripts/negative-test.ts): the doorman signs and broadcasts a transfer to itself.
  const vaultBefore = await usdc(address)
  const neg = await selfPay(vault, doorman, USDC, vaultBefore)
  ok(neg.status === 'reverted', `doorman self-pay mined and reverted (${neg.reason})`)
  ok((await usdc(address)) === vaultBefore && (await usdc(doorman.address)) === 0n, 'vault balance unchanged')

  // 7. Expired signature: signed in time, broadcast after the 5-minute deadline.
  const lateTx = await knock('late')
  const late = await prepare('late', 'ignore')
  const lateSig = await sign(late.typedData[0])
  await test.increaseTime({ seconds: 360 })
  await test.mine({ blocks: 1 })
  const lateErr = await refused(api(`/knocks/late/submit`, { token: late.token, signatures: [lateSig] }))
  ok(lateErr && status('late') === 'DELIVERED', `expired signature refused (${lateErr}), knock still DELIVERED`)

  // 8. After the time lock the doorman still cannot approve the refund itself; the owner can (delayed release).
  await test.increaseTime({ seconds: Number(TIME_LOCK_SEC) })
  await test.mine({ blocks: 1 })
  const sneak = await vault.guard.approveTimeLockExecution(lateTx, {
    from: doorman.address,
    gas: 500_000n, // unsimulated, so the refusal is a mined revert
    simulationMode: 'skip',
  })
  ok(
    (await pc.waitForTransactionReceipt({ hash: sneak.hash })).status === 'reverted',
    'doorman delayed approve reverted',
  )
  ok((await vault.guard.getTransaction(lateTx)).status === TxStatus.PENDING, 'refund still PENDING after it')
  const ownerGuard = new GuardController(pc, ownerWallet, address, chain)
  await ownerGuard.waitForTransactionAndAssertInner(
    await ownerGuard.approveTimeLockExecution(lateTx, { from: owner.address }),
  )
  ok((await vault.guard.getTransaction(lateTx)).status === TxStatus.COMPLETED, 'owner delayed approve -> COMPLETED')

  // 9. A wallet acts with the union of its roles: if the owner ever grants BROADCASTER_ROLE (also held by the doorman)
  // an approve step on transfer, check() must flag it and configureVault must strip it again.
  const roleBatch = async (actions: { actionType: RoleConfigActionType; data: Hex }[]) => {
    const mp = await vault.guard.createMetaTxParams(
      address,
      RBAC_SEL.ROLE_CONFIG_BATCH_META_SELECTOR,
      TxAction.SIGN_META_REQUEST_AND_APPROVE,
      300n,
      0n,
      owner.address,
    )
    const u = await vault.guard.generateUnsignedMetaTransactionForNew(
      owner.address,
      address,
      0n,
      5_000_000n,
      RUNTIME_RBAC_OPERATION_TYPES.ROLE_CONFIG_BATCH,
      RBAC_SEL.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR,
      roleConfigBatchExecutionParams(pc, zeroAddress, actions),
      mp,
    )
    return vault.submit(u, await owner.sign({ hash: u.message }))
  }
  const BR = EngineBlox.BROADCASTER_ROLE as Hex
  const T = EngineBlox.ERC20_TRANSFER_SELECTOR as Hex
  await roleBatch([
    {
      actionType: RoleConfigActionType.REMOVE_FUNCTION_FROM_ROLE,
      data: encodeRemoveFunctionFromRole(pc, zeroAddress, BR, T),
    },
    {
      actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
      data: encodeAddFunctionToRole(pc, zeroAddress, BR, {
        functionSelector: T,
        grantedActionsBitmap: createBitmapFromActions([
          TxAction.EXECUTE_META_APPROVE,
          TxAction.EXECUTE_META_CANCEL,
          TxAction.EXECUTE_META_REQUEST_AND_APPROVE,
          TxAction.EXECUTE_TIME_DELAY_APPROVE,
        ]),
        handlerForSelectors: [
          SEL.APPROVE_TIMELOCK_EXECUTION_META_SELECTOR,
          SEL.CANCEL_TIMELOCK_EXECUTION_META_SELECTOR,
          SEL.REQUEST_AND_APPROVE_EXECUTION_SELECTOR,
          SEL.APPROVE_TIMELOCK_EXECUTION_SELECTOR,
        ],
      }),
    },
  ])
  const flagged = await vault.check(expectPolicy)
  ok(
    flagged.some((p) => p.includes('BROADCASTER (held by the doorman)')),
    `check() flags it: ${flagged.join('; ')}`,
  )
  const strip = await vault.configureVault(owner.address, USDC)
  ok(strip.length === 1, 'configureVault prepares one payload to strip it')
  await vault.submit(strip[0].unsigned, await sign(strip[0].typedData))
  ok((await vault.check(expectPolicy)).length === 0, 'after the strip check() is clean again')

  console.log('\nPASS: mint, configure, Ignore, Reply, self-pay revert, expired signature, delayed approve')
} catch (e) {
  console.error(process.env.DEBUG ? e : `\n${(e as Error).message}`)
  process.exitCode = 1
} finally {
  server?.close()
  anvil.kill()
}
