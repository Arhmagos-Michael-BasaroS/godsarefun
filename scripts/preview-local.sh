#!/usr/bin/env bash
# preview-local.sh: run the current godsare.fun website locally (the app + the Coingecko Worker), self-checking.
#
#   bash scripts/preview-local.sh          start (or restart) the preview
#   bash scripts/preview-local.sh --stop   stop it
#
# What it runs (committed branches only; nobody's worktree is touched):
#   APP_REF    (default feat/f2-hero-shrine-ui)    -> vite preview on http://localhost:4173
#   WORKER_REF (default feat/w1-worker-coingecko)  -> wrangler dev on http://127.0.0.1:8787 (/api/cg/*)
# Both are exported to ~/.cache/godsarefun-preview/<ref-sha>/ (native disk: fast installs, no drvfs watcher issues).
# The Coingecko key is read by wrangler from the repo's git-ignored .env; this script never prints it.
set -uo pipefail

REPO="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"
APP_REF="${APP_REF:-feat/f2-hero-shrine-ui}"
WORKER_REF="${WORKER_REF:-feat/w1-worker-coingecko}"
BASE="$HOME/.cache/godsarefun-preview"
LOGS="$BASE/logs"; mkdir -p "$LOGS"
APP_PORT=4173; WORKER_PORT=8787

say()  { printf '%s\n' "$*"; }
fail() { printf 'FAIL: %s\n' "$*" >&2; exit 1; }

stop_all() {
  for name in app worker; do
    pidf="$BASE/$name.pid"
    if [ -f "$pidf" ]; then
      pid="$(cat "$pidf")"
      if kill -0 "$pid" 2>/dev/null; then kill -- -"$pid" 2>/dev/null || kill "$pid" 2>/dev/null; say "stopped $name (pgid $pid)"; fi
      rm -f "$pidf"
    fi
  done
}

if [ "${1:-}" = "--stop" ]; then stop_all; exit 0; fi

command -v node >/dev/null || fail "node is not installed"
command -v npm  >/dev/null || fail "npm is not installed"
[ -f "$REPO/.env" ] || fail "$REPO/.env is missing (the Coingecko key lives there)"
grep -qE '^COINGECKO_API_KEY=.+' "$REPO/.env" || fail "COINGECKO_API_KEY is empty in .env"

export_ref() {  # $1 = ref, $2 = subdir -> echoes the export dir
  local sha dir
  sha="$(git -C "$REPO" rev-parse --short "$1" 2>/dev/null)" || fail "unknown ref $1"
  dir="$BASE/$2-$sha"
  if [ ! -f "$dir/.exported" ]; then
    rm -rf "$dir"; mkdir -p "$dir"
    git -C "$REPO" archive "$1" "$2" | tar -x -C "$dir" || fail "git archive $1 $2"
    touch "$dir/.exported"
  fi
  printf '%s' "$dir/$2"
}

stop_all
say "== exporting the committed code"
APP_DIR="$(export_ref "$APP_REF" app)";          say "app    : $APP_REF -> $APP_DIR"
WORKER_DIR="$(export_ref "$WORKER_REF" worker)"; say "worker : $WORKER_REF -> $WORKER_DIR"

say "== installing dependencies (first run only; a few minutes)"
[ -d "$APP_DIR/node_modules" ]    || (cd "$APP_DIR" && npm ci --no-audit --no-fund >"$LOGS/app-install.log" 2>&1) || fail "app npm ci (see $LOGS/app-install.log)"
[ -d "$WORKER_DIR/node_modules" ] || (cd "$WORKER_DIR" && npm ci --no-audit --no-fund >"$LOGS/worker-install.log" 2>&1) || fail "worker npm ci (see $LOGS/worker-install.log)"

say "== building the app"
[ -f "$APP_DIR/dist/index.html" ] || (cd "$APP_DIR" && npm run build >"$LOGS/app-build.log" 2>&1) || fail "app build (see $LOGS/app-build.log)"

say "== starting the Worker on :$WORKER_PORT and the app on :$APP_PORT"
( cd "$WORKER_DIR" && exec setsid npx wrangler dev --env-file "$REPO/.env" --ip 127.0.0.1 --port "$WORKER_PORT" >"$LOGS/worker.log" 2>&1 ) &
echo $! >"$BASE/worker.pid"
( cd "$APP_DIR" && exec setsid npx vite preview --host 127.0.0.1 --port "$APP_PORT" --strictPort >"$LOGS/app.log" 2>&1 ) &
echo $! >"$BASE/app.pid"

wait_http() {  # $1 url, $2 seconds
  local i code
  for i in $(seq 1 "$2"); do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$1" || true)"
    [ "$code" = "200" ] && return 0
    sleep 1
  done
  return 1
}

say "== self-check"
wait_http "http://127.0.0.1:$APP_PORT/" 60 || fail "the app did not answer (see $LOGS/app.log)"
say "PASS app        http://127.0.0.1:$APP_PORT/ -> 200"
wait_http "http://127.0.0.1:$WORKER_PORT/api/cg/sol-usd" 90 || fail "the Worker did not answer /api/cg/sol-usd (see $LOGS/worker.log)"
say "PASS worker     /api/cg/sol-usd -> 200 (live Coingecko)"
wait_http "http://127.0.0.1:$APP_PORT/api/cg/pools/trending?duration=1h&page=1" 30 || fail "the app's /api proxy to the Worker failed"
say "PASS app proxy  /api/cg/pools/trending -> 200"
if grep -qiE "$(grep -E '^COINGECKO_API_KEY=' "$REPO/.env" | cut -d= -f2- | head -c 12)" "$LOGS"/*.log 2>/dev/null; then
  fail "the key prefix appears in a log; stop and tell Thoth"
fi
say "PASS no key in the logs"

say ""
say "OPEN IN YOUR BROWSER (Windows: the same addresses work):"
say "  Hero (live Token Shrines) : http://localhost:$APP_PORT/"
say "  A Shrine (BONK)           : http://localhost:$APP_PORT/s/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"
say "  My Altar                  : connect a devnet wallet, then the Altar link"
say "Stop with: bash $REPO/scripts/preview-local.sh --stop"
