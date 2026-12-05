// Proof that an unsettled knock was in fact paid, for reconcile(): authorizationState alone is not proof
// (EIP-3009 cancelAuthorization sets it too). Paid = the token's AuthorizationUsed(from, nonce) log inside the
// window the authorization could be used, AND a Transfer(from -> payTo, amount) in that same transaction.
// Source: EIP-3009 (AuthorizationUsed / AuthorizationCanceled events); x402 verifies settlements the same way.
import { parseAbi, parseEventLogs, type Address, type Hex, type PublicClient } from 'viem'
import type { Knock } from './db'

const abi = parseAbi([
  'event AuthorizationUsed(address indexed authorizer, bytes32 indexed nonce)',
  'event Transfer(address indexed from, address indexed to, uint256 value)',
])
const BEFORE_MS = 10 * 60 * 1000 // signed up to a few minutes before the knock was stored
const AFTER_MS = 15 * 60 * 1000 // exact-EVM authorizations expire maxTimeoutSeconds (300 s) after signing
const LOG_PAGE = 200n

/** Tx hash of the payment, null if it provably never happened, or throws (RPC trouble: retry later). */
export function settlementChecker(rpc: PublicClient, token: Address, payTo: Address) {
  return async (k: Knock): Promise<Hex | null> => {
    const latest = await rpc.getBlock()
    const older = await rpc.getBlock({ blockNumber: latest.number > 1000n ? latest.number - 1000n : 0n })
    const msPerBlock = Math.max(
      1,
      (Number(latest.timestamp - older.timestamp) * 1000) / Number(latest.number - older.number || 1n),
    )
    const blockAt = (ms: number) =>
      latest.number - BigInt(Math.ceil((Number(latest.timestamp) * 1000 - ms) / msPerBlock))
    const fromBlock = [blockAt(k.createdAt - BEFORE_MS), 0n].reduce((a, b) => (a > b ? a : b))
    const toBlock = [blockAt(k.createdAt + AFTER_MS), latest.number].reduce((a, b) => (a < b ? a : b))
    const used = []
    // Public RPCs cap eth_getLogs ranges (sepolia.base.org: 200 blocks), so page through the window.
    for (let start = fromBlock; start <= toBlock && !used.length; start += LOG_PAGE) {
      const end = start + LOG_PAGE - 1n < toBlock ? start + LOG_PAGE - 1n : toBlock
      used.push(
        ...(await rpc.getLogs({
          address: token,
          event: abi[0],
          args: { authorizer: k.sender as Address, nonce: k.paymentNonce as Hex },
          fromBlock: start,
          toBlock: end,
        })),
      )
    }
    if (!used.length) return null // never used while valid (a cancel emits AuthorizationCanceled instead)
    const receipt = await rpc.getTransactionReceipt({ hash: used[0].transactionHash })
    const paid = parseEventLogs({ abi, eventName: 'Transfer', logs: receipt.logs }).some(
      (l) =>
        l.address.toLowerCase() === token.toLowerCase() &&
        l.args.from.toLowerCase() === k.sender.toLowerCase() &&
        l.args.to.toLowerCase() === payTo.toLowerCase() &&
        l.args.value === BigInt(k.amount),
    )
    return paid ? used[0].transactionHash : null
  }
}
