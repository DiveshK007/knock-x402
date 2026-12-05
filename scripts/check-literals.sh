#!/bin/sh
# Issue 1 acceptance: clients must not contain ENS-derived values (addresses, Base Sepolia chain, price, endpoint).
# Test files may hold public spec vectors (e.g. ENSIP-31's own example), so they are skipped.
if grep -rnE '0x[0-9a-fA-F]{40}|84532|baseSepolia|base-sepolia|https?://[^"'"'"'` ]*/knock|100000' \
  packages apps/web --include='*.ts' --include='*.tsx' --exclude='*.test.ts' --exclude-dir=node_modules --exclude-dir=.next 2>/dev/null; then
  echo "FAIL: ENS-derived literal found in client code"; exit 1
fi
echo "OK: no ENS-derived literals in packages/ or apps/web"
