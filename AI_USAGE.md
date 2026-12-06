# AI usage

Built with Claude Code (Claude Opus 5.5) following [prompts/knock-spec.md](prompts/knock-spec.md). One line per issue: files written or assisted by AI.

- Issue 0 (scaffold): .gitignore, .env.example, README.md, AI_USAGE.md, FEEDBACK.md, SECURITY.md, package.json, pnpm-workspace.yaml, tsconfig.base.json, packages/sdk and packages/cli shells.
- Issue 1 (ENS records): packages/sdk/resolve.ts, resolve.test.ts, env.ts, index.ts; packages/cli/index.ts; scripts/set-records.ts, check-literals.sh; .env.example, FEEDBACK.md, MANUAL_STEPS.md, BLOCKERS.md, README.md.
- Issue 2 (x402 doorman + CLI): apps/doorman/{app,db,index,doorman.test}.ts; packages/sdk/knock.ts; packages/cli/index.ts (send); scripts/replay-test.ts; README.md, MANUAL_STEPS.md.
- Issue 3 (Bloxchain vault): packages/sdk/vault.ts, packages/sdk/env.ts (one-line errors); scripts/check-vault.ts; .env.example, MANUAL_STEPS.md, FEEDBACK.md, README.md.
- Issue 4 (refund request + Telegram): apps/doorman/{index,notify,notify.test,db,app,doorman.test}.ts; packages/sdk/vault.ts (serialized writes); scripts/proof.ts; .env.example, MANUAL_STEPS.md, README.md.
- Issue 5 (rejected action): scripts/negative-test.ts; MANUAL_STEPS.md, README.md.
- Issue 6 (owner approval): apps/doorman/approve.ts, app.ts, index.ts, doorman.test.ts; packages/sdk/json.ts, json.test.ts; apps/web (next.config.ts, tsconfig.json, app/layout.tsx, app/lib.ts, app/globals.css, app/approve/[id]/page.tsx); .env.example, MANUAL_STEPS.md, README.md.
- Issue 7 (web form + feed + deploy prep): apps/web/app/page.tsx; package.json (packageManager, web script); MANUAL_STEPS.md, README.md.
- Issue 8 (MCP): packages/mcp/index.ts, mcp.test.ts; scripts/mcp-config.ts; .env.example, MANUAL_STEPS.md, README.md.
- Issue 9 (Uniswap spike): packages/sdk/swap.ts; packages/cli/index.ts, packages/mcp/index.ts (top-up); scripts/swap-test.ts, scripts/proof.ts; .env.example, FEEDBACK.md, MANUAL_STEPS.md, README.md.
- Issue 10 (docs): README.md (rewrite), SECURITY.md, FEEDBACK.md (form summaries), docs/proof.md (placeholder until pnpm proof runs), MANUAL_STEPS.md (submission).

All code and docs in this repo were written by Claude Code from the spec; the human operator does the steps in MANUAL_STEPS.md (wallets, faucets, ENS registration, vault deploy and role setup on the phone, Telegram bot, deploys, video, forms).

## After Issue 10: fork verification, operator tooling, reviews

- Fork-verified build (Claude Code workflow agents + main session): scripts/register-ens.ts, e2e-ens-fork.ts, e2e-vault-fork.ts, e2e-x402-fork.ts, local-facilitator.ts, e2e.ts, e2e-setup-fork.ts; packages/sdk/vault.ts (mintVaultTx, configureVault, fixes).
- Operator tooling: scripts/keys.ts, dotenv.ts, status.ts, setup-vault.ts, telegram-setup.ts, railway-env.ts, mcp-config.ts; railway.json; MANUAL_STEPS.md rewrite.
- Two review passes (independent reviewer agents, each finding reproduced before fixing): apps/doorman/{app,approve,index,settlement,db}.ts, packages/sdk/{vault,resolve,swap,knock}.ts, packages/cli, packages/mcp, apps/web/app/*, SECURITY.md, README.md.
- Overnight (Dec 6): scripts/register-agent.ts, name-agent.ts, browser-path-knock.ts; packages/sdk/identity.ts; packages/mcp/client.ts; apps/doorman sender identity + Phantom deeplink + migrations; apps/web redesign (3D door story, live panels, /k/[id], agent card route) by two workflow agents (builder + QA) reviewed by the main session; README/DEMO/MANUAL_STEPS/FEEDBACK updates.
- Dec 6 hosting: Dockerfile, scripts/deploy-render.ts, deploy-space.py, doorman-env.ts, apps/doorman/export.ts + seedIfEmpty, .github/workflows/keep-alive.yml (Railway trial ended, HF Docker Spaces need PRO: BLOCKERS.md).
- Dec 6 UI polish (workflow: home-page agent, approve/status-page agent, QA agent; reviewed, built and deployed by the main session): apps/web/app/_home/{flow,identity,motion,live,story,extras}.tsx, page.tsx, ui.tsx, layout.tsx, globals.css, approve/[id]/page.tsx, k/[id]/{page,parts}.tsx.
- Dec 6 demo video: Claude Code recorded every take (vhs for the terminal; Chrome screencast scripted over CDP for the site and Blockscout, its ads hidden), drew the captions and cards, and edited the cut with ffmpeg; docs/DEMO.md holds the timed narration. The voice is the human operator's own.
- Dec 6 UI overhaul: a four-agent audit (first users, 3D and motion, features, art direction) listed about 90 findings; three builder agents in separate git worktrees then implemented them (3D door framing at every screen size, the walk-through into the form, design system and copy, the knock form, approve and status pages, /docs, /llms.txt, CLI --public). The main session merged, rebuilt, checked screenshots at desktop and phone sizes, and fixed what was left. Also scripts/seed-from-live.ts, which keeps the hosted doorman's knocks across redeploys.
- Dec 6 short film (docs/media/knock-film.mp4): Claude Code wrote the script and storyboard, built every scene as an HTML page rendered frame by frame in headless Chrome (including the CSS 3D door), mixed the music and sound effects with ffmpeg, and generated the narration with ElevenLabs (voice "George", eleven_v4) from the operator's own account. Music: "Happy Beats / Business Moves" vol. 1 by Sascha Ende, ende.app (CC BY 4.0), bundled with the /brag skill; sound effects by Kenney (CC0).
- Dec 6 evening demo re-cut (2:50): after the redesign, Claude Code re-recorded the website takes against the live site with headless Chrome, added the browser-wallet knock (refund #13) and the For agents section, kept the terminal and Blockscout takes from the morning, and re-timed docs/DEMO.md; `pnpm proof` regenerated docs/proof.md to include knock #13.
