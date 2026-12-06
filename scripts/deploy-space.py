"""Deploys the doorman as a Hugging Face Docker Space (free CPU; public, so agents can reach it).

1. Creates the Space (HF_SPACE, default <your HF user>/knock-doorman) if needed.
2. Sets the doorman's settings from .env as Space *secrets* (values never printed or put in the repo).
3. Uploads the committed repo (git archive HEAD) + a Space README; the knock history goes in as the KNOCK_SEED_B64 secret.
Needs `hf auth login` with a write token. Run: pnpm deploy:space   Prints the Space URL: set it as PUBLIC_DOORMAN_URL.
Spaces have no persistent disk: on a restart the doorman starts again from the seed. (Docker Spaces need HF PRO.)
Docs: https://huggingface.co/docs/hub/spaces-sdks-docker (app_port, user 1000),
https://huggingface.co/docs/huggingface_hub/guides/manage-spaces (add_space_secret).
"""

import base64
import io
import os
import re
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path

from huggingface_hub import HfApi

ROOT = Path(__file__).resolve().parent.parent
# Same list as scripts/railway-env.ts: everything the doorman reads (DB_PATH and PORT come from the Dockerfile).
KEYS = [
    "ENS_NAME",
    "DOORMAN_KEY",
    "VAULT_ADDRESS",
    "FACILITATOR_URL",
    "PUBLIC_BASE_URL",
    "TELEGRAM_BOT_TOKEN",
    "TELEGRAM_CHAT_ID",
    "SEPOLIA_RPC_URL",
    "BASE_SEPOLIA_RPC_URL",
]


def read_env(path: Path) -> dict[str, str]:
    out = {}
    for line in path.read_text().splitlines():
        m = re.match(r"^\s*([A-Z0-9_]+)\s*=\s*(.*)$", line)
        if not m:
            continue
        value = m.group(2).strip()
        if value[:1] in "\"'" and value[-1:] == value[:1] and len(value) > 1:
            value = value[1:-1]
        else:
            value = re.split(r"\s+#", value, maxsplit=1)[0].strip()
        out[m.group(1)] = value
    return out


def main() -> None:
    env = read_env(ROOT / ".env")
    missing = [k for k in KEYS if not env.get(k) and not k.endswith("RPC_URL")]
    if missing:
        sys.exit(f"not set in .env: {', '.join(missing)}")
    if subprocess.run(["git", "diff", "--quiet", "HEAD"], cwd=ROOT).returncode != 0:
        print("warning: uncommitted changes are not deployed (the Space gets git HEAD)")

    api = HfApi()
    user = api.whoami()["name"]
    repo = os.environ.get("HF_SPACE") or f"{user}/knock-doorman"
    api.create_repo(repo, repo_type="space", space_sdk="docker", exist_ok=True)
    secrets = {k: env[k] for k in KEYS if env.get(k)}
    seed = ROOT / "apps/doorman/seed.json"  # knock history from `pnpm doorman:export`, kept private as a secret
    if seed.exists():
        secrets["KNOCK_SEED_B64"] = base64.b64encode(seed.read_bytes()).decode()
    for k, v in secrets.items():
        api.add_space_secret(repo, k, v)
    print(f"secrets set on {repo}: {', '.join(secrets)}")

    with tempfile.TemporaryDirectory() as tmp:
        archive = subprocess.run(["git", "archive", "HEAD"], cwd=ROOT, check=True, capture_output=True).stdout
        tarfile.open(fileobj=io.BytesIO(archive)).extractall(tmp, filter="data")
        (Path(tmp) / "README.md").write_text(
            "---\ntitle: Knock doorman\nemoji: 🚪\ncolorFrom: red\ncolorTo: yellow\nsdk: docker\napp_port: 7860\n"
            "pinned: false\nshort_description: Agents pay over x402 to message an ENS name\n---\n\n"
            "The doorman of [Knock](https://github.com/DiveshK007/knock-x402): it answers `POST /knock` with x402 "
            "terms read from ENS, keeps the fee in a Bloxchain vault with a refund queued, and pings the owner.\n"
            "Health: `/health`. Public feed: `/knocks`.\n"
        )
        api.upload_folder(repo_id=repo, repo_type="space", folder_path=tmp, commit_message="Deploy the doorman")

    host = re.sub(r"[^a-z0-9-]", "-", repo.lower().replace("/", "-"))
    print(f"Space: https://huggingface.co/spaces/{repo}")
    print(f"URL:   https://{host}.hf.space   (building; check /health in a few minutes)")


if __name__ == "__main__":
    main()
