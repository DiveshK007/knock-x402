# Manual steps (things only you can do)

Do these in order. Everything else is built and waits for these values. All commands run from the repo root.

## 1. Create `.env` and three test wallets

```sh
cp .env.example .env
# run 3 times: one each for ENS_OWNER_KEY, DOORMAN_KEY, SENDER_KEY (prints a new key and its address)
pnpm -s --filter @knock/scripts exec node --input-type=module -e "import {generatePrivateKey,privateKeyToAddress} from 'viem/accounts'; const k=generatePrivateKey(); console.log(k, privateKeyToAddress(k))"
```

Fill in `.env`: `ENS_OWNER_KEY`, `DOORMAN_KEY`, `SENDER_KEY`. Optional but recommended: `SEPOLIA_RPC_URL` and `BASE_SEPOLIA_RPC_URL` (Alchemy/Infura; public RPCs rate-limit).

## 2. Fund the wallets (faucets)

| Wallet | Needs | Faucet |
|---|---|---|
| ENS owner | Sepolia ETH (register name + set records) | https://cloud.google.com/application/web3/faucet/ethereum/sepolia |
| Doorman | Base Sepolia ETH (Bloxchain requests/broadcasts) | https://portal.cdp.coinbase.com/products/faucet |
| Sender | Base Sepolia USDC (x402 payments; no ETH needed, the facilitator pays gas) | https://faucet.circle.com (pick Base Sepolia) |

## 3. Register the ENS name (Issue 1)

1. Import `ENS_OWNER_KEY` into a browser wallet (or use an existing account and put its key in `ENS_OWNER_KEY`).
2. Register a name at https://sepolia.app.ens.domains with that account. Sepolia runs ENSv2, so the app gives the account its own resolver.
3. Set in `.env`: `ENS_NAME=<yourname>.eth`, `PUBLIC_DOORMAN_URL=http://localhost:4021` (for now; re-run after deploying), `KNOCK_PRICE=100000`, `VAULT_ADDRESS=<any plain test wallet you control>` (placeholder until the vault exists).

```sh
pnpm set-records                 # writes agent-endpoint[x402], knock.price, agent-context, payment-preference, Base Sepolia address
pnpm cli resolve <yourname>.eth  # Issue 1 acceptance: prints endpoint, price, chainId, token, vault
pnpm check:literals              # Issue 1 acceptance: no ENS-derived literals in clients
```

Open `https://sepolia.app.ens.domains/<yourname>.eth` and check the records show; paste that link into README.md (Links section).

## 4. Pay a knock over x402 (Issue 2)

Needs: steps 1–3 done, `SENDER_KEY` holding Base Sepolia USDC, `PUBLIC_DOORMAN_URL=http://localhost:4021` when you ran `pnpm set-records`.

```sh
pnpm doorman                          # terminal 1: reads its own ENS name at boot, listens on :4021
pnpm cli send <yourname>.eth "hello"  # terminal 2: resolve -> 402 -> sign -> 200; prints id + Basescan payment link
pnpm replay-test                      # pays once, then resends the same signed payment: must print "OK: replayed payment rejected"
```

Paste the Basescan payment link into `docs/proof.md`.
The no-funds checks run any time: `pnpm --filter @knock/doorman test`.

## 5. Deploy and configure the vault in the Bloxchain Platform (Issue 3)

