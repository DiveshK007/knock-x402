// Bloxchain vault helpers (Node: doorman and scripts). Sources, checked 2026-12-05 against @bloxchain/sdk 2.0.2:
// - https://docs.bloxchain.app/get-started/sdk-first-governed-action.md (mint, ERC-20 transfer shape, config batches, gas)
// - https://docs.bloxchain.app/developers/sdk-setup/configure-programmatically.md (gates, read before write)
// - https://docs.bloxchain.app/developers/sdk-setup/sdk-core-patterns.md (delayed release, signed approval, statuses)
// - https://docs.bloxchain.app/protocol-reference/api-reference/meta-transactions.md (per-signer nonces, txCounter, deadlines)
// - Bloxchain-Protocol scripts/sanity-sdk/provision-account.ts (idempotent provisioner: REMOVE + ADD to change a grant)
import official from '@bloxchain/contracts/official-deployed-addresses.json' with { type: 'json' }
import {
  EngineBlox,
  GAS_ENVELOPE,
  GUARD_CONTROLLER_FUNCTION_SELECTORS as SEL,
  GUARD_CONTROLLER_OPERATION_TYPES,
  GuardConfigActionType,
  GuardController,
  MetaTransactionSigner,
  RUNTIME_RBAC_FUNCTION_SELECTORS as RBAC_SEL,
  RUNTIME_RBAC_OPERATION_TYPES,
  RoleConfigActionType,
  RuntimeRBAC,
  TxAction,
  basicFactorySendGasLimit,
  createBitmapFromActions,
  encodeAddFunctionToRole,
  encodeAddTargetToWhitelist,
  encodeAddWallet,
  encodeCreateRole,
  encodeRemoveFunctionFromRole,
  encodeRevokeWallet,
  flowReadiness,
  formatFlowReadiness,
  getOfficialAddress,
  getOfficialBasicMint,
  guardConfigBatchExecutionParams,
  resolveOfficialNetwork,
  roleConfigBatchExecutionParams,
  txActionName,
  txIdFromReceipt,
  txStatusName,
  type GuardConfigAction,
  type MetaTransaction,
  type RoleConfigAction,
} from '@bloxchain/sdk'
import { basicFactoryAbi } from '@bloxchain/sdk/abi/BasicFactory'
import {
  TransactionNotFoundError,
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  encodeFunctionData,
  hashTypedData,
  http,
  isAddressEqual,
  keccak256,
  toBytes,
  type Address,
  type Chain,
  type Hex,
  type LocalAccount,
  type TransactionReceipt,
  type TypedDataDefinition,
} from 'viem'

export { TxAction, type MetaTransaction }

// Custom role for the doorman's request step. Role hashes are keccak256 of the name (SDK readiness docs).
export const DOORMAN_ROLE_NAME = 'DOORMAN'
export const DOORMAN_ROLE = keccak256(toBytes(DOORMAN_ROLE_NAME))
// Operation type used for governed ERC-20 transfers in the Bloxchain quickstart.
export const ERC20_TRANSFER_OPERATION = keccak256(toBytes('ERC20_TRANSFER'))
export const TRANSFER_SELECTOR = EngineBlox.ERC20_TRANSFER_SELECTOR as Hex
export const TRANSFER_GAS = 300_000n // gas limit for the guarded token call, as in the quickstart
export const META_DEADLINE_SEC = 300n // spec: owner signatures expire after 5 minutes
export const TIME_LOCK_SEC = 86_400n // spec: 1 day, the BasicAccount minimum
// Role batch gas, signed as the inner limit and sent as the outer limit. The SDK envelope (GAS_ENVELOPE.roleConfigBatch,
// 2M) fits the docs' two-grant example; our first-run batch (6 actions) ran out at 1.94M and measured 2.72M on a
// Base Sepolia fork (scripts/e2e-vault-fork.ts). The guard batch (one allowlist entry) measured 0.66M of its 1M envelope.
const ROLE_BATCH_GAS = 5_000_000n

