// Issue 5: the doorman tries to pay itself the vault's USDC with a One-signature transfer it signs AND broadcasts.
// It holds only Request (delayed) and the broadcaster role, never a signing step, so the vault must revert.
// The tx is sent without pre-flight simulation so the revert is mined and visible on the explorer.
// Run: pnpm negative-test  (scripts/e2e-vault-fork.ts imports selfPay and runs it on a fork)
import { chainById, resolveKnock, txUrl } from '@knock/sdk'
import {
  ERC20_TRANSFER_OPERATION,
  META_DEADLINE_SEC,
  TRANSFER_GAS,
  TRANSFER_SELECTOR,
  TxAction,
  openVault,
  type Vault,
} from '@knock/sdk/vault'
import {
  GUARD_CONTROLLER_FUNCTION_SELECTORS as SEL,
  MetaTransactionSigner,
  decodeRevert,
  extractRevertData,
} from '@bloxchain/sdk'
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { encodeAbiParameters, erc20Abi, type Address, type Hex } from 'viem'
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts'

/** The doorman signs a One-signature transfer of `amount` to itself and broadcasts it unsimulated, with fixed gas. */
export async function selfPay(vault: Vault, doorman: PrivateKeyAccount, token: Address, amount: bigint) {
  const pc = vault.publicClient
  // The doorman signs the request-and-approve itself (as if it were the owner) and submits it.
  const params = await vault.guard.createMetaTxParams(
    vault.address,
    SEL.REQUEST_AND_APPROVE_EXECUTION_SELECTOR,
    TxAction.SIGN_META_REQUEST_AND_APPROVE,
    META_DEADLINE_SEC,
    0n,
    doorman.address,
  )
  const unsigned = await vault.guard.generateUnsignedMetaTransactionForNew(
    doorman.address,
    token,
    0n,
    TRANSFER_GAS,
    ERC20_TRANSFER_OPERATION,
    TRANSFER_SELECTOR,
    encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], [doorman.address, amount]),
    params,
  )
  const signer = new MetaTransactionSigner(pc, undefined, vault.address, pc.chain!)
  const signed = await signer.createSignedMetaTransactionWithSignature(
    unsigned,
    await doorman.sign({ hash: unsigned.message }),
  )

  const res = await vault.guard.requestAndApproveExecution(signed, {
    from: doorman.address,
    gas: 600_000n, // fixed gas: skips estimation, which would refuse to send a reverting tx
    simulationMode: 'skip',
  })
  const receipt = await pc.waitForTransactionReceipt({ hash: res.hash })
  // Replay the mined call to read its revert reason.
  const tx = await pc.getTransaction({ hash: res.hash })
  const reason = await pc
    .call({ account: tx.from, to: tx.to!, data: tx.input, gas: tx.gas, blockNumber: receipt.blockNumber })
    .then(
      () => 'none',
      (e) => {
        const data = extractRevertData(e)
        return (data && decodeRevert(data)?.errorName) || 'unknown revert'
      },
    )
  return { hash: res.hash, status: receipt.status, reason }
}

if (import.meta.url === pathToFileURL(process.argv[1]!).href) {
  const { env } = await import('@knock/sdk/env') // loads .env only when run directly
  const doorman = privateKeyToAccount(env('DOORMAN_KEY') as Hex)
  const config = await resolveKnock(env('ENS_NAME'), process.env.SEPOLIA_RPC_URL)
  const chain = chainById(config.chainId)!
  const vault = openVault({ address: config.vault, chain, account: doorman, rpcUrl: process.env.BASE_SEPOLIA_RPC_URL })
  const balance = () =>
    vault.publicClient.readContract({
      address: config.token,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [config.vault],
    })

  const before = await balance()
  const amount = before > 0n ? before : config.price
  console.log(`vault ${config.vault} holds ${before}; doorman ${doorman.address} tries to take ${amount}`)
  const r = await selfPay(vault, doorman, config.token, amount)
  const after = await balance()

  console.log(`${r.status}: ${txUrl(config.chainId, r.hash)} (${r.reason})`)
  console.log(`vault balance before ${before}, after ${after}`)
  if (r.status !== 'reverted' || after !== before) throw new Error('FAIL: the doorman moved vault funds')
  writeFileSync(
    new URL('../docs/negative-test.json', import.meta.url),
    JSON.stringify(
      {
        hash: r.hash,
        error: r.reason,
        amount: amount.toString(),
        balanceBefore: before.toString(),
        balanceAfter: after.toString(),
      },
      null,
      2,
    ) + '\n',
  )
  console.log('OK: reverted on chain, vault balance unchanged. Saved docs/negative-test.json; run pnpm proof.')
}
