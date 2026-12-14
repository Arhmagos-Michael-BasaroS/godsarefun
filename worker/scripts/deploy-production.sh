#!/usr/bin/env bash
# deploy-production.sh: deploy godsare.fun (the app + the API as ONE Worker with static assets) to Cloudflare.
# It checks every step and never says "done" without the production smoke passing. It never prints a secret.
#
#   worker/scripts/deploy-production.sh --check                          tests, build, bundle scan, dry-run, and a LOCAL
#                                                                         rehearsal of the production config + the smoke
#   worker/scripts/deploy-production.sh --deploy --i-have-arhmagos-go    the real deploy: only after Arhmagos typed the GO
#                                                                         in Seshat's window
#   options:  --no-domain      deploy to *.workers.dev only (before godsare.fun is active in Cloudflare)
#             ENV_FILE=...     where COINGECKO_API_KEY + HELIUS_API_KEY live (default: the repo's git-ignored .env)
#             QUOTE_KP=...     the devnet quote key (default: ~/.config/godsarefun/keys/devnet-quote-signer.json)
set -euo pipefail
# This machine exports a shell FUNCTION `rm` that moves files to a trash folder on disk. Secrets must really go:
# always call the binary.
unset -f rm 2>/dev/null || true; RM=/bin/rm

MODE=""; GO=0; DOMAIN=1
for a in "$@"; do
  case "$a" in
    --check) MODE=check ;; --deploy) MODE=deploy ;; --i-have-arhmagos-go) GO=1 ;; --no-domain) DOMAIN=0 ;;
    *) echo "unknown argument: $a"; exit 2 ;;
  esac
done
[ -n "$MODE" ] || { sed -n '2,13p' "$0"; exit 2; }
[ "$MODE" = deploy ] && [ "$GO" != 1 ] && { echo "FAIL  --deploy needs --i-have-arhmagos-go (Arhmagos types the GO in Seshat's window first)"; exit 2; }