// Spec Issue 3: who may do which step on transfer(address,uint256).
export const REQUIRED_GRANTS = [
  { role: DOORMAN_ROLE, actions: [TxAction.EXECUTE_TIME_DELAY_REQUEST] },
  {
    role: EngineBlox.OWNER_ROLE as Hex,
    actions: [
      TxAction.EXECUTE_TIME_DELAY_APPROVE,
      TxAction.EXECUTE_TIME_DELAY_CANCEL,
      TxAction.SIGN_META_APPROVE,
      TxAction.SIGN_META_CANCEL,
      TxAction.SIGN_META_REQUEST_AND_APPROVE,
    ],
  },
  {
    role: EngineBlox.BROADCASTER_ROLE as Hex,
    actions: [TxAction.EXECUTE_META_APPROVE, TxAction.EXECUTE_META_CANCEL, TxAction.EXECUTE_META_REQUEST_AND_APPROVE],
  },
]
// The doorman must never hold these on transfer: that is what makes "the doorman can't pay itself" true.
export const DOORMAN_FORBIDDEN = [
  TxAction.EXECUTE_TIME_DELAY_APPROVE,
  TxAction.EXECUTE_TIME_DELAY_CANCEL,
  TxAction.SIGN_META_APPROVE,
  TxAction.SIGN_META_CANCEL,
  TxAction.SIGN_META_REQUEST_AND_APPROVE,
]

// The handler (entry point) that carries each step. A step needs the action on transfer AND on its handler, the "gate"
// (EngineBlox._validateExecutionAndHandlerPermissions; configure-programmatically.md "Gates are a second grant").
// Owner and broadcaster get their gates at initialize (GuardControllerDefinitions.getRolePermissions); DOORMAN does not.
const HANDLER: Record<TxAction, Hex> = {
  [TxAction.EXECUTE_TIME_DELAY_REQUEST]: SEL.EXECUTE_WITH_TIMELOCK_SELECTOR,
  [TxAction.EXECUTE_TIME_DELAY_APPROVE]: SEL.APPROVE_TIMELOCK_EXECUTION_SELECTOR,
  [TxAction.EXECUTE_TIME_DELAY_CANCEL]: SEL.CANCEL_TIMELOCK_EXECUTION_SELECTOR,
  [TxAction.SIGN_META_APPROVE]: SEL.APPROVE_TIMELOCK_EXECUTION_META_SELECTOR,
  [TxAction.EXECUTE_META_APPROVE]: SEL.APPROVE_TIMELOCK_EXECUTION_META_SELECTOR,
  [TxAction.SIGN_META_CANCEL]: SEL.CANCEL_TIMELOCK_EXECUTION_META_SELECTOR,
  [TxAction.EXECUTE_META_CANCEL]: SEL.CANCEL_TIMELOCK_EXECUTION_META_SELECTOR,
  [TxAction.SIGN_META_REQUEST_AND_APPROVE]: SEL.REQUEST_AND_APPROVE_EXECUTION_SELECTOR,
  [TxAction.EXECUTE_META_REQUEST_AND_APPROVE]: SEL.REQUEST_AND_APPROVE_EXECUTION_SELECTOR,
}
// Every permission row the flows need: each role's steps on transfer, plus one gate row per handler it submits through.
const POLICY = REQUIRED_GRANTS.flatMap(({ role, actions }) => {
  const handlers = [...new Set(actions.map((a) => HANDLER[a]))]
  return [
    { role, selector: TRANSFER_SELECTOR, actions, handlers },
    ...handlers.map((h) => ({ role, selector: h, actions: actions.filter((a) => HANDLER[a] === h), handlers: [h] })),
  ]
})
const ROLE_NAMES: Record<Hex, string> = {
  [DOORMAN_ROLE]: DOORMAN_ROLE_NAME,
  [EngineBlox.OWNER_ROLE]: 'OWNER',
  [EngineBlox.BROADCASTER_ROLE]: 'BROADCASTER',
}

export const officialNetwork = (chainId: number) =>
  resolveOfficialNetwork(official as unknown as Parameters<typeof resolveOfficialNetwork>[0], chainId)
export const officialAddress = (chainId: number, name: string) => getOfficialAddress(officialNetwork(chainId), name)

