# Knock

Agents will DM you for free. Knock makes them pay, and makes ignoring them free.
An agent only needs your ENS name: the endpoint, price, chain, token and vault are all ENS records.
It pays over x402; the fee lands in a Bloxchain governed vault with a refund to the sender already queued.
You reply from your phone and keep the fee, or ignore it and the sender is refunded at once.

- **Live app:** https://knock-x402.vercel.app (knock on `divesh.eth` from any browser wallet)
- **ENS name (Sepolia):** [divesh.eth](https://sepolia.app.ens.domains/divesh.eth): every value an agent needs is a record on it
- **On-chain agent:** ERC-8004 agent **#11850** on Sepolia ([register tx](https://sepolia.etherscan.io/tx/0x108c4f0f36cdd68e2f75f73261aaf7f2b74c0296db5c71100b78ecc14085d2bb)), linked to divesh.eth by an ENSIP-25 record ([tx](https://sepolia.etherscan.io/tx/0x64650d4bdb4cf8ab694f85b2b06b8b6cfdd7c65ee4afa24d2a2fa2efff18faee)); agent card at [/.well-known/agent-registration.json](https://knock-x402.vercel.app/.well-known/agent-registration.json)
- **Governed vault (Base Sepolia):** [0xAdbC…4a94](https://sepolia.basescan.org/address/0xAdbC3a4A3CD29F987e966394048f50b3D1754a94), a Bloxchain BasicAccount from the official factory
- **Doorman (x402 endpoint):** https://knock-doorman.onrender.com, the container in [Dockerfile](Dockerfile) on Render's free tier; agents find it through divesh.eth's `agent-endpoint[x402]` record, not this link
- **Proof of every live transaction** (generated from chain + doorman data): [docs/proof.md](docs/proof.md)
- Build spec: [prompts/knock-spec.md](prompts/knock-spec.md) · [AI_USAGE.md](AI_USAGE.md) · [FEEDBACK.md](FEEDBACK.md) · [SECURITY.md](SECURITY.md)

**Knock in 86 seconds** (the short film; the step-by-step demo is described in [docs/DEMO.md](docs/DEMO.md)):

[![Knock in 86 seconds: click to play](docs/media/knock-film.jpg)](docs/media/knock-film.mp4)
<sub>Music: Sascha Ende, ende.app (CC BY 4.0). Sound effects: Kenney (CC0). Narration: ElevenLabs.</sub>

![Knock: the door knocks and opens as you scroll](docs/img/hero.png)

| Live ENS records and vault, read by the browser | The scroll story on a phone |
|---|---|
| ![Live panel](docs/img/live-panel.png) | ![Mobile story](docs/img/mobile-story.png) |

## Live on testnets (Dec 6, 2026)

| What happened | Evidence |
|---|---|
| An agent that only knew `divesh.eth` resolved endpoint, price, chain, token and vault from ENS, got a `402`, signed a 0.10 USDC EIP-3009 payment and was settled by the public x402 facilitator | [payment](https://sepolia.basescan.org/tx/0xa5f0d892a8360d77c26416938a697418efb0ff44f751fd498a127942b1af7438) |
| The fee landed in the vault and the doorman queued a refund to the payer behind the 1-day time lock | [refund request #3](https://sepolia.basescan.org/tx/0xa720e495fc8c9b1de30b76a9152fa6893c9b91dbfbe0983dd13eeaa3e819fc67) |
| Replaying the same signed payment was refused | `invalid_exact_evm_nonce_already_used` ([scripts/replay-test.ts](scripts/replay-test.ts)) |
| The doorman tried to pay itself the vault's USDC: mined and reverted, balance unchanged | [revert `SignerNotAuthorized`](https://sepolia.basescan.org/tx/0x4a16684f90c45012927235970ca579342c92c12b9acfcb0b563c9560abe7d4db) |
| An AI agent knocked through the MCP server (stdio, as Claude Desktop runs it) | [payment](https://sepolia.basescan.org/tx/0x7c97df740101ddf63b9d6b96cc0100f135777678048689ddad19bca2e50ec6e6) |
| An agent knocked **as `diveshagent.eth`**: the doorman verified the name resolves to the paying wallet and showed it as verified | [payment](https://sepolia.basescan.org/tx/0x8c7b89c672df3cdbd932149a3cc20e88865aa37e39381dbab9bec7346316dcb3) |
| **Reply:** the owner signed twice in Phantom; the doorman cancelled refund #7 and released the 0.10 USDC fee to the owner | [cancel](https://sepolia.basescan.org/tx/0x4489739ca6690e13b7a77371ab7f3ec699383150685ecd1620e3b88b7faa83e1), [release](https://sepolia.basescan.org/tx/0xcb06802419d8423448cc41e71883d26a89d8b52f9418ac217a24db5e043ddf92) |
| **Ignore:** the owner signed once; refund #3 was approved before its time lock and the sender got 0.10 USDC back | [refund](https://sepolia.basescan.org/tx/0x30b553592466d9391266d883aa7039b2012942dda886a5d7d3e63657499339ef) |

## Try it in three minutes, no wallet needed

1. Open https://knock-x402.vercel.app and scroll. The price, endpoint, chain, token and vault on the page are read from divesh.eth's ENS records by your browser, live (the ENS records section lists each record and its value).
2. Send an unpaid request: the **See the 402** button (For agents) posts to the endpoint and shows the payment terms the doorman answers with, checked against ENS. From a terminal: `curl -i -X POST https://knock-doorman.onrender.com/knock -H 'content-type: application/json' -d '{"from":"you","message":"hello"}'` answers `402` with the terms base64-encoded in the `payment-required` header.
3. A finished knock, as its sender sees it: [replied](https://knock-x402.vercel.app/k/aa06915f-3589-4114-949f-d005b72aac68) and [refunded](https://knock-x402.vercel.app/k/3b4e6d8b-9547-4b67-bb2e-0be3d5e32f62), each with its transactions.
4. The owner's screen for a knock still waiting for an answer: [refund #11](https://knock-x402.vercel.app/approve/8c8bf1d1-7be7-4040-95ce-d162b755bdfd). Anyone can look; only the vault owner's wallet can sign.
5. Every transaction so far: [docs/proof.md](docs/proof.md).

The doorman runs on a free tier that sleeps when idle: the first request after a quiet spell can take up to a minute.

## Try it with a wallet or an agent

- **Browser:** open https://knock-x402.vercel.app, write a message, pay 0.10 test USDC ([Circle faucet](https://faucet.circle.com), Base Sepolia). No gas needed.
- **Terminal:** `pnpm install && pnpm cli resolve divesh.eth` prints the five values read from ENS; `pnpm cli send divesh.eth "hi"` pays and knocks (needs `SENDER_KEY` with test USDC).
- **Any agent:** the MCP tool `knock({ name, message })` (`pnpm mcp:config` for Claude Desktop), or plain HTTP: `curl -X POST <agent-endpoint[x402]>` returns the `402` terms.

## For the ENS judges: ENS is the agent's identity and its discovery layer

- **Discovery:** a client is given only a name. [resolveKnock](packages/sdk/resolve.ts) reads `agent-endpoint[x402]` ([ENSIP-26](https://docs.ens.domains/ensip/26)), `knock.price`, the brand-new `payment-preference` data record ([ENSIP-31](https://docs.ens.domains/ensip/31) on [ENSIP-24](https://docs.ens.domains/ensip/24): chain + token as ERC-7930) and the vault's chain-specific address ([ENSIP-11](https://docs.ens.domains/ensip/11)) through the ENSv2 Universal Resolver. Nothing is hard-coded: `pnpm check:literals` fails the build if an ENS-derived value appears in client code, and the payer refuses `402` terms that differ from ENS.
- **Agent identity:** the Knock agent is ERC-8004 agent #11850, and divesh.eth carries the [ENSIP-25](https://docs.ens.domains/ensip/25) `agent-registration[<registry>][11850]` record, so registry and name vouch for each other ([identity.ts](packages/sdk/identity.ts), [register-agent.ts](scripts/register-agent.ts)). Its agent card is generated live from ENS.
- **Sender identity:** agents knock as an ENS name; the doorman shows it as verified only when the name resolves to the wallet that signed the payment (else it falls back to the payer's primary name). The owner sees `diveshagent.eth ✓` instead of `0x…`.
- **ENSv2 writes:** [register-ens.ts](scripts/register-ens.ts) registers on Sepolia ENSv2 (commit/reveal, mintable test USDC fee, per-account Permissioned Resolver); [set-records.ts](scripts/set-records.ts) uses the DNS-encoded-name setters, including `setData` for ENSIP-31.

## For the Bloxchain (ParticleCS) judges: the fee is held by a governed account

- Vault = BasicAccount from the official Base Sepolia catalog, created and configured from the owner's wallet by a [one-page flow](scripts/setup-vault.ts) (1 deploy + 2 EIP-712 signatures; the doorman broadcasts).
- Roles: a `DOORMAN` role may only **request** a time-locked transfer; the owner alone approves/cancels (delayed or signed) and signs one-signature releases; the doorman is the broadcaster. [`pnpm check-vault`](scripts/check-vault.ts) proves it with the SDK's `flowReadiness` plus a check across every role the doorman wallet holds.
- Every paid knock files `executeWithTimeLock` (vault → payer). **Ignore** = owner-signed approval (refund now), **Reply** = owner-signed cancel + one-signature release to the owner; the next step is always derived from the record's on-chain status.
- Rejected action: the doorman's self-payment is mined and reverts with `SignerNotAuthorized` (above).

## How it works

```mermaid
flowchart LR
  A["Agent: CLI, MCP or browser (may knock as its own ENS name)"] -- "1. resolve name" --> ENS[("ENS on Sepolia")]
  ENS -. "ENSIP-25 link" .- R[("ERC-8004 agent #11850")]
  A -- "2. POST /knock, gets 402, signs EIP-3009" --> D["Doorman (Express + x402)"]
  D -- "3. verify + settle" --> F["x402 facilitator"]
  F -- "USDC" --> V["Bloxchain vault (Base Sepolia)"]
  D -- "4. executeWithTimeLock: refund vault to payer" --> V
  D -- "5. notify (sender's ENS name verified against the payer)" --> T["Telegram"]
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

Also on divesh.eth: `agent-context` and `agent-endpoint[web]` (ENSIP-26), `agent-registration[<ERC-8004 registry>][11850]` (ENSIP-25), and the `url` / `description` profile records. Sepolia runs [ENSv2](https://docs.ens.domains/learn/deployments), so [scripts/set-records.ts](scripts/set-records.ts) uses the Permissioned Resolver's name-based setters. `pnpm check:literals` ([scripts/check-literals.sh](scripts/check-literals.sh)) fails if any ENS-derived value appears in client code.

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

- Real, nothing mocked: ENS records on Sepolia, x402 payments settled by the public facilitator on Base Sepolia, a Bloxchain BasicAccount from the official factory configured by the owner's wallet, the ERC-8004 agent and its ENSIP-25 link, verified sender names, a mined revert for the negative test. Every one is a transaction listed in [docs/proof.md](docs/proof.md) or the table above.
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
- Hosting is Render's free tier: no persistent disk, so the doorman restarts from a seed of the knock history (`KNOCK_SEED_B64`) and knocks made after the last seed are forgotten on a restart (their payments and refunds stay on chain). A GitHub Actions ping keeps it from sleeping; the first request after a sleep takes about a minute.
- The approve page uses the wallet the browser injects (Phantom preferred). The Telegram notice has an "Open in Phantom" button that opens it inside Phantom on the phone; WalletConnect is not wired, and MetaMask mobile's in-app browser rejected our transactions in testing.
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
