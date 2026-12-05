# Knock

Agents will DM you for free. Knock makes them pay, and makes ignoring them free.

Work in progress for ETHGlobal. Build spec: [prompts/knock-spec.md](prompts/knock-spec.md).

## Status

| Issue | State |
|---|---|
| 0 Scaffold | done |
| 1 ENS records | code done: `pnpm set-records`, `pnpm cli resolve <name>`; waiting on name registration ([MANUAL_STEPS.md](MANUAL_STEPS.md)) |
| 2 x402 doorman + CLI | code done, no-funds checks pass (`pnpm --filter @knock/doorman test`); paid run waits on a funded sender |
| 3 Bloxchain vault | `pnpm check-vault` verifies the on-chain policy; deploy and role setup are done by the owner's phone in the Platform |
| 4 Vault + delayed refund + Telegram | doorman files `executeWithTimeLock` (vault → payer) after settlement, stores the ledger txId, notifies Telegram; `pnpm proof` writes [docs/proof.md](docs/proof.md) from live data |
| 5 Rejected action | `pnpm negative-test`: the doorman signs and broadcasts a transfer of vault USDC to itself; it is mined and reverts (no signing step on its role), balance unchanged |
| 6 Owner phone approval | `/approve/<id>`: Ignore = owner-signed approval of the queued refund; Reply = owner-signed cancel + one-signature release to the owner. The doorman prepares the payloads, the phone signs EIP-712 typed data, the doorman verifies and broadcasts |
| 7 Web knock form + feed | `pnpm web`: knock any name (`?name=`), browser wallet signs the x402 payment, public feed with tx links (text only if replied and opted in), faucet links. Deploy steps in MANUAL_STEPS |
| 8 MCP server | `packages/mcp`: stdio tool `knock({ name, message })` via the SDK; `pnpm mcp:config` prints the Claude Desktop entry; stdio round-trip test passes |
| 9 Uniswap spike | `packages/sdk/swap.ts`: if the sender lacks the token, quote native ETH → exact missing amount via the Uniswap API (Base Sepolia is API-supported), swap, then pay. Go/no-go waits on an API key (`pnpm swap-test`) |

## How it resolves

A client only knows a name. `resolveKnock(name)` ([packages/sdk/resolve.ts](packages/sdk/resolve.ts)) reads, live from ENS on Sepolia:

| Value | Record | Standard |
|---|---|---|
| endpoint | text `agent-endpoint[x402]` | ENSIP-26 |
| price | text `knock.price` (token base units) | custom |
| chainId, token | data `payment-preference` (ERC-7930 entries, first EVM token wins) | ENSIP-31 / ENSIP-24 |
| vault | address for coinType `0x80000000 \| chainId` | ENSIP-11 |

## How a knock is paid (x402 v2)

1. `knock send <name> "<msg>"` resolves the name (above) and POSTs to the endpoint.
2. The doorman ([apps/doorman](apps/doorman)) answers `402` with requirements built from its *own* ENS records, read at boot: network `eip155:<chainId>`, asset, amount = `knock.price`, payTo = the vault address.
3. The client signs an EIP-3009 `transferWithAuthorization` only if those terms equal the ENS records ([packages/sdk/knock.ts](packages/sdk/knock.ts)), and retries.
4. The public facilitator (`https://x402.org/facilitator`) verifies; the doorman stores the knock keyed by the authorization nonce (UNIQUE, so a replayed payment gets 409 and is never settled twice); the facilitator settles; the response carries the Base Sepolia tx.

## Use it from Claude Desktop (MCP)

Run `pnpm mcp:config` and paste the output into `claude_desktop_config.json`. It looks like:

```json
{
  "mcpServers": {
    "knock": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/knock-x402/node_modules/tsx/dist/cli.mjs", "/absolute/path/to/knock-x402/packages/mcp/index.ts"]
    }
  }
}
```

The tool is `knock({ name, message })`. It reads everything else from ENS and pays from `SENDER_KEY` in the repo `.env`; `MCP_MAX_PRICE` caps the price an agent may pay.