/**
 * Vault mint: the official BasicFactory.cloneBlox call (owner, broadcaster = doorman, recovery, 1-day lock).
 * The OWNER wallet must send it itself, as a plain EOA (the factory reverts RestrictedOwner for any other sender), with
 * the catalog gas limit, not an estimate (~16.2M gas). Read the new address with BasicFactory.cloneAddressFromReceipt.
 */
export function mintVaultTx(chainId: number, p: { owner: Address; doorman: Address; recovery: Address }) {
  const network = officialNetwork(chainId)
  return {
    to: getOfficialBasicMint(network).factory,
    data: encodeFunctionData({
      abi: basicFactoryAbi,
      functionName: 'cloneBlox',
      args: [p.owner, p.doorman, p.recovery, TIME_LOCK_SEC],
    }),
    gas: basicFactorySendGasLimit(network),
  }
}

export type Vault = ReturnType<typeof openVault>
type Prepared = { unsigned: MetaTransaction; typedData: Awaited<ReturnType<MetaTransactionSigner['buildTypedData']>> }
type NewCall = { target: Address; gasLimit: bigint; operationType: Hex; selector: Hex; params: Hex }

// `account` (the doorman) signs nothing for the owner: it requests refunds and broadcasts owner-signed payloads.
export function openVault(o: { address: Address; chain: Chain; account: LocalAccount; rpcUrl?: string }) {
  const transport = http(o.rpcUrl || undefined)
  const publicClient = createPublicClient({ chain: o.chain, transport })
  const walletClient = createWalletClient({ account: o.account, chain: o.chain, transport })
  const guard = new GuardController(publicClient, walletClient, o.address, o.chain)
  const rbac = new RuntimeRBAC(publicClient, walletClient, o.address, o.chain)
  const signer = new MetaTransactionSigner(publicClient, undefined, o.address, o.chain)
  const from = { from: o.account.address }
  // One doorman key sends every write: queue them so concurrent knocks never race for the same account nonce.
  let queue: Promise<unknown> = Promise.resolve()
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn, fn)
    queue = run.catch(() => {})
    return run
  }
  const transferParams = (to: Address, amount: bigint) =>
    encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], [to, amount]) // arguments only, no selector
  const requestFromReceipt = async (hash: Hex, receipt: TransactionReceipt) => {
    const txId = txIdFromReceipt(receipt, { address: o.address })
    if (txId === undefined) throw new Error(`no Bloxchain TransactionEvent in ${hash}`)
    return { txId, hash, releaseTime: (await guard.getTransaction(txId)).releaseTime }
  }

  // One owner payload. `i` offsets the signer nonce so several payloads can be signed together and submitted in order.
  async function buildMeta(owner: Address, i: number, handler: Hex, action: TxAction, tx: { txId: bigint } | NewCall) {
    const params = await guard.createMetaTxParams(o.address, handler, action, META_DEADLINE_SEC, 0n, owner)
    const raw =
      'txId' in tx
        ? await guard.generateUnsignedMetaTransactionForExisting(tx.txId, params)
        : await guard.generateUnsignedMetaTransactionForNew(
            owner,
            tx.target,
            0n,
            tx.gasLimit,
            tx.operationType,
            tx.selector,
            tx.params,
            params,
          )
    if (!i) return { unsigned: raw, typedData: await signer.buildTypedData(raw) } satisfies Prepared
    // The contract always fills the signer's CURRENT nonce (EngineBlox.generateMetaTransaction), so a later payload
    // gets nonce + i here and its digest is recomputed from the same EIP-712 typed data the wallet signs.
    const unsigned = { ...raw, params: { ...raw.params, nonce: raw.params.nonce + BigInt(i) } }
    const typedData = await signer.buildTypedData(unsigned)
    return { unsigned: { ...unsigned, message: hashTypedData(typedData as TypedDataDefinition) }, typedData }
  }

  // Rows of POLICY the account does not hold yet, with the bitmap each row should end up with. DOORMAN rows must match
  // exactly (it holds nothing more); owner and broadcaster rows may hold more and keep it.
  async function policyGaps() {
    const roles = (await guard.getSupportedRoles()).map((r) => r.toLowerCase())
    const perms = new Map<Hex, { functionSelector: Hex; grantedActionsBitmap: number | bigint }[]>()
    for (const { role } of REQUIRED_GRANTS)
      perms.set(role, roles.includes(role.toLowerCase()) ? await guard.getActiveRolePermissions(role) : [])
    return POLICY.flatMap((p) => {
      const row = perms.get(p.role)!.find((r) => r.functionSelector.toLowerCase() === p.selector.toLowerCase())
      const want = BigInt(createBitmapFromActions(p.actions))
      const have = row ? BigInt(row.grantedActionsBitmap) : undefined
      const exact = p.role === DOORMAN_ROLE
      // The doorman wallet also holds BROADCASTER_ROLE and permissions are the union of a wallet's roles:
      // strip any approve/sign step from BROADCASTER's transfer row, or the doorman could pay itself.
      const strip =
        p.role === EngineBlox.BROADCASTER_ROLE && p.selector === TRANSFER_SELECTOR
          ? BigInt(createBitmapFromActions(DOORMAN_FORBIDDEN))
          : 0n
      const target = exact || have === undefined ? want : (have & ~strip) | want
      if (have !== undefined && have === target) return []
      return [{ ...p, have, bitmap: target }]
    })
  }

  return {
    address: o.address,
    publicClient,
    guard,

    /** Delayed release, step 1: queue vault -> `to` (time-locked). Returns the ledger txId and release time. */
    // `onSent` gets the hash as soon as it is broadcast, so a crash before the receipt can be recovered from it.
    requestTransfer: (token: Address, to: Address, amount: bigint, onSent?: (hash: Hex) => void) =>
      serial(async () => {
        const res = await guard.executeWithTimeLock(
          token,
          0n,
          TRANSFER_SELECTOR,
          transferParams(to, amount),
          TRANSFER_GAS,
          ERC20_TRANSFER_OPERATION,
          from,
        )
        onSent?.(res.hash)
        return requestFromReceipt(res.hash, await guard.waitForTransactionAndAssertInner(res))
      }),

    /** A refund request broadcast earlier: its txId if it landed, undefined if it reverted or never made it on chain. */
    async recoverRequest(hash: Hex) {
      // Only "not found" means dropped; any other RPC error throws so the caller retries instead of filing twice.
      const tx = await publicClient.getTransaction({ hash }).catch((e) => {
        if (e instanceof TransactionNotFoundError) return null
        throw e
      })
      if (!tx) return undefined
      const receipt = await publicClient.waitForTransactionReceipt({ hash, checkReplacement: false })
      // A different hash means another tx took this nonce: this request never landed.
      if (receipt.transactionHash.toLowerCase() !== hash.toLowerCase() || receipt.status !== 'success') return undefined
      return requestFromReceipt(hash, receipt)
    },

    /** On-chain status name of a ledger record: PENDING, COMPLETED, CANCELLED, FAILED, ... */
    recordStatus: async (txId: bigint) => txStatusName((await guard.getTransaction(txId)).status),

    /**
     * Unsigned owner meta-transactions plus the EIP-712 typed data the owner's wallet signs.
     * Several payloads from one signer must be signed with consecutive nonces and submitted in order.
     */
    async prepare(
      owner: Address,
      steps: (
        { kind: 'approve' | 'cancel'; txId: bigint } | { kind: 'release'; token: Address; to: Address; amount: bigint }
      )[],
    ) {
      const out: Prepared[] = []
      for (const [i, s] of steps.entries())
        out.push(
          s.kind === 'release'
            ? await buildMeta(
                owner,
                i,
                SEL.REQUEST_AND_APPROVE_EXECUTION_SELECTOR,
                TxAction.SIGN_META_REQUEST_AND_APPROVE,
                {
                  target: s.token,
                  gasLimit: TRANSFER_GAS,
                  operationType: ERC20_TRANSFER_OPERATION,
                  selector: TRANSFER_SELECTOR,
                  params: transferParams(s.to, s.amount),
                },
              )
            : s.kind === 'approve'
              ? await buildMeta(owner, i, SEL.APPROVE_TIMELOCK_EXECUTION_META_SELECTOR, TxAction.SIGN_META_APPROVE, s)
              : await buildMeta(owner, i, SEL.CANCEL_TIMELOCK_EXECUTION_META_SELECTOR, TxAction.SIGN_META_CANCEL, s),
        )
      return out
    },

    /**
     * Owner setup without the Platform (Issue 3): a guard batch (allowlist `token` for transfer) and a role batch
     * (DOORMAN role with this doorman as its only wallet, every grant and gate in POLICY), as unsigned owner
     * meta-transactions with their EIP-712 typed data, the same prepare/submit pattern as approvals. Reads first and
     * returns only what is missing: a configured vault returns []. Sign all, then `submit` each in order.
     */
    async configureVault(owner: Address, token: Address) {
      const network = officialNetwork(o.chain.id)
      const guardDefs = getOfficialAddress(network, 'GuardControllerDefinitions')
      const rbacDefs = getOfficialAddress(network, 'RuntimeRBACDefinitions')

      const guardActions: GuardConfigAction[] = []
      if (!(await guard.getFunctionWhitelistTargets(TRANSFER_SELECTOR)).some((t) => isAddressEqual(t, token)))
        guardActions.push({
          actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST,
          data: encodeAddTargetToWhitelist(publicClient, guardDefs, TRANSFER_SELECTOR, token),
        })

      const roleActions: RoleConfigAction[] = []
      const role = (actionType: RoleConfigActionType, data: Hex) => roleActions.push({ actionType, data })
      const hasRole = (await guard.getSupportedRoles()).some((r) => r.toLowerCase() === DOORMAN_ROLE)
      const wallets = hasRole ? await guard.getAuthorizedWallets(DOORMAN_ROLE) : []
      if (!hasRole)
        role(RoleConfigActionType.CREATE_ROLE, encodeCreateRole(publicClient, rbacDefs, DOORMAN_ROLE_NAME, 1n))
      for (const w of wallets)
        // max 1 wallet: a previous doorman key leaves first
        if (!isAddressEqual(w, o.account.address))
          role(RoleConfigActionType.REVOKE_WALLET, encodeRevokeWallet(publicClient, rbacDefs, DOORMAN_ROLE, w))
      if (!wallets.some((w) => isAddressEqual(w, o.account.address)))
        role(RoleConfigActionType.ADD_WALLET, encodeAddWallet(publicClient, rbacDefs, DOORMAN_ROLE, o.account.address))
      for (const g of await policyGaps()) {
        if (g.have !== undefined)
          // a second ADD on the same (role, selector) reverts ResourceAlreadyExists: a change is REMOVE + ADD
          role(
            RoleConfigActionType.REMOVE_FUNCTION_FROM_ROLE,
            encodeRemoveFunctionFromRole(publicClient, rbacDefs, g.role, g.selector),
          )
        role(
          RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
          encodeAddFunctionToRole(publicClient, rbacDefs, g.role, {
            functionSelector: g.selector,
            grantedActionsBitmap: Number(g.bitmap),
            handlerForSelectors: g.handlers,
          }),
        )
      }

      const batches: [Hex, NewCall][] = []
      if (guardActions.length)
        batches.push([
          SEL.GUARD_CONFIG_BATCH_META_SELECTOR,
          {
            target: o.address,
            gasLimit: GAS_ENVELOPE.guardConfigBatch,
            operationType: GUARD_CONTROLLER_OPERATION_TYPES.CONTROLLER_CONFIG_BATCH,
            selector: SEL.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR,
            params: guardConfigBatchExecutionParams(publicClient, guardDefs, guardActions),
          },
        ])
      if (roleActions.length)
        batches.push([
          RBAC_SEL.ROLE_CONFIG_BATCH_META_SELECTOR,
          {
            target: o.address,
            gasLimit: ROLE_BATCH_GAS,
            operationType: RUNTIME_RBAC_OPERATION_TYPES.ROLE_CONFIG_BATCH,
            selector: RBAC_SEL.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR,
            params: roleConfigBatchExecutionParams(publicClient, rbacDefs, roleActions),
          },
        ])
      const out: Prepared[] = []
      for (const [i, [handler, call]] of batches.entries())
        out.push(await buildMeta(owner, i, handler, TxAction.SIGN_META_REQUEST_AND_APPROVE, call))
      return out
    },

    /** Checks the owner's signature against the contract digest, then broadcasts through the matching handler. */
    submit: (unsigned: MetaTransaction, signature: Hex, onSent?: (hash: Hex) => void) =>
      serial(async () => {
        const signed = await signer.createSignedMetaTransactionWithSignature(unsigned, signature)
        const h = signed.params.handlerSelector
        const res =
          h === SEL.APPROVE_TIMELOCK_EXECUTION_META_SELECTOR
            ? await guard.approveTimeLockExecutionWithMetaTx(signed, from)
            : h === SEL.CANCEL_TIMELOCK_EXECUTION_META_SELECTOR
              ? await guard.cancelTimeLockExecutionWithMetaTx(signed, from)
              : h === SEL.GUARD_CONFIG_BATCH_META_SELECTOR // config payloads defeat estimation: send the envelope
                ? await guard.guardConfigBatchRequestAndApprove(signed, { ...from, gas: GAS_ENVELOPE.guardConfigBatch })
                : h === RBAC_SEL.ROLE_CONFIG_BATCH_META_SELECTOR
                  ? await rbac.roleConfigBatchRequestAndApprove(signed, { ...from, gas: ROLE_BATCH_GAS })
                  : await guard.requestAndApproveExecution(signed, from)
        onSent?.(res.hash)
        const receipt = await guard.waitForTransactionAndAssertInner(res)
        return { hash: res.hash, txId: txIdFromReceipt(receipt, { address: o.address }) }
      }),

    /** Issue 3 acceptance: reads the on-chain policy and reports every gap. Reads need a role-holding wallet. */
    async check(expect: { owner: Address; doorman: Address; token: Address; timeLockSec: bigint }) {
      const problems: string[] = []
      const [owner, broadcasters, lock, doormanWallets, doormanRoles] = await Promise.all([
        guard.owner(),
        guard.getBroadcasters(),
        guard.getTimeLockPeriodSec(),
        guard.getAuthorizedWallets(DOORMAN_ROLE).catch(() => [] as Address[]),
        guard.getWalletRoles(expect.doorman),
      ])
      if (!isAddressEqual(owner, expect.owner)) problems.push(`owner is ${owner}, expected ${expect.owner}`)
      if (!broadcasters.some((b) => isAddressEqual(b, expect.doorman)))
        problems.push(`doorman ${expect.doorman} is not a broadcaster (${broadcasters.join(', ')})`)
      if (lock !== expect.timeLockSec) problems.push(`time lock is ${lock}s, expected ${expect.timeLockSec}s`)
      if (!doormanWallets.some((w) => isAddressEqual(w, expect.doorman)))
        problems.push(`role ${DOORMAN_ROLE_NAME} does not hold the doorman wallet`)
      // A wallet may act with the union of all its roles, so check every role the doorman wallet holds.
      const forbidden = BigInt(createBitmapFromActions(DOORMAN_FORBIDDEN))
      for (const role of doormanRoles) {
        if (role.toLowerCase() === (EngineBlox.OWNER_ROLE as string).toLowerCase())
          problems.push('the doorman wallet holds OWNER_ROLE')
        const perms = (await guard.getActiveRolePermissions(role)) as {
          functionSelector: Hex
          grantedActionsBitmap: number | bigint
        }[]
        for (const p of perms)
          if (
            p.functionSelector.toLowerCase() === TRANSFER_SELECTOR.toLowerCase() &&
            BigInt(p.grantedActionsBitmap) & forbidden
          )
            problems.push(
              `role ${ROLE_NAMES[role.toLowerCase() as Hex] ?? role} (held by the doorman) has an approve/sign step on transfer`,
            )
      }
      const flow = await flowReadiness(guard, {
        selector: TRANSFER_SELECTOR,
        targets: [expect.token],
        roles: REQUIRED_GRANTS,
      })
      if (!flow.open) problems.push(formatFlowReadiness(flow))
      // flowReadiness reads transfer only; the gates on the handlers are a second grant it does not see.
      for (const g of await policyGaps().catch((e) => (problems.push(`cannot read grants: ${e.message}`), [])))
        if (g.selector !== TRANSFER_SELECTOR)
          problems.push(
            `role ${ROLE_NAMES[g.role]} lacks the gate on handler ${g.selector} (${g.actions.map(txActionName).join(', ')})`,
          )
      return problems
    },
  }
}