Needs: your **phone wallet** (a regular EOA such as MetaMask or Rainbow mobile, not a smart wallet) holding Base Sepolia ETH (the deploy is ~16M gas), and the doorman address (`DOORMAN_KEY`'s address).

1. Put the phone wallet's public address in `.env` as `OWNER_ADDRESS`.
2. Open https://bloxchain.app on the phone (or connect the phone wallet via WalletConnect), network **Base Sepolia**.
3. **Accounts → Deploy account**:
   - Owner: the phone wallet (connected). Broadcaster: the **doorman address**. Recovery: any other address you control (not the owner).
   - Time-lock: **1 Day**. Leave Advanced alone. Deploy and confirm.
4. **On-chain access → Roles → Create role** `DOORMAN`, max wallets 1; **Signers → Add signer**: the doorman address into `DOORMAN`.
5. **Policies → Actions → `ERC20_TRANSFER` → Manage permissions**:
   - **Delayed release**: Request = `DOORMAN`; Approve = Owner; Cancel = Owner.
   - **Signed approval**: Approve = Owner, Cancel = Owner (sign); Execute = Broadcaster.
   - **One signature**: Request-and-approve = Owner (sign); Execute = Broadcaster.
   - `DOORMAN` gets **only** Request. Nothing else.
6. **Policies → Gates → Needs attention**: grant every gate listed for `DOORMAN`, Owner and Broadcaster → **Update gates**.
7. **Policies → Allowlists → Allowed contracts** for `ERC20_TRANSFER`: add USDC `0x036CbD53842c5426634e7929541eC2318f3dCF7e`.
8. Put the account address in `.env` as `VAULT_ADDRESS`, then:

```sh
pnpm set-records    # ENS Base Sepolia address record -> the vault (doorman payTo follows ENS)
pnpm check-vault    # Issue 3 acceptance: must print "OK: ..."; otherwise it lists exactly what is missing
pnpm cli resolve <yourname>.eth   # vault line now shows the Bloxchain account
```

Each config change is signed on the phone and submitted by a broadcaster. If the Platform asks for a broadcaster to submit, use its own submit flow with your phone wallet paying gas, or fund the doorman and let it submit.

## 6. Telegram bot, then a knock that lands in the vault (Issue 4)

1. In Telegram, message **@BotFather** → `/newbot` → copy the token into `TELEGRAM_BOT_TOKEN`.
2. Send any message to your new bot, then open `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy `message.chat.id` into `TELEGRAM_CHAT_ID`.
3. Set `PUBLIC_BASE_URL` to where the web app runs (`http://localhost:3000` locally; the Vercel URL after Issue 7). Telegram only shows a button for `https://` links; the link is always in the text.
4. Fund the **doorman** with Base Sepolia ETH (it pays gas for refund requests and broadcasts).

```sh
pnpm doorman                          # logs "doorman for <name>" with the vault as payTo
pnpm cli send <yourname>.eth "hello"  # USDC lands in the vault; doorman files the delayed refund; phone buzzes
pnpm proof                            # writes docs/proof.md with the payment and refund-request tx links
```

Check in https://bloxchain.app → your account → **Approvals**: the refund shows **Blocked** (time lock running).

## 7. Rejected action (Issue 5)

Needs: vault configured (step 5), at least one knock paid into it (step 6), doorman funded with Base Sepolia ETH.

```sh
pnpm negative-test   # doorman signs + broadcasts a One-signature transfer of the vault's USDC to itself
pnpm proof           # adds the reverted tx to docs/proof.md
```

Expected: `reverted: https://sepolia.basescan.org/tx/0x… (NoPermission)` and an unchanged vault balance. Paste the hash into README "Proof" if you want it above the fold (it is already in docs/proof.md).

## 8. Approve from your phone (Issue 6)

Needs: a DELIVERED knock (step 6), the web app reachable from the phone (deploy in step 9, or run `pnpm --filter @knock/web dev` and use your LAN IP), `NEXT_PUBLIC_KNOCK_NAME=<yourname>.eth`.

1. Tap the link in the Telegram message, or open `<PUBLIC_BASE_URL>/approve/<id>` **inside your wallet app's browser** (MetaMask / Rainbow / Coinbase Wallet → Browser). The page uses the wallet the browser injects; WalletConnect is not wired.
2. **Ignore** → 1 signature → the refund executes now (signed path is not time-locked). Check the sender's USDC went up.
3. On a second knock: type a reply → **Reply** → 2 signatures (cancel refund, release fee to you) → status REPLIED.
4. Expired signature check: tap **Ignore** or **Reply**, wait more than 5 minutes before signing in the wallet, then sign. The broadcast is refused by the contract (deadline passed) and the page shows the error. Tap again to get fresh payloads.
5. `pnpm proof` to record the owner action txs.

## 9. Deploy doorman and web, then test with a classmate (Issue 7)

**Doorman (Railway; Render works the same way)** — new project from this GitHub repo:
- Build command: `pnpm install --frozen-lockfile` · Start command: `pnpm --filter @knock/doorman start`
- Add a **volume** mounted at `/data` and set `DB_PATH=/data/knock.sqlite` (otherwise knocks vanish on redeploy).
- Variables: `ENS_NAME`, `DOORMAN_KEY`, `VAULT_ADDRESS`, `FACILITATOR_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `PUBLIC_BASE_URL` (the Vercel URL below), `SEPOLIA_RPC_URL`, `BASE_SEPOLIA_RPC_URL`. Railway sets `PORT`.
- Copy the public doorman URL into `.env` as `PUBLIC_DOORMAN_URL`, then `pnpm set-records` so ENS points agents at it. Check: `pnpm cli resolve <yourname>.eth` shows the new endpoint.

**Web (Vercel)**:

```sh
cd apps/web
vercel link                                   # create the project; root directory: apps/web
vercel env add NEXT_PUBLIC_KNOCK_NAME production   # <yourname>.eth
vercel env add NEXT_PUBLIC_SEPOLIA_RPC_URL production   # optional
vercel deploy --prod
```

Set `PUBLIC_BASE_URL` (doorman variables) to the Vercel URL so Telegram links open the approve page. Then send the live link to a classmate: they need only test USDC from https://faucet.circle.com (Base Sepolia) and a browser wallet.

## 10. Claude Desktop knocks via MCP (Issue 8)

```sh
pnpm mcp:config     # prints the "mcpServers" entry with this machine's absolute paths
```

Paste it into `~/Library/Application Support/Claude/claude_desktop_config.json` (merge with any existing `mcpServers`), restart Claude Desktop, and ask: *"Knock on <yourname>.eth with the message: hello from Claude"*. It pays from `SENDER_KEY` (read from the repo `.env`); set `MCP_MAX_PRICE` to cap what an agent may spend per knock. Phone should buzz; approve with Ignore/Reply.

Fresh-machine check: clone, `pnpm install`, copy only `SENDER_KEY` (and RPCs) into `.env`, run `pnpm cli resolve <yourname>.eth` and the MCP entry above.

## 11. Uniswap spike (Issue 9, go/no-go)

1. Create an API key at https://developers.uniswap.org/dashboard → `UNISWAP_API_KEY` in `.env` (never in the web app).
2. Give `SENDER_KEY` a little Base Sepolia ETH (step 2 faucet).

```sh
pnpm swap-test        # quote ETH -> exactly knock.price of the ENS token, swap, prints quote id + swap tx
pnpm proof            # adds it to docs/proof.md
```

With the key set, `pnpm cli send` and the MCP tool also top up automatically when the sender's USDC is short.
**Go/no-go (spec):** if no real swap tx by the deadline (e.g. the API finds no Base Sepolia route), remove `UNISWAP_API_KEY`, leave `swap.ts` unused, and submit ENS + ParticleCS only. Note the outcome in FEEDBACK.md and BLOCKERS.md.

## 12. Submit (Issue 10)

1. `pnpm proof` one last time; check every link in docs/proof.md opens.
2. Put the live web URL and the ENS app link (`https://sepolia.app.ens.domains/<yourname>.eth`) at the top of README.md (replace "added after deploy").
3. Record the demo (script in prompts/knock-spec.md, 2–4 min, real voice, 720p+, no speed-up).
4. Submit both feedback forms, using the notes in FEEDBACK.md: Bloxchain https://forms.gle/DKkTisEkeEeh7nay7 and (if Uniswap is a go) https://developers.uniswap.org/hackathon-feedback. Note the dates you submitted them in FEEDBACK.md.
5. ETHGlobal: public repo, live link, video, prizes ENS + ParticleCS (+ Uniswap if go), Finalist option on. Deadline 19:30 IST.
