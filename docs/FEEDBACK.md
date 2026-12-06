# Feedback

Notes on sponsor tools and docs: VERIFY results that differed from the spec, bugs, friction. These are the notes for the Bloxchain and Uniswap feedback forms (forms are submitted by the team: see MANUAL_STEPS step 12; record the submission date here).

## For the Bloxchain form (summary)

Submitted Dec 7, 2026 (about 01:20 IST): Base Sepolia vault, @bloxchain/sdk 2.0.2 and @bloxchain/contracts 2.0.0, setup "multiple actors sharing one governed Account", developer experience 4 of 5, friction and wish as below.

- Worked well: `flowReadiness()` answers "is this flow open?" in one call and names every gap; `txIdFromReceipt` and `waitForTransactionAndAssertInner` make outcomes explicit; the official address catalog in `@bloxchain/contracts` removed every hard-coded address; `simulationMode: 'skip'` made it possible to put a real revert on chain for the demo.
- Friction: the guard-controller page shows `extractTxIdFromReceipt` (not exported in 2.0.2) and omits `approveTimeLockExecutionWithMetaTx` / `cancelTimeLockExecutionWithMetaTx`; the meta-transactions page recommends `signMessage({ raw })`, which contradicts SDK core patterns (EIP-191 prefix breaks recovery); two meta-txs from one signer need the integrator to set `nonce + 1` by hand.
- Wish: a helper that returns EIP-712 typed data for a remote signer and accepts the signature back, since that is the natural phone-approval flow.

## For the Uniswap form (summary)

- Testnet support through the API on Base Sepolia is clearly documented; the OpenAPI spec at `/v1/api.json` made the request/response shapes easy to check.
- A key is required even for testnet quotes; outcome of the keyed Base Sepolia quote: see Issue 9 notes below once run.

## VERIFY results (Issue 1–2), checked 2026-12-05

