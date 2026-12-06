# Blockers

Steps that failed twice, what was tried, the exact error, and the fallback used.

(Steps that need funds, accounts or the owner's phone are not failures; they are in MANUAL_STEPS.md.)

## Free hosting for the doorman (Dec 6, 2026)

1. **Railway:** the account's free trial had ended; deploying needs a paid plan.
2. **Hugging Face Docker Space** (`scripts/deploy-space.py`): `402 Payment Required` from `/api/repos/create`: *"Static Spaces are free for everyone, but hosting Gradio and Docker Spaces on free cpu-basic requires a PRO subscription."*

Fallback used: Render's free tier (`pnpm deploy:render`), the same container. Free instances sleep after 15 minutes idle and have no persistent disk: a GitHub Actions ping every 5 minutes keeps it awake, and the doorman reseeds its history from `KNOCK_SEED_B64` on a restart. The seed must carry every knock: on Dec 6 the hosted doorman held 3 knocks the seed lacked (made after the first deploy), so a restart would have dropped them, including the pending demo knock. Fixed the same day with `pnpm doorman:seed-from-live <new ids>` (rows re-read from the hosted doorman, nonces from the payment txs) and a redeploy: 9 of 9 knocks survived. Run it before every `pnpm deploy:render`. GitHub's 5-minute schedule had not fired by mid-afternoon (only the manual run), so a cold start (~50 s) is possible; the site says so while it waits.
