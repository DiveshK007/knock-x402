# KNOCK — Claude Code build spec
Commit this file to `prompts/knock-spec.md` in the first commit (ETHGlobal requires spec/prompt files in the repo).
Master plan: knock-master-plan.md. Deadline: submit Sun 6 Dec 2026, 7:30 PM IST (hard cutoff 10:30 PM IST).

## How to work (instructions for Claude Code)
- Work one issue at a time, in order. Don't start the next issue until the current one's ACCEPTANCE checks pass.
- Commit after every passing check, with small, descriptive messages. Never one big commit (ETHGlobal checks history).
- After each issue, append a line to AI_USAGE.md: the files you wrote or assisted with.
- Never hard-code ENS-derived values (endpoint, price, vault address, chain, token) in clients. Everything is resolved live.
- Never put a private key in code, logs, the frontend or git. Use `.env` (gitignored) and keep `.env.example` updated.
- Where a package name, ABI, endpoint or record key is marked VERIFY, check the official docs before coding it, and note what you found in FEEDBACK.md if it differed.
- If a step fails twice, stop and report: what you tried, the exact error, and the fallback in this spec.

## Stack
- TypeScript everywhere, pnpm workspaces, Node 20+.
- viem for chain reads/writes. Express for the doorman. SQLite (better-sqlite3). Next.js (App Router) + Tailwind for web. grammY for Telegram.
- x402: official x402 packages (VERIFY current names, e.g. x402-express middleware and x402-fetch/x402-axios client) with the public testnet facilitator on Base Sepolia.
- Bloxchain: latest public `@bloxchain/sdk` and `@bloxchain/contracts` with the official deployed addresses (required by the prize). Docs: https://docs.bloxchain.app (MCP: https://docs.bloxchain.app/~gitbook/mcp).
- MCP: @modelcontextprotocol/sdk (stdio server).

## Chains and constants
- ENS: Ethereum Sepolia (chainId 11155111).
- Payments, vault, optional swap: Base Sepolia (chainId 84532). USDC on Base Sepolia: VERIFY address from Circle docs.
- Bloxchain vault time lock: 1 day (factory minimum). Meta-tx deadline: 5 minutes.

## Repo layout
```
knock/
  apps/doorman/   express + x402, sqlite, telegram, bloxchain client
  apps/web/       knock form, public feed, /approve/:id
  packages/sdk/   resolve.ts (resolveKnock), knock.ts, swap.ts (optional)
  packages/cli/   packages/mcp/
  scripts/        register-ens.ts, set-records.ts, set-roles.ts (if not done in Platform UI)
  prompts/  AI_USAGE.md  FEEDBACK.md  SECURITY.md  README.md  .env.example
```

## .env.example
```
SEPOLIA_RPC_URL=
BASE_SEPOLIA_RPC_URL=
ENS_NAME=                 # used ONLY by scripts that set records, never by clients
ENS_OWNER_KEY=            # scripts only
DOORMAN_KEY=              # doorman: Bloxchain requester + broadcaster
VAULT_ADDRESS=            # doorman only; clients read it from ENS
USDC_BASE_SEPOLIA=
FACILITATOR_URL=
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
PUBLIC_BASE_URL=          # where /approve/:id lives
SENDER_KEY=               # CLI/MCP test sender only
```

---

## ISSUE 0 — Scaffold (Sat 19:00–19:30)
Create the monorepo, `.gitignore` (incl. .env, *.sqlite), `.env.example`, empty AI_USAGE.md, FEEDBACK.md, SECURITY.md, README.md stub, and this spec in `prompts/`.
ACCEPTANCE
- [ ] `pnpm install` and `pnpm -r build` succeed.
- [ ] `git log` shows the scaffold commit; `.env` is ignored.