- **x402 packages.** The unscoped `x402-express` / `x402-fetch` / `x402-axios` packages are the legacy v1 line (last release 1.2.x, Apr–May 2026). The current packages are the scoped v2 line: `@x402/core`, `@x402/express`, `@x402/fetch`, `@x402/evm` (2.33.0, Dec 2026, repo moved to github.com/x402-foundation/x402). v2 uses CAIP-2 network ids (`eip155:84532`), not `base-sepolia`.
- **Facilitator.** `https://x402.org/facilitator` is the public testnet facilitator; `GET /supported` lists x402 v2 `exact` on `eip155:84532`.
- **USDC on Base Sepolia.** `0x036CbD53842c5426634e7929541eC2318f3dCF7e` (Circle docs; also x402's default asset for `eip155:84532`).
- **ENSIP-26.** Key format `agent-endpoint[<protocol>]` confirmed. `x402` is not in the protocol table (mcp, a2a, web) but the ENSIP allows extra protocol values. ENSIP-26 also names `agent-context` as the entry point, so set-records writes it too.
- **ENSIP-31 differs from the spec's assumption.** It is not a text record: it is an ENSIP-24 *data* record, key `payment-preference`, whose value is concatenated ERC-7930 interoperable addresses (USDC on Base Sepolia = `0x0001 0000 03 014a34 14 <usdc>`). viem 2.58 has no data-record helper, so the SDK calls the Universal Resolver's `resolveWithGateways` with `data(bytes32,string)` calldata.
- **ENSIP-11.** coinType = `0x80000000 | chainId` (Base Sepolia → 2147568180); viem's `toCoinType` implements it.
- **ENSv2 on Sepolia.** Sepolia runs ENSv2: each account has its own Permissioned Resolver, and setters take the DNS-encoded name (`setText(bytes,string,string)`, `setAddress(bytes,uint256,bytes)`, `setData(bytes,string,bytes)`) instead of a namehash. Name ownership alone does not grant resolver roles. Reads are unchanged through the Universal Resolver (viem >= 2.35).

## Bloxchain VERIFY results (Issues 3–6), checked 2026-12-05

- **Packages.** `@bloxchain/sdk` 2.0.2 and `@bloxchain/contracts` 2.0.0. Base Sepolia (84532) is an official catalog network; `official-deployed-addresses.json` resolves BasicFactory and the definition contracts there, and they have code on chain.
- **Delayed request call.** `GuardController.executeWithTimeLock(target, value, selector, params, gasLimit, operationType, { from })`; the ledger id comes from `txIdFromReceipt(receipt, { address })`. The guard-controller page still shows `extractTxIdFromReceipt`, which the 2.0.2 SDK does not export.
- **Signed approve / cancel of an existing request** go through `approveTimeLockExecutionWithMetaTx` / `cancelTimeLockExecutionWithMetaTx` with handler selectors `APPROVE_TIMELOCK_EXECUTION_META_SELECTOR` / `CANCEL_TIMELOCK_EXECUTION_META_SELECTOR`. These wrappers are in the SDK types but not in the guard-controller docs page.
- **Doc inconsistency on signing.** The meta-transactions page recommends `signMessage({ message: { raw: digest } })`, which in viem adds the EIP-191 prefix; SDK core patterns says never to do that and to use `signMetaTransactionWithWallet` (EIP-712 typed data). We follow core patterns: the doorman builds the typed data with `buildTypedData`, the phone signs it with `eth_signTypedData_v4`, and `createSignedMetaTransactionWithSignature` verifies the signer before broadcast.
- **Gates.** A step needs a grant on the execution selector *and* on the handler selector. `flowReadiness()` (SDK) is the one-call probe for the execution-selector side; we use it in `pnpm check-vault`.
- **Two owner signatures in one action (Reply = cancel + release)** need consecutive nonces from the same signer and in-order submission; `createMetaTxParams` reads the current nonce only, so the second payload's nonce is set to `nonce + 1` by us.

## Uniswap VERIFY results (Issue 9), checked 2026-12-05

- **Testnet support.** The Uniswap API supported-chains page lists Base Sepolia (84532), Ethereum Sepolia and Unichain Sepolia as API-accessible testnets (only Sepolia and Unichain Sepolia are in the web app). UniswapX is not available on testnets, so routing is CLASSIC.
- **Auth.** `POST https://trade-api.gateway.uniswap.org/v1/quote` without `x-api-key` returns `401 Unauthorized` ("Unauthenticated api key or session"), so a dashboard key is required even for testnet quotes.
- **Flow used.** Native ETH as `tokenIn` (`0x000…0`) with `EXACT_OUTPUT` = the missing token amount: no approval and no Permit2 signature; the quote response's `swapTransaction` is used directly when present, otherwise `/swap` with `{ quote }`.
- Whether a Base Sepolia ETH→USDC route has liquidity is not known until a keyed quote runs (see MANUAL_STEPS step 11).

## Found while running on forks and in review (2026-12-05/06)

- **Base Sepolia public RPC** (`sepolia.base.org`) caps `eth_getLogs` at 200 blocks; anything that scans logs must page.
- **x402**: when a payload carries `permit2Authorization`, the facilitator routes on it and never looks at a sibling `authorization`. Resource servers that read payer/amount from the EIP-3009 fields must reject mixed payloads. `@x402/fetch` also adds `Access-Control-Expose-Headers` as a *request* header on the paid retry, so browser clients trigger a CORS preflight that servers must allow.
- **EIP-3009 / USDC**: `authorizationState(from, nonce) == true` does not mean paid (`cancelAuthorization` sets it too); proof of payment needs the `AuthorizationUsed` event plus the `Transfer`.
- **Bloxchain**: the deploy-time RECOVERY address can take ownership after the time lock and only recovery can cancel that, so tooling should never default it to a hot key. `hasActionPermission` is the union over a wallet's roles, so a doorman-style key that is also the broadcaster must be checked across all its roles. One signer's second meta-tx in a batch needs `nonce + 1` and a digest we recompute ourselves (`generateUnsignedMetaTransactionForNew` overwrites the nonce with the current one).
- **ENS Sepolia v2**: the registrar charges a mintable test USDC (0x240b…); the docs list two other test tokens that the chain rejects.

## Live run notes (Dec 6, 2026)

- **ENS (agents):** ENSIP-25 + ERC-8004 fit together cleanly: the IdentityRegistry is deployed at the same address on Sepolia and Base Sepolia (`0x8004A818…BD9e`), `register(agentURI)` returns the agentId from the `Registered` event, and the ENSIP-25 key is just `agent-registration[<ERC-7930 registry>][<id>]`, the same ERC-7930 encoding ENSIP-31 uses, so one encoder covers both. A small official helper for "verify name ↔ agent" would save every integrator from re-deriving the key.
- **ENSv2 registration:** works end to end from a script (commit/reveal with the mintable test USDC); a second name for an agent wallet (`diveshagent.eth`) reused the same owner resolver, which made per-agent identities cheap.
- **Wallets:** MetaMask mobile's in-app browser refused `eth_sendTransaction` from our page with "Invalid parameters: must provide an Ethereum address" even after re-requesting accounts on the target network; Phantom (desktop extension, Testnet Mode, Base Sepolia) handled the 16.7M-gas Bloxchain deploy and the EIP-712 config signatures without issues. Phantom's `phantom.com/ul/browse/<url>` deeplink is a good way to open approval pages from Telegram straight into a wallet.
- **Bloxchain:** the deploy needs a plain EOA with balance >= 16.7M gas × maxFee; on Base Sepolia that is ~0.0002 ETH, so faucets that give 0.0001 ETH per claim are not enough for one deploy.
