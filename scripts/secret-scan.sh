#!/usr/bin/env bash
# Secret scan for godsarefun. Uses gitleaks when installed, else a built-in pattern scan.
# Usage: scripts/secret-scan.sh [--staged]   (default: all tracked + untracked, non-ignored files)
# Exit 1 on any finding. Prints file:line only, never the matched secret.
set -u
# Always scan THIS repo (the script's own), whatever the caller's cwd is.
cd "$(dirname "$(readlink -f "$0")")/.." || exit 2
[ -f scripts/secret-scan.sh ] && git rev-parse --git-dir >/dev/null 2>&1 || { echo "[secret-scan] FAIL - not inside the godsarefun repo"; exit 2; }
MODE="${1:-}"
if command -v gitleaks >/dev/null 2>&1; then
  if [ "$MODE" = "--staged" ]; then gitleaks protect --staged --redact -v; else gitleaks detect --no-git --redact -v --source .; fi
  exit $?
fi
echo "[secret-scan] gitleaks not found - using built-in patterns"
if [ "$MODE" = "--staged" ]; then
  FILES=$(git diff --cached --name-only --diff-filter=ACM)
else
  FILES=$(git ls-files -co --exclude-standard 2>/dev/null)
fi
PATTERNS=(
  '-----BEGIN [A-Z ]*PRIVATE KEY-----'
  'CG-[A-Za-z0-9]{20,}'                              # Coingecko API key
  'api-key=[0-9a-f]{8}-[0-9a-f]{4}-'                 # Helius key in a URL
  '\[[[:space:]]*([0-9]{1,3}[[:space:]]*,[[:space:]]*){63}[0-9]{1,3}[[:space:]]*\]'  # Solana keypair byte array
  '(seed|mnemonic)[^=:]{0,20}[=:][[:space:]]*"?([a-z]+[[:space:]]+){11,23}[a-z]+'   # seed phrases
  'sk-ant-[A-Za-z0-9_-]{20,}'
  'AIza[0-9A-Za-z_-]{35}'
  'ghp_[A-Za-z0-9]{36}'
)
FOUND=0
for f in $FILES; do
  [ -f "$f" ] || continue
  case "$f" in .env.example|scripts/secret-scan.sh) continue;; esac
  for p in "${PATTERNS[@]}"; do
    if grep -nEq -- "$p" "$f" 2>/dev/null; then
      grep -nE -- "$p" "$f" | cut -d: -f1 | while read -r ln; do echo "  FINDING: $f:$ln (pattern: ${p:0:24}...)"; done
      FOUND=1
    fi
  done
done
if [ "$FOUND" -ne 0 ]; then echo "[secret-scan] FAIL - remove the secret(s) above before committing"; exit 1; fi
echo "[secret-scan] PASS - 0 findings in $(echo "$FILES" | grep -c . ) file(s)"