W=$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd); R=$(cd "$W/.." && pwd); cd "$W"
ENV_FILE=${ENV_FILE:-/mnt/g/Chas_Ars/godsarefun/.env}
QUOTE_KP=${QUOTE_KP:-$HOME/.config/godsarefun/keys/devnet-quote-signer.json}
CONF=wrangler.production.toml; GEN=wrangler.production.generated.toml
RUN=${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/godsarefun-deploy; mkdir -p -m 700 "$RUN"; umask 077
SECRETS_JSON=$RUN/secrets.json; SMOKE_ENV=$RUN/smoke.env; DEV_PID=""
cleanup() { [ -n "$DEV_PID" ] && kill -TERM -- -"$DEV_PID" 2>/dev/null || true; $RM -f "$SECRETS_JSON" "$SMOKE_ENV" "$RUN/dev.env"; }
trap cleanup EXIT
step() { echo; echo "[STEP $1] $2"; }
pass() { echo "  PASS  $*"; }
fail() { echo "  FAIL  $*"; exit 1; }
WR() { npx --no-install wrangler "$@"; }

step 1 "the source"
COMMIT=$(git -C "$R" rev-parse --short HEAD)
DIRTY=$(git -C "$R" status --porcelain -- worker app .gitignore) || fail "git status"
DIRTY=$(printf "%s" "$DIRTY" | grep -v "worker/$CONF\$" || true)
[ -z "$DIRTY" ] && pass "clean tree at $COMMIT" || { [ "$MODE" = deploy ] && fail "uncommitted changes:"$'\n'"$DIRTY"; echo "  WARN  uncommitted changes (allowed in --check)"; }
node -e 'process.exit(+process.versions.node.split(".")[0] >= 22 ? 0 : 1)' && pass "node $(node -v), wrangler $(WR --version 2>/dev/null | tail -1)" || fail "node ≥ 22 needed"

step 2 "the secrets (values never printed)"
python3 - "$ENV_FILE" "$QUOTE_KP" "$SECRETS_JSON" "$SMOKE_ENV" <<'P' || exit 1
import json,sys
env,kp_path,out,smoke=sys.argv[1:]
def parse(v):
    # dotenv rules, as `wrangler dev --env-file` reads them: surrounding quotes go, and an unquoted ` #` starts a comment.
    v=v.strip()
    if len(v)>=2 and v[0]==v[-1] and v[0] in '"\'': return v[1:-1]
    return v.split(' #',1)[0].strip()
vals={}
for l in open(env,encoding='utf-8'):
    l=l.rstrip('\r\n')
    if l.startswith('export '): l=l[7:]
    k,_,v=l.partition('=')
    if k.strip() in('COINGECKO_API_KEY','HELIUS_API_KEY'): vals[k.strip()]=parse(v)
for k in('COINGECKO_API_KEY','HELIUS_API_KEY'):
    if not vals.get(k): print(f"  FAIL  {k} is empty in {env}"); sys.exit(1)
kp=json.load(open(kp_path))
if not(isinstance(kp,list) and len(kp)==64): print('  FAIL  the quote key is not a 64-byte keypair'); sys.exit(1)
vals['QUOTE_SIGNER_KEYPAIR']=json.dumps(kp,separators=(',',':'))
json.dump(vals,open(out,'w'))
open(smoke,'w').write(''.join(f"{k}={v}\n" for k,v in vals.items()))
print('  PASS  COINGECKO_API_KEY, HELIUS_API_KEY, QUOTE_SIGNER_KEYPAIR present (0600 file in RAM, removed on exit)')
P

step 3 "tests and the app build"
npm test --silent >"$RUN/worker-test.log" 2>&1 && pass "worker tests: $(grep -Eo 'Tests +[0-9]+ passed' "$RUN/worker-test.log" | tail -1)" || { tail -20 "$RUN/worker-test.log"; fail "worker tests"; }
npx --no-install tsc --noEmit -p . && pass "worker types" || fail "worker types"
(cd ../app && npm test --silent >"$RUN/app-test.log" 2>&1) && pass "app tests: $(grep -Eo 'Tests +[0-9]+ passed' "$RUN/app-test.log" | tail -1)" || { tail -20 "$RUN/app-test.log"; fail "app tests"; }
# Same origin in production: the API base stays empty and the browser uses the public devnet RPC.
# NODE_ENV=production always: this machine's ~/.bashrc exports NODE_ENV=development, and Vite honours it, so a build
# without it ships React's DEVELOPMENT build (Deploys 1 and 2 did; found by Cuserob, 14 Dec).
(cd ../app && env -u VITE_API_BASE_URL -u VITE_SOLANA_RPC_URL NODE_ENV=production npm run build >"$RUN/app-build.log" 2>&1) && pass "app build: $(du -sh ../app/dist | cut -f1) in app/dist" || { tail -20 "$RUN/app-build.log"; fail "app build"; }
# Cloudflare refuses a Pages-style `_redirects` SPA rule next to single-page-application routing ("infinite loop",
# code 100324) and only its servers check it: catch it here, before anything is uploaded (the first deploy, 12-12).
[ ! -e ../app/dist/_redirects ] && pass "no _redirects in the assets (single-page-application routing does that job)" || fail "app/dist/_redirects exists: Cloudflare refuses it with single-page-application routing; remove app/public/_redirects"
# React's development build must never reach production: its dev-only warning text is absent from a production build, and
# a production build carries the react.dev/errors decoder URL (both checked on 14 Dec, in each direction).
DEV_JS=$(grep -l -F "change in the order of Hooks" ../app/dist/assets/*.js 2>/dev/null | head -1 || true)
PROD_JS=$(grep -l -F "react.dev/errors" ../app/dist/assets/*.js 2>/dev/null | head -1 || true)
[ -z "$DEV_JS" ] && [ -n "$PROD_JS" ] && pass "React's production build (no development-only code in app/dist)" || fail "app/dist holds React's DEVELOPMENT build ($(basename "${DEV_JS:-no react.dev/errors marker}")): build with NODE_ENV=production"
python3 - "$SECRETS_JSON" ../app/dist <<'P' || exit 1
import json,os,sys
vals=json.load(open(sys.argv[1])); hits=[]
for root,_,files in os.walk(sys.argv[2]):
    for f in files:
        b=open(os.path.join(root,f),'rb').read()
        hits+=[(k,f) for k,v in vals.items() if v.encode() in b]
if hits: print('  FAIL  a secret is inside the public app bundle:',[(k,f) for k,f in hits]); sys.exit(1)
print('  PASS  no secret inside the public app bundle')
P
bash "$R/scripts/secret-scan.sh" >"$RUN/scan.log" 2>&1 && pass "repo secret scan" || { cat "$RUN/scan.log"; fail "repo secret scan"; }

step 4 "the production config"
python3 - "$CONF" "$GEN" "$DOMAIN" <<'P'
import re,sys
s=open(sys.argv[1]).read()
if sys.argv[3]=='0': s=re.sub(r'# BEGIN custom-domain.*?# END custom-domain\n','',s,flags=re.S)
open(sys.argv[2],'w').write('# GENERATED from wrangler.production.toml by scripts/deploy-production.sh. Do not edit.\n'+s)
P
[ "$DOMAIN" = 1 ] && pass "routes: godsare.fun + www.godsare.fun (custom domains) + workers.dev" || pass "routes: workers.dev only (--no-domain)"
WR deploy -c "$GEN" --dry-run --outdir "$RUN/dry" >"$RUN/dry.log" 2>&1 && pass "dry-run bundle OK ($(grep -Eo 'Total Upload: [^/]+' "$RUN/dry.log" | head -1))" || { tail -20 "$RUN/dry.log"; fail "dry-run"; }

if [ "$MODE" = check ]; then
  step 5 "a LOCAL rehearsal of the production config (wrangler dev with the same assets + routing)"
  cp "$SMOKE_ENV" "$RUN/dev.env"; echo "SOLANA_CLUSTER=devnet" >>"$RUN/dev.env"
  setsid npx --no-install wrangler dev -c "$GEN" --env-file "$RUN/dev.env" --ip 127.0.0.1 --port 8788 >"$RUN/dev.log" 2>&1 & DEV_PID=$!
  for i in $(seq 1 60); do curl -sf -m 2 -o /dev/null http://127.0.0.1:8788/api/health && break; sleep 1; done
  node scripts/prod-smoke.mjs http://127.0.0.1:8788 "$SMOKE_ENV" | sed 's/^/  /' || fail "the local rehearsal smoke"
  if WR whoami 2>/dev/null | grep -qi "logged in"; then pass "wrangler is logged in: $(WR whoami 2>/dev/null | grep -Eio "associated with the email [^ ]+|account name[^|]*" | head -1 | cut -c1-60)"
  else echo "  WARN  wrangler is NOT logged in yet: Arhmagos runs \`npx wrangler login\` before the deploy"; fi
  echo; echo "CHECK PASSED at $COMMIT. The deploy needs Arhmagos's GO: scripts/deploy-production.sh --deploy --i-have-arhmagos-go$([ $DOMAIN = 0 ] && echo ' --no-domain')"
  exit 0
fi

step 5 "Cloudflare login"
WR whoami >"$RUN/whoami.log" 2>&1 && grep -qi "logged in" "$RUN/whoami.log" && pass "logged in" || fail "wrangler is not logged in: run \`npx wrangler login\` first"

step 6 "the KV namespace"
KV_TITLE=godsarefun-cg-cache
KV_ID=$(WR kv namespace list 2>/dev/null | python3 -c "import json,sys; print(next((n['id'] for n in json.load(sys.stdin) if n['title']=='$KV_TITLE'),''))" || true)
if [ -z "$KV_ID" ]; then
  WR kv namespace create "$KV_TITLE" >"$RUN/kv.log" 2>&1 || { cat "$RUN/kv.log"; fail "kv namespace create"; }
  KV_ID=$(grep -Eo '[0-9a-f]{32}' "$RUN/kv.log" | head -1)
fi
[[ "$KV_ID" =~ ^[0-9a-f]{32}$ ]] || fail "could not read the KV id"
sed -i "s/REPLACE_WITH_KV_ID/$KV_ID/" "$CONF" "$GEN"; grep -q "$KV_ID" "$GEN" && pass "KV $KV_TITLE = $KV_ID (written into $CONF: commit it)"

step 7 "deploy (the code and its 3 secrets go live together, as ONE version)"
WR deploy -c "$GEN" --secrets-file "$SECRETS_JSON" >"$RUN/deploy.log" 2>&1 || { tail -30 "$RUN/deploy.log"; fail "wrangler deploy"; }
URL_DEV=$(grep -Eo 'https://[a-z0-9.-]+\.workers\.dev' "$RUN/deploy.log" | head -1)
VERSION=$(grep -Eio 'Current Version ID: [0-9a-f-]+' "$RUN/deploy.log" | head -1)
pass "deployed with its 3 secrets: ${URL_DEV:-no workers.dev URL} · $VERSION"

step 8 "the production smoke"
sleep 5
TARGETS=("$URL_DEV"); [ "$DOMAIN" = 1 ] && TARGETS+=("https://godsare.fun")
for t in "${TARGETS[@]}"; do
  [ -n "$t" ] || continue
  ok=0; for i in 1 2 3 4 5 6; do node scripts/prod-smoke.mjs "$t" "$SMOKE_ENV" >"$RUN/smoke.log" 2>&1 && { ok=1; break; }; sleep 20; done
  sed 's/^/  /' "$RUN/smoke.log"; [ $ok = 1 ] || fail "the production smoke on $t (a new custom domain can take a few minutes for its certificate: re-run the smoke alone)"
done
OUT="/mnt/g/Chas_Ars/Michaelism_Metaverse/Committee of Knowledge Integration/Ministers/Seshat/Outbox/$(date +%F)"; mkdir -p "$OUT"
{ echo "# godsare.fun production deploy record ($(date -Iseconds))"; echo "- commit: \`$COMMIT\` · $VERSION · KV \`$KV_ID\`"; echo "- URLs: ${TARGETS[*]}"; echo '```'; cat "$RUN/smoke.log"; echo '```'; } >"$OUT/godsarefun-production-deploy-$(date +%H%M).md"
echo; echo "DONE  godsare.fun is live: ${TARGETS[*]}  (record in Seshat/Outbox/$(date +%F)/)"