## ISSUE 1 — ENS name and records (Sat 19:30–20:00)
Script `scripts/set-records.ts` sets on the Sepolia name:
- `agent-endpoint[x402]` (ENSIP-26; VERIFY exact key) = `${PUBLIC_DOORMAN_URL}/knock`
- text `knock.price` = price in USDC base units (e.g. `100000` = 0.10 USDC)
- ENSIP-31 payment preference (VERIFY record format) = Base Sepolia + USDC
- Base-chain address record (ENSIP-11 coin type for Base Sepolia — VERIFY) = vault address (placeholder until Issue 3, then re-run)
`packages/sdk/resolve.ts`: `resolveKnock(name)` -> `{ endpoint, price, chainId, token, vault }`, read live via viem ENS on Sepolia.
ACCEPTANCE
- [ ] `pnpm cli resolve <name>` prints all five values from chain.
- [ ] grep shows no ENS-derived literal in packages/sdk, cli, mcp, web.
- [ ] Name resolves in the ENS app on Sepolia (save the link for the README).

## ISSUE 2 — x402 doorman + paying CLI (Sat 20:00–21:00) — GATE 21:00
`apps/doorman`: `POST /knock` behind x402 middleware. Requirements come from the ENS-resolved config (doorman reads its own name at boot): network Base Sepolia, asset USDC, amount = knock.price, payTo = plain test wallet for now.
Body: `{ from, fromName?, message (<=1000 chars), replyTo? }`. On success: store in SQLite (`knocks`: id, sender, message, amount, paymentTx, status, refundTxId, createdAt), return `{ id, status:'PAID' }`.
`packages/cli`: `knock send <name> "<msg>"` -> resolveKnock -> request -> 402 -> pay via x402 client -> retry -> print id + payment tx.
ACCEPTANCE
- [ ] Unpaid request returns HTTP 402 with payment requirements.
- [ ] Paid request returns 200; payment tx visible on Base Sepolia explorer.
- [ ] Replaying the same payment is rejected.
FALLBACK if no facilitator works on Base Sepolia by 21:00: client sends a USDC transfer itself and passes the tx hash; doorman verifies the Transfer log (to, amount, unused hash) on-chain. Note it in README and FEEDBACK.md.

