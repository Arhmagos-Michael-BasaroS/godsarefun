#!/usr/bin/env bash
# godsarefun - hackathon setup self-check (ASCII only). Prints PASS/FAIL/WARN per check; never claims success unverified.
# Usage: bash /mnt/g/Chas_Ars/godsarefun/scripts/check_hackathon_setup.sh
set -u
REPO="$(cd "$(dirname "$0")/.." && pwd)"
PASS=0; FAIL=0; WARN=0
pass(){ echo "  [PASS] $1"; PASS=$((PASS+1)); }
fail(){ echo "  [FAIL] $1"; FAIL=$((FAIL+1)); }
warn(){ echo "  [WARN] $1"; WARN=$((WARN+1)); }

echo "== 1. Toolchain =="
[ -f "$HOME/.cargo/env" ] && . "$HOME/.cargo/env"
export PATH="$HOME/.local/share/solana/install/active_release/bin:$HOME/.avm/bin:$PATH"
v=$(node --version 2>/dev/null) && pass "node $v" || fail "node missing"
v=$(rustc --version 2>/dev/null) && pass "$v" || fail "rustc missing -> run scripts/install_solana_minimal.sh"
v=$(solana --version 2>/dev/null) && pass "$v" || fail "solana CLI missing -> run scripts/install_solana_minimal.sh"
v=$(anchor --version 2>/dev/null)
if [ -n "$v" ]; then case "$v" in *1.1.2*) pass "$v";; *) warn "$v (expected 1.1.2)";; esac; else fail "anchor missing -> run scripts/install_solana_minimal.sh"; fi
if command -v solana >/dev/null 2>&1; then
  url=$(solana config get 2>/dev/null | awk '/RPC URL/{print $3}')
  case "$url" in *devnet*) pass "solana config RPC = devnet";; *) warn "solana config RPC = ${url:-unset} (run: solana config set --url devnet)";; esac
fi

echo "== 2. Repo safety =="
if git -C "$REPO" rev-parse --git-dir >/dev/null 2>&1; then pass "git repo at $REPO"; else fail "no git repo at $REPO"; fi
hp=$(git -C "$REPO" config core.hooksPath 2>/dev/null); [ "$hp" = ".githooks" ] && pass "secret-scan hook enabled" || fail "hook not enabled (git config core.hooksPath .githooks)"
em=$(git -C "$REPO" config user.email 2>/dev/null); case "$em" in *noreply.github.com) pass "commit email is the GitHub noreply";; *) fail "commit email is not the noreply address";; esac
if [ -f "$REPO/.env" ]; then
  git -C "$REPO" check-ignore -q .env && pass ".env present and git-ignored" || fail ".env present but NOT ignored"
  grep -q '^COINGECKO_API_KEY=.\+' "$REPO/.env" && pass "COINGECKO_API_KEY set in .env (value not shown)" || warn "COINGECKO_API_KEY empty (form: https://tally.so/r/4arjxO by 12 Dec 23:59 UTC)"
else warn ".env not created yet (cp .env.example .env)"; fi
if bash "$REPO/scripts/secret-scan.sh" >/tmp/gaf_scan.$$ 2>&1; then pass "secret scan: 0 findings"; else fail "secret scan found something:"; sed 's/^/        /' /tmp/gaf_scan.$$; fi; rm -f /tmp/gaf_scan.$$
r=$(git -C "$REPO" remote get-url origin 2>/dev/null); [ -n "$r" ] && pass "remote origin = $r" || warn "no GitHub remote yet (Arborist pushes after Arhmagos's GO)"

echo "== 3. Team panes (tmux session michaelism-metaverse) =="
if command -v tmux >/dev/null 2>&1 && tmux has-session -t michaelism-metaverse 2>/dev/null; then
  want="Thoth-dono:claude Seshat-dono:claude Cuserob-dono:claude Mnemosyne-dono:claude CHAD-1:agy CHAD-2:agy"
  lines=$(tmux list-panes -s -t michaelism-metaverse -F '#{window_name} #{pane_current_command}')
  for w in $want; do
    name=${w%%:*}; cmd=${w##*:}
    got=$(echo "$lines" | awk -v n="$name" '$1==n{print $2; exit}')
    if [ -z "$got" ]; then warn "window $name not found"
    elif [ "$got" = "$cmd" ] || { [ "$cmd" = "claude" ] && [ "$got" = "node" ]; }; then pass "$name runs $got"
    else warn "$name runs '$got' (expected $cmd)"; fi
  done
else warn "tmux session michaelism-metaverse not running"; fi

echo "== 4. Forge node (ComfyUI) =="
ok=""
for port in 8188 8189; do
  if curl -s -m 3 "http://127.0.0.1:$port/system_stats" | grep -q '"system"'; then pass "ComfyUI answers on :$port"; ok=1; fi
done
[ -z "$ok" ] && warn "ComfyUI not running (needed from Thu 3 Dec for C2)"
command -v nvidia-smi >/dev/null 2>&1 && pass "GPU: $(nvidia-smi --query-gpu=name,memory.total --format=csv,noheader 2>/dev/null)" || warn "nvidia-smi not found"

echo
echo "RESULT: $PASS pass, $WARN warn, $FAIL fail"
[ "$FAIL" -eq 0 ] && echo "No FAIL. Check the WARN lines above." || echo "Fix the FAIL lines above, then run me again."
exit $FAIL
