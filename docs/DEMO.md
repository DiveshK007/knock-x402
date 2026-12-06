# Demo video (3:26, 1080p30, no speed-up)

Recorded on 6 Dec 2026 against the live site (https://knock-x402.vercel.app), the hosted doorman and the testnets; the
website takes were re-recorded that evening after the redesign. Every take is real: the CLI and MCP knocks were paid on camera (knocks `8c8bf1d1…`, refund #11, and `399a236a…`), and the
negative test ran on camera (revert tx `0x2932416c…`). The Reply and Ignore were signed by the owner in Phantom earlier that day; the
video shows their status pages and their transactions on Blockscout. The browser knock (refund #13) was sent from a
second wallet in Phantom and replied to from the owner's screen. The problem shots at the start come from the short
film (docs/media/knock-film.mp4); the "Why Knock" card near the end compares Knock with filters and paid inboxes. All of them are in [proof.md](proof.md).

Captions are burned in, so the video works muted. The narration below is timed to the cut: read it in your own voice
while the video plays (ETHGlobal has rejected AI voiceovers before), at an easy pace. A line that runs a little long is fine.

| Time | On screen | Narration |
|---|---|---|
| 0:00 | Title card | "This is Knock: paid messages for ENS names." |
| 0:04 | The problem: a phone flooded by agents, then an inbox where the real message is filtered and buried | "Today, AI agents can message anyone, for free. And they never stop. Filters guess. Blocklists lag. And the one message that matters... gets buried." |
| 0:17 | The live site: hero, then the three story steps, the path of one knock, the ENS records, the agent identity | "Knock fixes this: reaching you costs a fee you set. To message divesh.eth, a sender pays point one USDC: one signature, no gas. The fee goes into a Bloxchain vault, with the refund to the sender already filed. If I reply, I keep the fee. If I ignore it, the sender gets it back. An agent needs nothing but the name: the endpoint, price, chain, token and vault are all ENS records. No accounts, no API keys, nothing hard-coded. This page reads those records, and the vault, live. Knock itself is an on-chain agent too: ERC-8004 agent 11850, tied to divesh.eth." |
| 1:03 | For agents: CLI, MCP, HTTP and SDK tabs | "For developers, there's a CLI, an MCP tool, an SDK, or plain HTTP." |
| 1:09 | Terminal: resolve divesh.eth, then send a paid knock | "Here's an agent on the command line. It resolves divesh.eth and reads the terms straight from ENS. Then it sends. The doorman answers 402 with those terms, the agent signs once, and the knock is paid." |
| 1:26 | The knock form and the public feed | "Every paid knock shows up on the public feed. The message itself stays private." |
| 1:32 | Status page of a knock sent from a browser wallet, replied | "People can knock too. This one came from a browser wallet: one signature, no gas. I replied, and kept the fee." |
| 1:42 | The owner's page: sender, Reply or Ignore, the on-chain timeline | "A Telegram ping opens this page, with the sender's ENS name verified. Reply takes two signatures: cancel the refund, release the fee. Ignore takes one: refund now. On chain, the refund waits behind a one-day time lock." |
| 1:59 | Status page of a replied knock | "Here's one I replied to. The sender sees my answer, the refund was cancelled, and I kept the fee." |
| 2:09 | Blockscout: the release transaction | "And here's the release on Base Sepolia: point one USDC from the vault to my wallet." |
| 2:17 | Status page of an ignored knock | "This one I ignored. One signature approved the refund, and the sender got their USDC back." |
| 2:27 | Blockscout: the refund transaction | "On chain: straight from the vault, back to the sender. Ignoring cost me nothing." |
| 2:35 | Terminal: the negative test | "The server holds a hot key, so here's the worst case: it tries to pay itself, and the vault reverts." |
| 2:45 | Terminal: an MCP client knocks | "And any AI agent can knock. Here an MCP client calls Knock's tool, exactly the way Claude Desktop would." |
| 2:57 | Why Knock: today vs with Knock, one row at a time | "So why Knock? Filters guess. With Knock, senders prove intent with a fee. Paid inboxes need an app. Knock needs only your ENS name, and any agent pays over x402. And the money waits in your own vault: ignore it, and it goes straight back." |
| 3:19 | End card: Knock on divesh.eth | "Knock: your attention, priced by you. Knock on divesh.eth, from your browser or your own agent." |

To record the voice: QuickTime Player → File → New Audio Recording, start it, then play the video and read along. A
phone voice memo works too.
