# Manual steps: the live run

**Status (morning of Dec 6):** steps 1–4 and the website (5) are DONE and live: divesh.eth registered with all records, the vault deployed and configured from Phantom, Telegram connected, five real knocks paid into the vault, replay refused, negative test reverted, ERC-8004 agent #11850 linked by ENSIP-25. See [docs/proof.md](docs/proof.md).

**Left for you, in order (about 30 minutes):**
1. ✅ **Done Dec 6** (Reply on #7, Ignore on #3, proof refreshed). **Ignore + Reply (5 min):** open two of the Telegram knock links in Chrome with Phantom (the owner). On one tap **Reply** (sign twice), on another **Ignore** (sign once). Then tell Claude: it runs `pnpm proof`.
2. ✅ **Done Dec 6: live at https://knock-doorman.onrender.com, ENS re-pointed, keep-alive on.** **Hosting (5 min, Render free):** Railway's trial ended and Hugging Face Docker Spaces need PRO (BLOCKERS.md). Sign up at render.com with GitHub; Account Settings → API Keys → create one and add `RENDER_API_KEY=` to `.env`; **+ New → Web Service → Public Git Repository** `https://github.com/DiveshK007/knock-x402`, name `knock-doorman`, Docker, branch `main`, instance **Free**, no env vars (the first deploy fails: expected). Then Claude runs `pnpm doorman:export && pnpm deploy:render && pnpm set-records` and sets the keep-alive (`gh variable set DOORMAN_URL`).
3. **Optional, Uniswap prize (5 min):** step 9 below.
4. **Optional, a livelier public feed (10 min):** today every feed row is a bare 0.1 USDC line, because no knock has opted into showing its message. From the website with a second funded wallet, send one or two knocks with *show my message and the reply on the public feed* ticked, then Reply to them from Phantom (the feed then shows message and reply). Leave knock `8c8bf1d1…` (refund #11) pending: it is the owner-screen demo link.
5. **Optional:** Claude Desktop via MCP (step 8). `/revoke` the Telegram token in @BotFather and paste the new one into `.env` (the old one appeared in a session log).
6. **Video:** Claude re-records the cut after the Dec 6 UI overhaul (the first cut, `.video/knock-demo.mp4`, shows the old site). Then record your voice reading the narration in [docs/DEMO.md](docs/DEMO.md) while it plays (QuickTime → New Audio Recording), hand Claude the file to mix in, and upload the video (YouTube unlisted or Loom).
7. **Submit (step 10).**

The detailed steps below are kept for reference.

## 1. Fund the wallets (YOU)

`pnpm keys` already created three wallets in `.env` (keys never printed). Fund them:

| Wallet | Needs | Faucet |
|---|---|---|
| ENS owner (`pnpm keys` shows the address) | ~0.05 Sepolia ETH | https://cloud.google.com/application/web3/faucet/ethereum/sepolia or https://sepolia-faucet.pk910.de |
| Doorman | ~0.02 Base Sepolia ETH | https://portal.cdp.coinbase.com/products/faucet or https://faucets.chain.link/base-sepolia |
| Test sender | 10 Base Sepolia USDC (no ETH needed) | https://faucet.circle.com (pick Base Sepolia) |
| Your phone wallet (a plain EOA: MetaMask / Rainbow mobile, not a smart wallet) | ~0.005 Base Sepolia ETH | same Base faucet |

Also choose the ENS name (5+ characters before `.eth`), and a **recovery address**: a separate wallet you keep offline, for example a second account in your phone wallet (it can take over the vault after the 1-day lock, so it must not be any key in `.env`). Then `OWNER_ADDRESS` (phone wallet), `RECOVERY_ADDRESS` and `ENS_NAME` go into `.env`.

## 2. Register the name (ME)

```sh
pnpm register-ens   # ~2–3 min: creates your resolver, mints ENS's free test USDC for the fee, commit, wait 60 s, register
```

## 3. Create the vault from your phone (YOU tap, ME run)

```sh
pnpm setup-vault    # prints an https://….trycloudflare.com link
```

Open the link **inside your phone wallet's browser** (MetaMask → Browser; Rainbow → Browser):
1. **Deploy vault**: confirm one transaction (≈0.0001 ETH). `VAULT_ADDRESS` is written to `.env`.
2. **Configure**: sign two messages (USDC allowlist; DOORMAN role + grants). Sign both within 5 minutes; the doorman submits them.

The page says "Configured. All checks pass." `pnpm check-vault` confirms it.

## 4. Telegram (YOU, 2 minutes)

1. In Telegram, message **@BotFather** → `/newbot` → copy the token into `.env` as `TELEGRAM_BOT_TOKEN`.
2. ME: `pnpm telegram:setup`. YOU: send your bot any message when it asks. It writes `TELEGRAM_CHAT_ID` and sends a test message.

## 5. Web app on Vercel (ME)

Deployed from `apps/web` with `NEXT_PUBLIC_KNOCK_NAME=<your name>`; the URL becomes `PUBLIC_BASE_URL`.

## 6. Doorman on Railway (YOU in the dashboard, ME for ENS)

1. https://railway.app → **New Project → Deploy from GitHub repo** → `knock-x402`.
2. Build and start commands come from `railway.json` in the repo (doorman only). In the service, **Settings → Networking → Generate Domain**. Send me the domain.
3. Right-click the service → **Attach volume**, mount path `/data`.
4. **Variables → Raw Editor**: run `pnpm -s railway:env` here (it copies the variables to your clipboard without printing them) and paste.
5. ME: set `PUBLIC_DOORMAN_URL=https://<domain>` and run `pnpm set-records` (ENS now points agents at Railway). Then redeploy the service; `pnpm status` shows "doorman online".

## 7. The demo run (ME + YOU)

- ME: `pnpm cli resolve <name>`, `pnpm cli send <name> "hello"` → your phone buzzes.
- YOU: tap the Telegram link → **Ignore** (1 signature): the sender is refunded at once.
- ME: second knock. YOU: **Reply** with a message (2 signatures): the fee goes to you.
- ME: `pnpm replay-test`, `pnpm negative-test` (expect a mined revert `SignerNotAuthorized`), `pnpm proof` → `docs/proof.md` gets every tx link.
- Optional: open https://bloxchain.app → Accounts → Import → Base Sepolia → paste `VAULT_ADDRESS` (read-only) to show the refund **Blocked** and the roles.

## 8. Claude Desktop via MCP (YOU, 1 minute)

`pnpm mcp:config` prints the entry; paste it into `~/Library/Application Support/Claude/claude_desktop_config.json`, restart Claude Desktop, ask it to knock on your name.

## 9. Uniswap top-up (optional, YOU get a key)

Create a key at https://developers.uniswap.org/dashboard → `UNISWAP_API_KEY` in `.env`, give the sender a little Base Sepolia ETH. ME: `pnpm swap-test`. If no swap tx by the go/no-go time, leave the key empty and skip the Uniswap prize.

## 10. Submit (YOU)

1. The demo video: `.video/knock-demo.mp4` with your voiceover (see step 5 above), uploaded; its link goes in the submission.
2. ✅ **Bloxchain form submitted Dec 7** (Uniswap skipped: no swap ran). Submit the feedback forms with the notes in FEEDBACK.md: Bloxchain https://forms.gle/DKkTisEkeEeh7nay7 and (if Uniswap is a go) https://developers.uniswap.org/hackathon-feedback.
3. ETHGlobal: repo https://github.com/DiveshK007/knock-x402, live link, video, prizes ENS + ParticleCS (+ Uniswap), Finalist option on. Deadline 19:30 IST.
