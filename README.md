# Knock

Agents will DM you for free. Knock makes them pay, and makes ignoring them free.
An agent only needs your ENS name: the endpoint, price, chain, token and vault are all ENS records.
It pays over x402; the fee lands in a Bloxchain governed vault with a refund to the sender already queued.
You reply from your phone and keep the fee, or ignore it and the sender is refunded at once.

- **Live app:** https://knock-x402.vercel.app (knock on `divesh.eth`)
- **ENS name (Sepolia):** [divesh.eth](https://sepolia.app.ens.domains/divesh.eth), registered by [scripts/register-ens.ts](scripts/register-ens.ts) ([tx](https://sepolia.etherscan.io/tx/0x3a0b9f17518d3fa5bda97e2ea0fa267466be253184933a2a4a8e93cd3118a71c))
- **Proof (every tx link, generated from chain + doorman data):** [docs/proof.md](docs/proof.md)
- **Build spec followed:** [prompts/knock-spec.md](prompts/knock-spec.md) · AI usage: [AI_USAGE.md](AI_USAGE.md) · Sponsor feedback: [FEEDBACK.md](FEEDBACK.md) · [SECURITY.md](SECURITY.md)

> **State of this repo.** All code is written and every check that needs no funds passes (`pnpm test`: 13 tests, several against live Sepolia ENS and the live x402 facilitator). The funded end-to-end run (register the name, deploy the vault from the owner's phone, pay, approve) waits on the steps only the owner can do, listed in [MANUAL_STEPS.md](MANUAL_STEPS.md). [docs/proof.md](docs/proof.md) fills in from real transactions as those steps run.

## How it works

```mermaid
flowchart LR
  A["Agent: CLI, MCP or browser"] -- "1. resolve name" --> ENS[("ENS on Sepolia")]
  A -- "2. POST /knock, gets 402, signs EIP-3009" --> D["Doorman (Express + x402)"]
  D -- "3. verify + settle" --> F["x402 facilitator"]
  F -- "USDC" --> V["Bloxchain vault (Base Sepolia)"]
  D -- "4. executeWithTimeLock: refund vault to payer" --> V
  D -- "5. notify" --> T["Telegram"]
  O["Owner phone wallet"] -- "6. EIP-712 signatures" --> D
  D -- "7. broadcast: approve refund, or cancel + release fee to owner" --> V
```

1. `resolveKnock(name)` ([packages/sdk/resolve.ts](packages/sdk/resolve.ts)) reads the records below live through the Sepolia Universal Resolver.
2. The doorman ([apps/doorman](apps/doorman)) builds its x402 requirements from its *own* ENS records at boot; the client pays only if the 402 terms equal the ENS records ([packages/sdk/knock.ts](packages/sdk/knock.ts)).
3. The public facilitator ([supported: `exact` on `eip155:84532`](https://x402.org/facilitator/supported)) verifies and settles; the USDC goes straight to the vault.
4. The doorman requests a time-locked transfer vault → payer ([Bloxchain delayed release](https://docs.bloxchain.app/developers/sdk-setup/sdk-core-patterns.md)); with a 1-day lock it shows **Blocked** in the Platform.
5. Telegram gets the message, the amount, the countdown and an approve link.
6. `/approve/<id>` ([apps/web](apps/web/app/approve/%5Bid%5D/page.tsx)): **Ignore** = owner-signed approval of the queued refund ([signed approval is not time-locked](https://docs.bloxchain.app/developers/sdk-setup/sdk-core-patterns.md)); **Reply** = owner-signed cancel + one-signature release of the fee to the owner.
7. The doorman verifies each signature against the contract digest and broadcasts ([apps/doorman/approve.ts](apps/doorman/approve.ts)).

## Knock states

```mermaid
stateDiagram-v2
  [*] --> VERIFIED: facilitator verified the payment (stored, keyed by EIP-3009 nonce)
  VERIFIED --> [*]: settlement failed (row dropped, client gets 402)
  VERIFIED --> PAID: settled on chain
  PAID --> DELIVERED: refund request queued in the vault + Telegram sent
  DELIVERED --> REFUNDED: Ignore (owner signs approval)
  DELIVERED --> REPLIED: Reply (owner signs cancel + release)
```

## What resolves from ENS

| Value | Record | Standard |
|---|---|---|
| endpoint | text `agent-endpoint[x402]` | [ENSIP-26](https://docs.ens.domains/ensip/26) |
| price | text `knock.price` (token base units) | custom |
| chainId, token | data `payment-preference` (ERC-7930 entries, first EVM token wins) | [ENSIP-31](https://docs.ens.domains/ensip/31) on [ENSIP-24](https://docs.ens.domains/ensip/24) |
| vault | address for coinType `0x80000000 \| chainId` | [ENSIP-11](https://docs.ens.domains/ensip/11) |

Also written: `agent-context` (ENSIP-26's entry point). Sepolia runs [ENSv2](https://docs.ens.domains/learn/deployments), so [scripts/set-records.ts](scripts/set-records.ts) uses the Permissioned Resolver's name-based setters. `pnpm check:literals` ([scripts/check-literals.sh](scripts/check-literals.sh)) fails if any ENS-derived value appears in client code.

## Sponsor tech

| Sponsor | Used for | Code |
|---|---|---|
| ENS | Name is the only input; ENSIP-26 endpoint, ENSIP-31 payment preference, ENSIP-11 vault address, read live via ENSv2 Universal Resolver | [resolve.ts](packages/sdk/resolve.ts), [set-records.ts](scripts/set-records.ts) |
| ParticleCS / Bloxchain | Vault = BasicAccount from the [official Base Sepolia catalog](https://docs.bloxchain.app/introduction/supported-networks.md); DOORMAN role may only *request*; owner signs approve/cancel/release; doorman broadcasts | [vault.ts](packages/sdk/vault.ts), [approve.ts](apps/doorman/approve.ts), [check-vault.ts](scripts/check-vault.ts), [negative-test.ts](scripts/negative-test.ts) |
| Uniswap (spike) | Sender lacks USDC → quote ETH → exact missing USDC via the [Uniswap API on Base Sepolia](https://developers.uniswap.org/docs/trading/swapping-api/supported-chains), swap, then pay | [swap.ts](packages/sdk/swap.ts), [swap-test.ts](scripts/swap-test.ts) |
| x402 | `@x402/express` paywall, `@x402/fetch` payer, `@x402/evm` exact scheme (EIP-3009), [x402.org facilitator](https://x402.org/facilitator/supported) | [app.ts](apps/doorman/app.ts), [knock.ts](packages/sdk/knock.ts) |

## Run it

```sh
pnpm install
pnpm test                      # 13 checks, no funds needed
cp .env.example .env           # then follow MANUAL_STEPS.md
pnpm cli resolve <name>.eth    # endpoint, price, chainId, token, vault from chain
pnpm doorman                   # x402 doorman on :4021
pnpm cli send <name>.eth "hi"  # resolve -> 402 -> pay -> 200
pnpm web                       # knock form, feed, /approve/<id> on :3000
pnpm mcp:config                # Claude Desktop entry for the MCP tool knock({ name, message })
```

Scripts: `set-records`, `check-vault`, `replay-test`, `negative-test`, `swap-test`, `proof`. What each acceptance check needs is in [MANUAL_STEPS.md](MANUAL_STEPS.md).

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

The tool reads everything from ENS and pays from `SENDER_KEY` in the repo `.env`; `MCP_MAX_PRICE` caps what an agent may pay per knock.

## What's real, what's not shown

- Real, nothing mocked: ENS records on Sepolia, x402 payments settled by the public facilitator on Base Sepolia, a Bloxchain BasicAccount from the official factory, owner signatures from a phone wallet, a mined revert for the negative test. Each one is a transaction listed in [docs/proof.md](docs/proof.md), which `pnpm proof` writes from chain and doorman data only (it fills in as the funded run in MANUAL_STEPS happens).
- Not shown: a **silent** knock's refund completing. With the factory-minimum [1-day time lock](https://docs.bloxchain.app/platform-guide/accounts/deploy.md), the queued refund only shows **Blocked** during a demo. Ignore uses the signed path, which is not time-locked.

## Security model

Details in [SECURITY.md](SECURITY.md).

- The owner key never leaves the phone wallet: the doorman builds payloads, the phone signs EIP-712 typed data, the doorman verifies the signature against the contract's digest before broadcasting.
- The doorman key can only **request** transfers (time-locked) and **broadcast** owner-signed payloads. It holds no approve, cancel or signing step, which `pnpm check-vault` checks and `pnpm negative-test` proves on chain.
- Owner signatures expire after 5 minutes (contract-enforced deadline) and use the signer's current nonce; a One-signature release is built against the current `txCounter`.
- The allowlist pins the USDC contract, not the recipient, so the owner reviews the recipient in the wallet prompt before signing.
- One x402 payment buys one knock: the EIP-3009 nonce is UNIQUE in SQLite and a replay is refused before settlement. A failed settle never drops a payment: `reconcile()` checks the authorization on chain and finishes delivery after crashes or timeouts.

## Honest limits

- Testnets only (Sepolia for ENS, Base Sepolia for payments and the vault); payers in the demo are classmates.
- The doorman is a single trusted service with a hot key and a SQLite file; if it is down, knocks cannot be paid or decided (funds stay safe in the vault).
- The approve page uses the wallet the browser injects (open it in the wallet app's browser); WalletConnect is not wired.
- Reply's release is built against the current `txCounter`; a refund request landing between preparing and submitting invalidates it. The owner taps Reply again: the page reads the refund's on-chain state and offers only what is left (release only, if the cancel already landed).
- Silent knocks are not auto-refunded: after the 1-day lock, the owner still approves (or ignores) them.
- The Uniswap top-up depends on a Base Sepolia ETH/USDC route existing for the API; see MANUAL_STEPS step 11.

## Repo layout

```
apps/doorman/   Express + x402 paywall, SQLite, Telegram, Bloxchain refund requests and broadcasts
apps/web/       Next.js: knock form + feed (/), owner decision page (/approve/[id])
packages/sdk/   resolve.ts (ENS), knock.ts (x402 payer), vault.ts (Bloxchain), swap.ts (Uniswap), json.ts, env.ts
packages/cli/   knock resolve | knock send
packages/mcp/   stdio MCP server, tool knock({ name, message })
scripts/        set-records, check-vault, replay-test, negative-test, swap-test, proof, mcp-config, check-literals
```
