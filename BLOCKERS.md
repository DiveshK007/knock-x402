# Blockers

Steps that failed twice, what was tried, the exact error, and the fallback used.

(Steps that need funds, accounts or the owner's phone are not failures; they are in MANUAL_STEPS.md.)

## Free hosting for the doorman (Dec 6, 2026)

1. **Railway:** the account's free trial had ended; deploying needs a paid plan.
2. **Hugging Face Docker Space** (`scripts/deploy-space.py`): `402 Payment Required` from `/api/repos/create`: *"Static Spaces are free for everyone, but hosting Gradio and Docker Spaces on free cpu-basic requires a PRO subscription."*

Fallback in use: the doorman runs on the laptop behind a Cloudflare quick tunnel (the ENS endpoint). The container (`Dockerfile`) is host-neutral and verified locally; the owner picks the host.
