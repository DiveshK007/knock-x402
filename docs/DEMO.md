# Demo video (2:50, 1080p30, no speed-up)

Recorded on 6 Dec 2026 against the live site (https://knock-x402.vercel.app), the hosted doorman and the testnets; the
website takes were re-recorded that evening after the redesign. Every take is real: the CLI and MCP knocks were paid on camera (knocks `8c8bf1d1…`, refund #11, and `399a236a…`), and the
negative test ran on camera (revert tx `0x2932416c…`). The Reply and Ignore were signed by the owner in Phantom earlier that day; the
video shows their status pages and their transactions on Blockscout. The browser knock (refund #13) was sent from a
second wallet in Phantom and replied to from the owner's screen. All of them are in [proof.md](proof.md).

Captions are burned in, so the video works muted. The narration below is timed to the cut: read it in your own voice
while the video plays (ETHGlobal has rejected AI voiceovers before), at an easy pace. A line that runs a little long is fine.

| Time | On screen | Narration |
|---|---|---|
| 0:00 | Title card | "This is Knock." |
| 0:04 | Website hero, live numbers | "Agents will DM you for free. Knock makes them pay to reach your ENS name, and makes ignoring them free." |
| 0:10 | Story 1/3 | "To knock on divesh.eth, a sender pays point one USDC over x402: one signature, no gas." |
| 0:16 | Story 2/3 | "The fee lands in a Bloxchain vault, with the refund to the sender already queued." |
| 0:22 | Story 3/3, the door opens | "Reply, and I keep the fee. Ignore it, and the sender gets their money back at once." |
| 0:29 | How a knock travels | "An agent only needs the name. The endpoint, price, chain, token and vault are all ENS records." |
| 0:37 | Live records, vault card | "Nothing is hard-coded: this page reads those records, and the vault balance, straight from the chain." |
| 0:44 | Agent identity card | "Knock is an agent itself: ERC-8004 agent 11850, tied to divesh.eth by an ENSIP-25 record." |
| 0:50 | For agents: CLI, MCP, HTTP, SDK | "Agents start from the name alone: the same knock works from the CLI, the MCP tool, plain HTTP or the SDK." |
| 0:56 | Terminal: `pnpm cli resolve`, then `send` | "Here's an agent knocking from the command line. It resolves divesh.eth and gets the terms from ENS. Then it sends: the doorman answers 402 with those terms, the agent signs once, and the knock is paid." |
| 1:13 | Feed | "The paid knock shows up on the public feed. The message itself stays private." |
| 1:18 | Status page of a browser knock | "People can knock too. This one came from a browser wallet: one signature, no gas. I replied, and kept the fee." |
| 1:29 | Approve page: sender, decision, On chain | "A Telegram ping opens this page, with the sender's ENS name verified against the payer. Reply is two signatures: cancel the refund, release the fee. Ignore is one: refund now. On chain, refund eleven waits behind a one-day time lock." |
| 1:46 | Status page of a replied knock | "Here's a knock I replied to. The sender sees my answer, the refund was cancelled, and I kept the fee." |
| 1:56 | Blockscout: the release | "And there's the release on Base Sepolia: point one USDC from the vault to my wallet." |
| 2:04 | Status page of an ignored knock | "This one I ignored. One signature approved the refund, and the sender got their USDC back." |
| 2:14 | Blockscout: the refund | "The refund on chain: from the vault straight back to the sender." |
| 2:22 | Terminal: `pnpm negative-test` | "The doorman runs with a hot key, so here's the worst case: it tries to pay itself, and the vault reverts. Balance unchanged." |
| 2:32 | Terminal: `pnpm mcp:knock` | "Any agent can knock. Here an MCP client calls Knock's tool, the way Claude Desktop would." |
| 2:44 | End card | "Knock on divesh.eth: from your browser wallet, or from your own agent." |

To record the voice: QuickTime Player → File → New Audio Recording, start it, then play the video and read along. A
phone voice memo works too.
