# Blockers

Steps that failed twice, what was tried, the exact error, and the fallback used.

(Steps that need funds, accounts or the owner's phone are not failures; they are in MANUAL_STEPS.md.)

## Free hosting for the doorman (Dec 6, 2026)

1. **Railway:** the account's free trial had ended; deploying needs a paid plan.
2. **Hugging Face Docker Space** (`scripts/deploy-space.py`): `402 Payment Required` from `/api/repos/create`: *"Static Spaces are free for everyone, but hosting Gradio and Docker Spaces on free cpu-basic requires a PRO subscription."*

Fallback used: Render's free tier (`pnpm deploy:render`), the same container. Free instances sleep after 15 minutes idle and have no persistent disk: a GitHub Actions ping every 5 minutes keeps it awake, and the doorman reseeds its history from `KNOCK_SEED_B64` on a restart.
