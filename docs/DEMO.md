# Demo script (~3 minutes, real voice, 720p+, no speed-up)

Have open: the website https://knock-x402.vercel.app, a terminal in the repo, Telegram on your phone, Chrome with Phantom (the vault owner), and https://bloxchain.app with the vault imported (Accounts → Import → Base Sepolia → `VAULT_ADDRESS`, read-only).

| Time | Show | Do | Say |
|---|---|---|---|
| 0:00 | Website hero | Scroll the door | "Agents will DM you for free. Knock makes them pay, and makes ignoring them free." |
| 0:15 | ENS app: divesh.eth records | Point at `agent-endpoint[x402]`, `knock.price`, `payment-preference`, the Base address | "An agent only knows my name. The endpoint, the price, the chain, the token and the vault are all ENS records." |
| 0:30 | Terminal | `pnpm cli resolve divesh.eth` | "Read live from ENS. Nothing is hard-coded." |
| 0:40 | Terminal | `pnpm cli send divesh.eth "hello from an agent"` | "It gets a 402, signs a 10-cent USDC payment, no gas. Paid." |
| 0:55 | Phone | Telegram buzzes; open the message | "My phone buzzes: who, what, and a refund already queued." |
| 1:05 | Bloxchain Platform → Approvals | The refund shows **Blocked** | "The fee sits in a governed account. The refund to the sender is queued behind a one-day lock." |
| 1:20 | Approve page (Telegram link, Phantom) | **Reply**: type a reply, sign twice | "I reply, I keep the fee." Show the cancel + release txs on Basescan. |
| 1:50 | Second knock → approve page | **Ignore**: sign once | "I ignore it, and the sender is refunded instantly." Show the refund tx and the sender's balance. |
| 2:10 | Terminal | `pnpm negative-test` | "The doorman can't pay itself. The contract says no." Red revert: `SignerNotAuthorized`. |
| 2:25 | Terminal | `pnpm mcp:knock divesh.eth "hi from Claude"` (or Claude Desktop) | "Any agent can knock, here through MCP." |
| 2:40 | Website: live ENS panel + agent card | `/.well-known/agent-registration.json` | "The agent itself is on-chain: ERC-8004 agent 11850, linked to divesh.eth with ENSIP-25. Agents can knock as their ENS name, and it's verified against the wallet that paid." |
| 2:55 | Website | Knock form | "Knock on my name right now." |

Tips: record the terminal at a large font size; keep Basescan tabs pre-opened; if a step is slow, keep talking: do not speed up the video.
