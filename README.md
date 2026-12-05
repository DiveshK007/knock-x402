# Knock

Agents will DM you for free. Knock makes them pay, and makes ignoring them free.

Work in progress for ETHGlobal. Build spec: [prompts/knock-spec.md](prompts/knock-spec.md).

## Status

| Issue | State |
|---|---|
| 0 Scaffold | done |
| 1 ENS records | code done: `pnpm set-records`, `pnpm cli resolve <name>`; waiting on name registration ([MANUAL_STEPS.md](MANUAL_STEPS.md)) |

## How it resolves

A client only knows a name. `resolveKnock(name)` ([packages/sdk/resolve.ts](packages/sdk/resolve.ts)) reads, live from ENS on Sepolia:

| Value | Record | Standard |
|---|---|---|
| endpoint | text `agent-endpoint[x402]` | ENSIP-26 |
| price | text `knock.price` (token base units) | custom |
| chainId, token | data `payment-preference` (ERC-7930 entries, first EVM token wins) | ENSIP-31 / ENSIP-24 |
| vault | address for coinType `0x80000000 \| chainId` | ENSIP-11 |
