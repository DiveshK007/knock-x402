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