## ISSUE 3 — Bloxchain vault (Sat 21:00–22:30)
Deploy a governed Account on Base Sepolia (Platform UI preferred: https://docs.bloxchain.app/platform-guide/accounts/deploy.md). Owner = Divesh's phone wallet. Time lock = 1 day.
Roles/permissions on the USDC transfer action (VERIFY in https://docs.bloxchain.app/guides/roles-and-permissions.md):
- Request (delayed path): DOORMAN role.
- Approval and Cancel (delayed + signed paths): OWNER only.
- Doorman is also a broadcaster (submits owner-signed meta-txs).
- Allowlist: USDC contract as target.
Update ENS vault address record and doorman payTo = vault.
ACCEPTANCE
- [ ] Vault address shows on Basescan; roles visible in the Platform.
- [ ] `pnpm cli resolve <name>` now shows the vault address from ENS.
FALLBACK (decide by 23:59): owner-only account; doorman logs knocks off-chain; owner signs every refund/release; rejected tx = non-owner tries to transfer.

## ISSUE 4 — Knock lands in vault + delayed refund + Telegram (Sat 22:30–23:59) — GATE 23:59
On a paid knock: doorman files a delayed refund request (vault -> sender, amount) via the SDK's time-lock request (`executeWithTimeLock`/guard controller — VERIFY call in https://docs.bloxchain.app/get-started/sdk-first-governed-action.md), stores refundTxId, status DELIVERED, and sends Telegram: sender, message, amount, "Refund queued, approvable in 23h 59m", button link `${PUBLIC_BASE_URL}/approve/<id>`.
ACCEPTANCE
- [ ] One CLI knock: USDC in vault, refund request shows "Blocked" in the Bloxchain Platform, phone buzzes.
- [ ] Tx links saved to `docs/proof.md`.

## ISSUE 5 — Rejected action (Sat 00:00–01:00)
`scripts/negative-test.ts`: doorman attempts a One-signature (requestAndApprove meta-tx) transfer of vault USDC to its own address. Expect revert (doorman not permitted at Approval).
ACCEPTANCE
- [ ] Reverted tx on Basescan; hash in docs/proof.md and README.
- [ ] Vault balance unchanged.

## ISSUE 6 — Owner phone approval page (Sun 06:00–08:30)
`apps/web/app/approve/[id]`: shows the decoded request (to, amount, sender, message). Connect owner wallet (WalletConnect/injected). Two buttons:
- Ignore: owner signs approval meta-tx for the pending refund (executes immediately; signed path isn't time-locked).
- Reply: textarea -> owner signs cancel of the refund + One-signature release (vault -> owner). Reply text is sent to the sender's replyTo (or stored and shown on the feed).
Doorman endpoint receives signatures and broadcasts. Before signing, read txCounter; deadline = now + 5 min.
ACCEPTANCE
- [ ] Ignore -> refund tx executes; sender balance up.
- [ ] Reply -> refund cancelled + release tx executes; status REPLIED.
- [ ] Expired signature (>5 min) is rejected.
- [ ] Owner key never leaves the phone wallet.

## ISSUE 7 — Web knock form + public feed + deploy (Sun 08:30–10:00)
Home: "Knock on <name>" — resolves ENS live, browser wallet pays x402. Feed: knocks (sender short addr, time, status, explorer links; message text hidden unless replied and opt-in). Faucet links (Base Sepolia ETH, Circle USDC). Deploy doorman (Railway/Render) and web (Vercel).
ACCEPTANCE
- [ ] A classmate on another device completes a knock with no help in under 2 minutes.
- [ ] Live URL works; 10:00 message to classmates sent.

## ISSUE 8 — MCP server (Sun 10:00–11:00, hard 1h) — GATE 11:00
`packages/mcp`: stdio server, tool `knock({ name, message })` using packages/sdk with SENDER_KEY. Add Claude Desktop config snippet to README.
ACCEPTANCE
- [ ] Claude Desktop knocks the name; phone buzzes.
- [ ] Full loop (resolve, pay, deliver, Reply/Ignore) works from a fresh machine.

## ISSUE 9 — Uniswap spike (Sun 11:00–12:00) — GO/NO-GO 12:00
`packages/sdk/swap.ts`: if sender lacks USDC, Uniswap API quote WETH->USDC on Base Sepolia (VERIFY testnet support), swap, then pay. Log quote ID + swap tx.
ACCEPTANCE: one real swap tx. If not by 12:00, delete the branch and submit ENS + ParticleCS only.

## ISSUE 10 — Docs (Sun 12:00–14:00) — FREEZE 14:00
README: 4-line pitch, live link, architecture diagram (mermaid), state machine, sponsor table, docs/proof.md links, "what's real / not shown" (silence refund shown blocked; 1-day lock), security model (owner phone key, doorman request+broadcast only, 5-min deadlines, txCounter, recipient not policy-bound so owner reviews), honest limits (testnet, classmates as payers).
FEEDBACK.md (Bloxchain; + Uniswap if used) and submit both feedback forms (Bloxchain: https://forms.gle/DKkTisEkeEeh7nay7; Uniswap: https://developers.uniswap.org/hackathon-feedback).
SECURITY.md. AI_USAGE.md complete.
ACCEPTANCE: every README claim has a link; no profit or user-count claims.

## Demo script (~3:10, real voice, 720p+, no speed-up)
| Time | Show | Say |
|---|---|---|
| 0:00 | Title | "Agents will DM you for free. Knock makes them pay, and makes ignoring them free." |
| 0:20 | CLI: resolve name, 402, pay; phone buzzes | "The agent only knows my name. Everything else comes from ENS." |
| 0:55 | Bloxchain Platform: refund "Blocked" | "The fee is held in a governed account, with a refund already queued." |
| 1:15 | Phone: Reply, sign; explorer: cancel + release | "I reply, I keep the fee." |
| 1:45 | Second knock, Ignore; refund tx | "I ignore it, the sender gets refunded instantly." |
| 2:10 | negative-test: red revert | "The doorman can't pay itself. The contract says no." |
| 2:30 | Claude Desktop knocks via MCP; ENS records | "Any agent can knock. Nothing is hard-coded." |
| 2:55 | Live link | "Knock on my name right now." |

## Submission checklist
- [ ] Public repo, steady commits, prompts/ + AI_USAGE.md
- [ ] Live link, video 2–4 min, docs/proof.md with all tx links
- [ ] Prizes selected: ENS, ParticleCS (+ Uniswap if go); Finalist option on
- [ ] Both feedback forms submitted and noted
- [ ] Submit by 19:30 IST
