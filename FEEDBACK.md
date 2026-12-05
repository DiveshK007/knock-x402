# Feedback

Notes on sponsor tools and docs (VERIFY results that differed from the spec, bugs, friction).

## VERIFY results (Issue 1–2), checked 2026-12-05

- **x402 packages.** The unscoped `x402-express` / `x402-fetch` / `x402-axios` packages are the legacy v1 line (last release 1.2.x, Apr–May 2026). The current packages are the scoped v2 line: `@x402/core`, `@x402/express`, `@x402/fetch`, `@x402/evm` (2.33.0, Dec 2026, repo moved to github.com/x402-foundation/x402). v2 uses CAIP-2 network ids (`eip155:84532`), not `base-sepolia`.
- **Facilitator.** `https://x402.org/facilitator` is the public testnet facilitator; `GET /supported` lists x402 v2 `exact` on `eip155:84532`.
- **USDC on Base Sepolia.** `0x036CbD53842c5426634e7929541eC2318f3dCF7e` (Circle docs; also x402's default asset for `eip155:84532`).
- **ENSIP-26.** Key format `agent-endpoint[<protocol>]` confirmed. `x402` is not in the protocol table (mcp, a2a, web) but the ENSIP allows extra protocol values. ENSIP-26 also names `agent-context` as the entry point, so set-records writes it too.
- **ENSIP-31 differs from the spec's assumption.** It is not a text record: it is an ENSIP-24 *data* record, key `payment-preference`, whose value is concatenated ERC-7930 interoperable addresses (USDC on Base Sepolia = `0x0001 0000 03 014a34 14 <usdc>`). viem 2.58 has no data-record helper, so the SDK calls the Universal Resolver's `resolveWithGateways` with `data(bytes32,string)` calldata.
- **ENSIP-11.** coinType = `0x80000000 | chainId` (Base Sepolia → 2147568180); viem's `toCoinType` implements it.
- **ENSv2 on Sepolia.** Sepolia runs ENSv2: each account has its own Permissioned Resolver, and setters take the DNS-encoded name (`setText(bytes,string,string)`, `setAddress(bytes,uint256,bytes)`, `setData(bytes,string,bytes)`) instead of a namehash. Name ownership alone does not grant resolver roles. Reads are unchanged through the Universal Resolver (viem >= 2.35).
