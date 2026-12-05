# Security

Testnet hackathon project. This is the threat model the code is built around, and where it stops.

## Keys

| Key | Lives in | Can do | Cannot do |
|---|---|---|---|
| Owner (vault `OWNER_ROLE`) | the owner's phone wallet only | sign approve / cancel of a refund, sign a One-signature release, configure the vault | anything without the phone |
| Doorman (`DOORMAN_KEY`, broadcaster + `DOORMAN` role) | doorman host env | request a time-locked transfer; broadcast owner-signed payloads; pay gas | approve, cancel or sign any transfer (no such step on its role; `pnpm check-vault` checks it, `pnpm negative-test` proves it on chain) |
| ENS owner (`ENS_OWNER_KEY`) | the operator's `.env`, scripts only | set the name's records | touch the vault (setup-vault refuses any hot key from `.env` as the vault's recovery) |
| Recovery (`RECOVERY_ADDRESS`) | a separate wallet the owner keeps offline | take ownership of the vault after the 1-day lock (Bloxchain's emergency path) | anything else; it is never a key in `.env` |
| Sender (`SENDER_KEY`) | CLI/MCP `.env` | sign x402 payments up to the ENS price | pay terms that differ from ENS (client refuses) |

Keys are read from `.env` (gitignored) or host env vars, never logged (error logs print only `shortMessage`/`message`, never error objects that can carry RPC URLs or the Telegram bot URL), never in the web bundle (only `NEXT_PUBLIC_*` values reach the browser; `next.config.ts` imports nothing else from the root `.env`).

## Payments (x402)

- The payer signs only if the 402 terms (network, asset, amount, payTo) equal the name's ENS records ([packages/sdk/knock.ts](packages/sdk/knock.ts)), so a malicious endpoint cannot raise the price or redirect funds.
- The request body is validated before the paywall, so an invalid knock is never charged. Single-line fields (`from`, `fromName`, `replyTo`) reject control characters, so they cannot forge lines in the owner's Telegram notice.
- Only plain EIP-3009 payments that pay exactly the price to the vault are accepted: the facilitator settles whichever authorization a payload carries (Permit2 if present) while the doorman records the EIP-3009 one, so mixed payloads are refused and the stored amount is always the ENS price.
- One payment buys one knock: the EIP-3009 nonce is a UNIQUE column. Resending a payment that already settled gets `409` from the handler, which makes the middleware cancel settlement; resending one that never settled retries settlement under the same single knock. The facilitator also rejects used authorizations (`invalid_exact_evm_nonce_already_used`).
- A failed settle call is not proof that no money moved (timeouts, `settlement_pending`), so the knock is kept hidden (status VERIFIED) and the client gets `402`. Every minute, and at boot, `reconcile()` looks for proof of payment for unsettled knocks older than the authorization's lifetime: the token's `AuthorizationUsed(from, nonce)` log inside the authorization's validity window **and** a `Transfer(from → vault, price)` in the same transaction (`authorizationState` alone is not proof: `cancelAuthorization` sets it too). Proven → paid and delivered; otherwise dropped. Logs are paged in 200-block windows (the public Base Sepolia RPC limit). Delivery is idempotent (a broadcast refund request is recovered from its saved hash), so a crash never strands a fee without a refund request or a Telegram notice.

## Vault decisions (Bloxchain)

- Refunds are queued behind a 1-day time lock and can only go out through an owner decision.
- `pnpm check-vault` checks every role the doorman wallet holds (a wallet acts with the union of its roles), and `configureVault` strips any approve/sign step from BROADCASTER_ROLE's transfer row.
- Owner meta-transactions are built by the contract (`generateUnsignedMetaTransactionFor*`), signed as EIP-712 typed data on the phone, and verified against the contract digest (`createSignedMetaTransactionWithSignature`) before the doorman broadcasts. The contract re-checks signer, permission, nonce and the 5-minute deadline.
- Prepared payloads are held server-side under a random token returned only to the preparer; the browser sends back the token and signatures, so it cannot swap in a different payload and nobody else can replace or discard the owner's preparation.
- What the owner may sign is derived from the refund record on chain (PENDING → Ignore or cancel+release; CANCELLED → release only, unless a saved release already landed; COMPLETED → already refunded), so a lost receipt or a half-finished Reply never strands the fee and a release is never offered twice.
- The allowlist pins the token contract, not the recipient (Bloxchain allowlists are per selector/target). **The wallet's typed-data prompt is the source of truth for what is signed**; the approve page's decoded view comes from the doorman and is a convenience.
- The approve page and `GET /knocks/:id` are protected only by the unguessable knock id (UUID) sent to the owner's Telegram (and returned to the sender who paid). The public feed and docs/proof.md never contain knock ids. Anyone with the link can read that knock's message; only the owner's wallet can decide it.

## Identity

- A sender's ENS name is shown as verified only if it resolves (on Sepolia, via the Universal Resolver) to the address that signed the payment; otherwise the payer's primary name is used, or nothing. The lookup is capped at 8 s so it never delays the owner's notice. Unverified `from` text is labelled as such.
- The ERC-8004 agent card (`/.well-known/agent-registration.json`) is generated from ENS on each request and lists the agent's registry entry only when the name's ENSIP-25 record confirms it.

## Public surface

- `GET /knocks` (feed) shows addresses, amounts, statuses and tx links; message and reply text only when the knock was replied to and the sender opted in (`public: true`). Covered by a test.
- CORS is `*` without credentials: there are no cookies or sessions to steal. Preflight requests get their requested headers echoed (the x402 client adds `Access-Control-Expose-Headers` as a request header on the paid retry).
- Reply text is stored and shown (if opted in); it is never sent to the sender's `replyTo`, so the doorman makes no requests to user-supplied URLs.
- The MCP tool lets an agent spend `SENDER_KEY`'s funds. Claude Desktop asks before each tool call; `MCP_MAX_PRICE` caps the price per knock and the tool pays exactly the config it checked (no second lookup). A Uniswap top-up never spends more than `SWAP_MAX_ETH` of native ETH.
- The Uniswap API key is server-side only (CLI, MCP, scripts).

## Known gaps

- A compromised doorman can file time-locked transfer requests to any recipient and spam them; none can execute without the owner, and the owner sees the recipient in the wallet prompt. It can also lie in the approve page's decoded view (see above).
- SQLite on one host; no backups, no rate limiting.
- Not audited. Bloxchain's own audit status: https://docs.bloxchain.app/security/audit-status.md

Report issues by opening a GitHub issue on this repo.
