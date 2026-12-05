// Bloxchain vault helpers (Node: doorman and scripts). Sources, checked 2026-12-05 against @bloxchain/sdk 2.0.2:
// - https://docs.bloxchain.app/get-started/sdk-first-governed-action.md (ERC-20 transfer shape, operation type, gas)
// - https://docs.bloxchain.app/developers/sdk-setup/sdk-core-patterns.md (delayed release, signed approval, statuses)
// - https://docs.bloxchain.app/protocol-reference/api-reference/meta-transactions.md (per-signer nonces, txCounter, deadlines)
import official from '@bloxchain/contracts/official-deployed-addresses.json' with { type: 'json' }
import {
  EngineBlox,
  GUARD_CONTROLLER_FUNCTION_SELECTORS as SEL,
  GuardController,
  MetaTransactionSigner,
  TxAction,
  createBitmapFromActions,
  flowReadiness,
  formatFlowReadiness,
  getOfficialAddress,
  resolveOfficialNetwork,
  txIdFromReceipt,
  type MetaTransaction,
} from '@bloxchain/sdk'
import {
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  http,
  isAddressEqual,
  keccak256,
  toBytes,
  type Address,
  type Chain,
  type Hex,
  type LocalAccount,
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

export const officialNetwork = (chainId: number) =>
  resolveOfficialNetwork(official as unknown as Parameters<typeof resolveOfficialNetwork>[0], chainId)
export const officialAddress = (chainId: number, name: string) => getOfficialAddress(officialNetwork(chainId), name)

export type Vault = ReturnType<typeof openVault>

// `account` (the doorman) signs nothing for the owner: it requests refunds and broadcasts owner-signed payloads.
export function openVault(o: { address: Address; chain: Chain; account: LocalAccount; rpcUrl?: string }) {
  const transport = http(o.rpcUrl || undefined)
  const publicClient = createPublicClient({ chain: o.chain, transport })
  const walletClient = createWalletClient({ account: o.account, chain: o.chain, transport })
  const guard = new GuardController(publicClient, walletClient, o.address, o.chain)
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

  return {
    address: o.address,
    publicClient,
    guard,

    /** Delayed release, step 1: queue vault -> `to` (time-locked). Returns the ledger txId and release time. */
    requestTransfer: (token: Address, to: Address, amount: bigint) =>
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
        const receipt = await guard.waitForTransactionAndAssertInner(res)
        const txId = txIdFromReceipt(receipt, { address: o.address })
        if (txId === undefined) throw new Error(`no Bloxchain TransactionEvent in ${res.hash}`)
        const record = await guard.getTransaction(txId)
        return { txId, hash: res.hash, releaseTime: record.releaseTime }
      }),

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
      const out: { unsigned: MetaTransaction; typedData: Awaited<ReturnType<typeof signer.buildTypedData>> }[] = []
      for (const [i, s] of steps.entries()) {
        const [handler, action] =
          s.kind === 'approve'
            ? [SEL.APPROVE_TIMELOCK_EXECUTION_META_SELECTOR, TxAction.SIGN_META_APPROVE]
            : s.kind === 'cancel'
              ? [SEL.CANCEL_TIMELOCK_EXECUTION_META_SELECTOR, TxAction.SIGN_META_CANCEL]
              : [SEL.REQUEST_AND_APPROVE_EXECUTION_SELECTOR, TxAction.SIGN_META_REQUEST_AND_APPROVE]
        const base = await guard.createMetaTxParams(o.address, handler, action, META_DEADLINE_SEC, 0n, owner)
        const params = { ...base, nonce: base.nonce + BigInt(i) }
        const unsigned =
          s.kind === 'release'
            ? await guard.generateUnsignedMetaTransactionForNew(
                owner,
                s.token,
                0n,
                TRANSFER_GAS,
                ERC20_TRANSFER_OPERATION,
                TRANSFER_SELECTOR,
                transferParams(s.to, s.amount),
                params,
              )
            : await guard.generateUnsignedMetaTransactionForExisting(s.txId, params)
        out.push({ unsigned, typedData: await signer.buildTypedData(unsigned) })
      }
      return out
    },

    /** Checks the owner's signature against the contract digest, then broadcasts through the matching handler. */
    submit: (unsigned: MetaTransaction, signature: Hex) =>
      serial(async () => {
        const signed = await signer.createSignedMetaTransactionWithSignature(unsigned, signature)
        const h = signed.params.handlerSelector
        const res =
          h === SEL.APPROVE_TIMELOCK_EXECUTION_META_SELECTOR
            ? await guard.approveTimeLockExecutionWithMetaTx(signed, from)
            : h === SEL.CANCEL_TIMELOCK_EXECUTION_META_SELECTOR
              ? await guard.cancelTimeLockExecutionWithMetaTx(signed, from)
              : await guard.requestAndApproveExecution(signed, from)
        const receipt = await guard.waitForTransactionAndAssertInner(res)
        return { hash: res.hash, txId: txIdFromReceipt(receipt, { address: o.address }) }
      }),

    /** Issue 3 acceptance: reads the on-chain policy and reports every gap. Reads need a role-holding wallet. */
    async check(expect: { owner: Address; doorman: Address; token: Address; timeLockSec: bigint }) {
      const problems: string[] = []
      const [owner, broadcasters, lock, doormanWallets, doormanPerms] = await Promise.all([
        guard.owner(),
        guard.getBroadcasters(),
        guard.getTimeLockPeriodSec(),
        guard.getAuthorizedWallets(DOORMAN_ROLE).catch(() => [] as Address[]),
        guard.getActiveRolePermissions(DOORMAN_ROLE).catch(() => []),
      ])
      if (!isAddressEqual(owner, expect.owner)) problems.push(`owner is ${owner}, expected ${expect.owner}`)
      if (!broadcasters.some((b) => isAddressEqual(b, expect.doorman)))
        problems.push(`doorman ${expect.doorman} is not a broadcaster (${broadcasters.join(', ')})`)
      if (lock !== expect.timeLockSec) problems.push(`time lock is ${lock}s, expected ${expect.timeLockSec}s`)
      if (!doormanWallets.some((w) => isAddressEqual(w, expect.doorman)))
        problems.push(`role ${DOORMAN_ROLE_NAME} does not hold the doorman wallet`)
      const forbidden = BigInt(createBitmapFromActions(DOORMAN_FORBIDDEN))
      for (const p of doormanPerms as { functionSelector: Hex; grantedActionsBitmap: number | bigint }[])
        if (p.functionSelector === TRANSFER_SELECTOR && BigInt(p.grantedActionsBitmap) & forbidden)
          problems.push(`role ${DOORMAN_ROLE_NAME} holds an approval/sign step on transfer: remove it`)
      const flow = await flowReadiness(guard, {
        selector: TRANSFER_SELECTOR,
        targets: [expect.token],
        roles: REQUIRED_GRANTS,
      })
      if (!flow.open) problems.push(formatFlowReadiness(flow))
      return problems
    },
  }
}
