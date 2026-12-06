# Knock

**Paid messages for ENS names.** Anyone, a person or an agent, can reach you for a small fee set in your ENS records. Reply and you keep it. Ignore it and the sender gets it all back, at once.

[Live app](https://knock-x402.vercel.app) · [The 86-second film](docs/media/knock-film.mp4) · [Every transaction](docs/proof.md) · [ETHGlobal showcase](https://ethglobal.com/showcase/knock-tfmuq) · [For agents: llms.txt](https://knock-x402.vercel.app/llms.txt)

[![The Knock home page: a red front door with divesh.eth on the letter plate](docs/img/hero.png)](https://knock-x402.vercel.app)

```
name.eth  →  ENS records  →  POST /knock  →  402  →  one signature  →  vault, refund queued  →  Reply: you keep it
                                                                                           →  Ignore: refunded now
```

Built for ETHGlobal Agentic Markets (December 2026), partner prizes ENS and ParticleCS (Bloxchain). Runs on testnets: ENS on Sepolia, payments and the vault on Base Sepolia.

**Contents:** [Why](#why) · [At a glance](#at-a-glance) · [See it work](#see-it-work) · [Try it](#try-it) · [How it works](#how-it-works) · [Why the money is safe](#why-the-money-is-safe) · [For judges](#for-judges) · [Run it locally](#run-it-locally) · [What's real](#whats-real-and-what-isnt) · [Repo layout](#repo-layout)

## Why

An agent can message anyone, as often as it likes, and it costs nothing. Soon millions of agents will do outreach, sales and follow-ups, and every one of them can reach you for free. Email fought spam with filters, and filters guess: they block real people and let junk through.

Knock asks a different question: what if reaching someone cost a little, and ignoring them cost nothing?

You put a price on your ENS name, say 0.10 USDC. A sender pays it over x402 with one signature: no gas, no account, no sign-up. The fee lands in a Bloxchain vault with a refund to the sender already queued. You get a Telegram ping. Reply and you keep the fee; tap Ignore and the refund goes out at once. Knock's own server can queue refunds but cannot take the money: it tried, and the vault reverted.

## At a glance

| | |
|---|---|
| Live app | https://knock-x402.vercel.app: knock on `divesh.eth` from any browser wallet |
| ENS name (Sepolia) | [divesh.eth](https://sepolia.app.ens.domains/divesh.eth): every value an agent needs is a record on it |
| Agent identity | ERC-8004 agent **#11850** on Sepolia ([register tx](https://sepolia.etherscan.io/tx/0x108c4f0f36cdd68e2f75f73261aaf7f2b74c0296db5c71100b78ecc14085d2bb)), linked to divesh.eth by an ENSIP-25 record ([tx](https://sepolia.etherscan.io/tx/0x64650d4bdb4cf8ab694f85b2b06b8b6cfdd7c65ee4afa24d2a2fa2efff18faee)); [agent card](https://knock-x402.vercel.app/.well-known/agent-registration.json) |
| Vault (Base Sepolia) | [0xAdbC…4a94](https://sepolia.basescan.org/address/0xAdbC3a4A3CD29F987e966394048f50b3D1754a94), a Bloxchain BasicAccount from the official factory |
| x402 endpoint | https://knock-doorman.onrender.com, the [Dockerfile](Dockerfile) on Render's free tier. Agents find it through divesh.eth's `agent-endpoint[x402]` record, not this link |
| Proof | [docs/proof.md](docs/proof.md): every live transaction, generated from chain and doorman data |

## See it work

As of December 7, 2026: 10 paid knocks, 2 replied (fee kept), 1 ignored (refunded), 7 waiting for an answer. The moments that matter, each with its transaction:

| What happened | Evidence |
|---|---|
| An agent that only knew `divesh.eth` resolved endpoint, price, chain, token and vault from ENS, got a `402`, signed a 0.10 USDC EIP-3009 payment and was settled by the public x402 facilitator | [payment](https://sepolia.basescan.org/tx/0xa5f0d892a8360d77c26416938a697418efb0ff44f751fd498a127942b1af7438) |
| The fee landed in the vault and the doorman queued a refund to the payer behind the 1-day time lock | [refund request #3](https://sepolia.basescan.org/tx/0xa720e495fc8c9b1de30b76a9152fa6893c9b91dbfbe0983dd13eeaa3e819fc67) |
| Replaying the same signed payment was refused | `invalid_exact_evm_nonce_already_used` ([scripts/replay-test.ts](scripts/replay-test.ts)) |
| The doorman tried to pay itself the vault's USDC: mined and reverted, balance unchanged | [revert `SignerNotAuthorized`](https://sepolia.basescan.org/tx/0x4a16684f90c45012927235970ca579342c92c12b9acfcb0b563c9560abe7d4db) |
| An AI agent knocked through the MCP server (stdio, as Claude Desktop runs it) | [payment](https://sepolia.basescan.org/tx/0x7c97df740101ddf63b9d6b96cc0100f135777678048689ddad19bca2e50ec6e6) |
| An agent knocked **as `diveshagent.eth`**: the doorman checked that the name resolves to the paying wallet and showed it as verified | [payment](https://sepolia.basescan.org/tx/0x8c7b89c672df3cdbd932149a3cc20e88865aa37e39381dbab9bec7346316dcb3) |
| **Reply:** the owner signed twice in Phantom; the doorman cancelled refund #7 and released the 0.10 USDC fee to the owner | [cancel](https://sepolia.basescan.org/tx/0x4489739ca6690e13b7a77371ab7f3ec699383150685ecd1620e3b88b7faa83e1), [release](https://sepolia.basescan.org/tx/0xcb06802419d8423448cc41e71883d26a89d8b52f9418ac217a24db5e043ddf92) |
| **Ignore:** the owner signed once; refund #3 was approved before its time lock and the sender got 0.10 USDC back | [refund](https://sepolia.basescan.org/tx/0x30b553592466d9391266d883aa7039b2012942dda886a5d7d3e63657499339ef) |

**Knock in 86 seconds** (the step-by-step demo is in [docs/DEMO.md](docs/DEMO.md)):

[![Knock in 86 seconds: click to play](docs/media/knock-film.jpg)](docs/media/knock-film.mp4)
<sub>Music: Sascha Ende, ende.app (CC BY 4.0). Sound effects: Kenney (CC0). Narration: ElevenLabs.</sub>

![ENS records for divesh.eth and the vault balance, read live by the browser](docs/img/live-panel.png)

<sub>The page knows one value, the name. Your browser reads every record from ENS and the vault balance from Base Sepolia.</sub>

![One knock on a phone: the door, the payment, the vault, the owner's answer](docs/img/mobile-story.png)

<sub>One knock on a phone, as you scroll: the sender pays, the fee is held with a refund queued, the owner replies or ignores.</sub>

## Try it

### In three minutes, no wallet needed

1. Open https://knock-x402.vercel.app and scroll. The price, endpoint, chain, token and vault on the page are read live from divesh.eth's ENS records by your browser.
2. Send an unpaid request: **See the 402** (under For agents) posts to the endpoint and shows the payment terms the doorman answers with, checked against ENS. From a terminal:
   ```sh
   curl -i -X POST https://knock-doorman.onrender.com/knock -H 'content-type: application/json' -d '{"from":"you","message":"hello"}'
   ```
   It answers `402` with the terms base64-encoded in the `payment-required` header.
3. A finished knock, as its sender sees it: [replied](https://knock-x402.vercel.app/k/aa06915f-3589-4114-949f-d005b72aac68) and [refunded](https://knock-x402.vercel.app/k/3b4e6d8b-9547-4b67-bb2e-0be3d5e32f62), each with its transactions.
4. The owner's screen for a knock still waiting: [refund #11](https://knock-x402.vercel.app/approve/8c8bf1d1-7be7-4040-95ce-d162b755bdfd). Anyone can look; only the vault owner's wallet can sign.

The doorman runs on Render's free tier, kept awake by an uptime check every 5 minutes; if it ever does sleep, the first request takes up to a minute.

### With a wallet, a terminal or an agent

- **Browser:** open https://knock-x402.vercel.app, write a message, pay 0.10 test USDC ([Circle faucet](https://faucet.circle.com), Base Sepolia). No gas needed.
- **Terminal:** `pnpm install && pnpm cli resolve divesh.eth` prints the five values read from ENS; `pnpm cli send divesh.eth "hi"` pays and knocks (needs `SENDER_KEY` with test USDC).
- **Claude or any MCP client:** the tool `knock({ name, message })`; `pnpm mcp:config` prints the Claude Desktop entry ([details](#run-it-locally)).
- **Code**, with the workspace package `@knock/sdk`:

  ```ts
  import { resolveKnock, knock } from '@knock/sdk'
  import { privateKeyToAccount } from 'viem/accounts'

  const terms = await resolveKnock('divesh.eth') // { endpoint, price, chainId, token, vault }, all from ENS
  const signer = privateKeyToAccount(process.env.SENDER_KEY as `0x${string}`)
  const { status, paymentTx } = await knock('divesh.eth', { from: 'you.eth', message: 'hi' }, signer)
  ```

  `knock` pays only if the endpoint's `402` terms equal the ENS records, so a server cannot change the price, token, chain or recipient.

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

<details>
<summary><b>Knock states</b></summary>

```mermaid
stateDiagram-v2
  [*] --> VERIFIED: facilitator verified the payment (stored, keyed by EIP-3009 nonce)
  VERIFIED --> [*]: settlement failed (row dropped, client gets 402)
  VERIFIED --> PAID: settled on chain
  PAID --> DELIVERED: refund request queued in the vault + Telegram sent
  DELIVERED --> REFUNDED: Ignore (owner signs approval)
  DELIVERED --> REPLIED: Reply (owner signs cancel + release)
```

</details>

### What resolves from ENS

| Value | Record | Standard |
|---|---|---|
| endpoint | text `agent-endpoint[x402]` | [ENSIP-26](https://docs.ens.domains/ensip/26) |
| price | text `knock.price` (token base units) | custom |
| chainId, token | data `payment-preference` (ERC-7930 entries, first EVM token wins) | [ENSIP-31](https://docs.ens.domains/ensip/31) on [ENSIP-24](https://docs.ens.domains/ensip/24) |
| vault | address for coinType `0x80000000 \| chainId` | [ENSIP-11](https://docs.ens.domains/ensip/11) |

Also on divesh.eth: `agent-context` and `agent-endpoint[web]` (ENSIP-26), `agent-registration[<ERC-8004 registry>][11850]` (ENSIP-25), and the `url` / `description` profile records. `pnpm check:literals` ([scripts/check-literals.sh](scripts/check-literals.sh)) fails if any ENS-derived value appears in client code.

### Sponsor tech

| Sponsor | Used for | Code |
|---|---|---|
| ENS | Name is the only input; ENSIP-26 endpoint, ENSIP-31 payment preference, ENSIP-11 vault address, read live via the ENSv2 Universal Resolver | [resolve.ts](packages/sdk/resolve.ts), [set-records.ts](scripts/set-records.ts) |
| ParticleCS / Bloxchain | Vault = BasicAccount from the [official Base Sepolia catalog](https://docs.bloxchain.app/introduction/supported-networks.md); DOORMAN role may only *request*; owner signs approve/cancel/release; doorman broadcasts | [vault.ts](packages/sdk/vault.ts), [approve.ts](apps/doorman/approve.ts), [check-vault.ts](scripts/check-vault.ts), [negative-test.ts](scripts/negative-test.ts) |
| x402 | `@x402/express` paywall, `@x402/fetch` payer, `@x402/evm` exact scheme (EIP-3009), [x402.org facilitator](https://x402.org/facilitator/supported) | [app.ts](apps/doorman/app.ts), [knock.ts](packages/sdk/knock.ts) |
| Uniswap (spike, not run on chain) | Sender lacks USDC → quote ETH → exact missing USDC via the [Uniswap API on Base Sepolia](https://developers.uniswap.org/docs/trading/swapping-api/supported-chains), swap, then pay | [swap.ts](packages/sdk/swap.ts), [swap-test.ts](scripts/swap-test.ts) |

## Why the money is safe

Details in [SECURITY.md](SECURITY.md).

- **The owner key never leaves the phone wallet.** The doorman builds payloads, the phone signs EIP-712 typed data, and the doorman checks the signature against the contract's digest before broadcasting.
- **The doorman key can only request and broadcast.** It can queue time-locked transfers and broadcast owner-signed payloads; it holds no approve, cancel or signing step. `pnpm check-vault` checks this and `pnpm negative-test` proved it on chain (the revert above).
- **Owner signatures expire after 5 minutes** (contract-enforced deadline) and use the signer's current nonce; a one-signature release is built against the current `txCounter`.
- **The allowlist pins the USDC contract, not the recipient**, so the owner reviews the recipient in the wallet prompt before signing.
- **One payment buys one knock.** The EIP-3009 nonce is unique in SQLite and a replay is refused before settlement. A failed settle never drops a payment: `reconcile()` checks the authorization on chain and finishes delivery after crashes or timeouts.

## For judges

**A one-minute path:** [See it work](#see-it-work) → [docs/proof.md](docs/proof.md) (every transaction) → the [owner's screen](https://knock-x402.vercel.app/approve/8c8bf1d1-7be7-4040-95ce-d162b755bdfd) → the [revert](https://sepolia.basescan.org/tx/0x4a16684f90c45012927235970ca579342c92c12b9acfcb0b563c9560abe7d4db) that shows the server cannot take the fee.

**Check it yourself, no funds or keys needed:**

```sh
pnpm install
pnpm test             # 14 checks
pnpm check:literals   # no ENS-derived value hard-coded in client code
```

```
packages/sdk test: # pass 4
packages/mcp test: # pass 1
apps/doorman test: # pass 9
OK: no ENS-derived literals in packages/ or apps/web
```

<details>
<summary><b>ENS: the agent's identity and its discovery layer</b></summary>

- **Discovery:** a client is given only a name. [resolveKnock](packages/sdk/resolve.ts) reads `agent-endpoint[x402]` ([ENSIP-26](https://docs.ens.domains/ensip/26)), `knock.price`, the new `payment-preference` data record ([ENSIP-31](https://docs.ens.domains/ensip/31) on [ENSIP-24](https://docs.ens.domains/ensip/24): chain + token as ERC-7930) and the vault's chain-specific address ([ENSIP-11](https://docs.ens.domains/ensip/11)) through the ENSv2 Universal Resolver. Nothing is hard-coded: `pnpm check:literals` fails the build if an ENS-derived value appears in client code, and the payer refuses `402` terms that differ from ENS.
- **Agent identity:** the Knock agent is ERC-8004 agent #11850, and divesh.eth carries the [ENSIP-25](https://docs.ens.domains/ensip/25) `agent-registration[<registry>][11850]` record, so registry and name vouch for each other ([identity.ts](packages/sdk/identity.ts), [register-agent.ts](scripts/register-agent.ts)). Its agent card is generated live from ENS.
- **Sender identity:** agents knock as an ENS name; the doorman shows it as verified only when the name resolves to the wallet that signed the payment (else it falls back to the payer's primary name). The owner sees `diveshagent.eth ✓` instead of `0x…`.
- **ENSv2 writes:** [register-ens.ts](scripts/register-ens.ts) registers on Sepolia ENSv2 (commit/reveal, mintable test USDC fee, per-account Permissioned Resolver); [set-records.ts](scripts/set-records.ts) uses the DNS-encoded-name setters, including `setData` for ENSIP-31.

</details>

<details>
<summary><b>Bloxchain (ParticleCS): the fee is held by a governed account</b></summary>

- Vault = BasicAccount from the official Base Sepolia catalog, created and configured from the owner's wallet by a [one-page flow](scripts/setup-vault.ts) (1 deploy + 2 EIP-712 signatures; the doorman broadcasts).
- Roles: a `DOORMAN` role may only **request** a time-locked transfer; the owner alone approves or cancels (delayed or signed) and signs one-signature releases; the doorman is the broadcaster. [`pnpm check-vault`](scripts/check-vault.ts) proves it with the SDK's `flowReadiness` plus a check across every role the doorman wallet holds.
- Every paid knock files `executeWithTimeLock` (vault → payer). **Ignore** = owner-signed approval (refund now), **Reply** = owner-signed cancel + one-signature release to the owner; the next step is always derived from the record's on-chain status.
- Rejected action: the doorman's self-payment is mined and reverts with `SignerNotAuthorized` ([tx](https://sepolia.basescan.org/tx/0x4a16684f90c45012927235970ca579342c92c12b9acfcb0b563c9560abe7d4db)).
- Our notes on the SDK and docs, sent to the Bloxchain team: [docs/FEEDBACK.md](docs/FEEDBACK.md).

</details>

| Document | What it holds |
|---|---|
| [docs/proof.md](docs/proof.md) | Every live knock and transaction, generated by `pnpm proof` |
| [SECURITY.md](SECURITY.md) | Keys, roles, signatures and what each party can do |
| [prompts/knock-spec.md](prompts/knock-spec.md) | The build spec the project was written from |
| [docs/AI_USAGE.md](docs/AI_USAGE.md) | Every file written or assisted by AI, issue by issue |
| [docs/FEEDBACK.md](docs/FEEDBACK.md) | Sponsor docs and SDK findings |
| [docs/DEMO.md](docs/DEMO.md) | Narration and walkthrough for the demo video |
| [docs/MANUAL_STEPS.md](docs/MANUAL_STEPS.md) | What the human operator did: wallets, faucets, ENS, phone |
| [docs/BLOCKERS.md](docs/BLOCKERS.md) | What failed and what we did instead |

## Run it locally

```sh
pnpm install
pnpm test                      # 14 checks, no funds needed
cp .env.example .env           # then follow docs/MANUAL_STEPS.md
pnpm cli resolve <name>.eth    # endpoint, price, chainId, token, vault from chain
pnpm doorman                   # x402 doorman on :4021
pnpm cli send <name>.eth "hi"  # resolve -> 402 -> pay -> 200
pnpm web                       # knock form, feed, /approve/<id> on :3000
pnpm mcp:config                # Claude Desktop entry for the MCP tool knock({ name, message })
```

Other scripts: `set-records`, `check-vault`, `replay-test`, `negative-test`, `swap-test`, `proof`, `deploy:render`. What each needs is in [docs/MANUAL_STEPS.md](docs/MANUAL_STEPS.md).

<details>
<summary><b>Use it from Claude Desktop (MCP)</b></summary>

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

</details>

## What's real and what isn't

**Real, nothing mocked:** ENS records on Sepolia, x402 payments settled by the public facilitator on Base Sepolia, a Bloxchain BasicAccount from the official factory configured by the owner's wallet, the ERC-8004 agent and its ENSIP-25 link, verified sender names, a mined revert for the negative test. Every one is a transaction in [docs/proof.md](docs/proof.md) or the table above.

**Not shown:** a *silent* knock's refund completing. With the factory-minimum [1-day time lock](https://docs.bloxchain.app/platform-guide/accounts/deploy.md), the queued refund only shows **Blocked** during a demo. Ignore uses the signed path, which is not time-locked.

**Limits:**

- Testnets only (Sepolia for ENS, Base Sepolia for payments and the vault); payers in the demo are classmates.
- The doorman is a single trusted service with a hot key and a SQLite file; if it is down, knocks cannot be paid or decided (funds stay safe in the vault).
- Render's free tier has no persistent disk, so the doorman restarts from a seed of the knock history (`KNOCK_SEED_B64`); knocks made after the last seed are forgotten on a restart (their payments and refunds stay on chain). An UptimeRobot check every 5 minutes keeps it awake (the scheduled GitHub Actions ping stays as a backup, but GitHub runs it rarely).
- The approve page uses the wallet the browser injects (Phantom preferred). The Telegram notice opens it inside Phantom on the phone; WalletConnect is not wired, and MetaMask mobile's in-app browser rejected our transactions in testing.
- Reply's release is built against the current `txCounter`; a refund request landing between preparing and submitting invalidates it. The owner taps Reply again: the page reads the refund's on-chain state and offers only what is left.
- Silent knocks are not auto-refunded: after the 1-day lock, the owner still approves (or ignores) them.
- The Uniswap top-up was never run on chain: it depends on a Base Sepolia ETH/USDC route existing for the API.

## Repo layout

```
apps/doorman/   Express + x402 paywall, SQLite, Telegram, Bloxchain refund requests and broadcasts
apps/web/       Next.js: the site, knock form, feed, sender page (/k/[id]), owner decision page (/approve/[id])
packages/sdk/   resolve.ts (ENS), knock.ts (x402 payer), vault.ts (Bloxchain), identity.ts (ERC-8004), swap.ts (Uniswap)
packages/cli/   knock resolve | knock send
packages/mcp/   stdio MCP server, tool knock({ name, message })
scripts/        set-records, setup-vault, check-vault, replay-test, negative-test, proof, deploy-render, check-literals
docs/           proof, demo, AI usage, sponsor feedback, manual steps, blockers, images and the film
prompts/        the build spec
```

## Built with AI

Written with Claude Code (Claude Opus 5.5) from the spec in [prompts/knock-spec.md](prompts/knock-spec.md). Every file it wrote or assisted with is listed in [docs/AI_USAGE.md](docs/AI_USAGE.md); the human operator did the wallet, faucet, ENS and phone steps in [docs/MANUAL_STEPS.md](docs/MANUAL_STEPS.md).

## License

Code and docs: [MIT](LICENSE). The film's music (Sascha Ende, CC BY 4.0) and sound effects (Kenney, CC0) keep their own licenses.
