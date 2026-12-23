#!/usr/bin/env bash
# deploy-devnet.sh: deploy godsare.fun `shrine` to Solana DEVNET and bootstrap it (init_config +
# init_collection), verifying every step. It never prints a secret key, and it never says "done"
# without having checked it on-chain.
#
#   COMMIT=<sha> programs/scripts/deploy-devnet.sh --check                   preflight only (no transactions)
#   COMMIT=<sha> programs/scripts/deploy-devnet.sh --localnet                full rehearsal on a throwaway local
#                                                                             validator (the same Agave as devnet)
#   COMMIT=<sha> programs/scripts/deploy-devnet.sh --deploy --i-have-arhmagos-go [--smoke]
#                                                                             the real devnet deploy: only after
#                                                                             Arhmagos typed the GO in Seshat's window
#
# The global CLI on this machine is 3.1.10 with MAINNET as its default RPC (kept for the aTalisman tools).
# This script uses the ISOLATED toolchain in ~/.cache/godsarefun-toolchain, and passes -u on every call.
set -euo pipefail

MODE=""; GO=0; SMOKE=0
for a in "$@"; do
  case "$a" in
    --check) MODE=check ;; --localnet) MODE=localnet ;; --deploy) MODE=deploy ;;
    --i-have-arhmagos-go) GO=1 ;; --smoke) SMOKE=1 ;;
    *) echo "unknown argument: $a"; exit 2 ;;
  esac
done
[ -n "$MODE" ] || { sed -n '2,13p' "$0"; exit 2; }
if [ "$MODE" = deploy ] && [ "$GO" != 1 ]; then
  echo "FAIL  --deploy needs --i-have-arhmagos-go (Arhmagos types the GO in Seshat's window first)"; exit 2
fi
[ "$MODE" = localnet ] && SMOKE=1

# ---- the isolated toolchain (Arhmagos's standing OK, 2026-12-04) --------------------------------
TC=${TC:-$HOME/.cache/godsarefun-toolchain}
AGAVE_BIN=$TC/agave-4.5.0-rc.1/solana-release/bin
SBF_BIN=$TC/cargo-build-sbf-4.5.0/bin
export PATH="$SBF_BIN:$AGAVE_BIN:$(echo "$PATH" | tr ':' '\n' | grep -vF 'solana/install/active_release/bin' | paste -sd:)"

REPO=/mnt/g/Chas_Ars/godsarefun            # read-only here: only `git archive` of COMMIT
KEYS=$HOME/.config/godsarefun/keys
ADMIN_KP=$KEYS/devnet-admin.json            # = the upgrade authority = the config admin
PROGRAM_KP=$KEYS/shrine-program-keypair.json
QUOTE_KP=$KEYS/devnet-quote-signer.json      # the Worker's quote key (its PUBKEY goes on-chain; the smoke signs with it)
PROGRAM_ID=BdEJT5Mpzuohn79vMoivnUQGDhPAP9nf1GbkC69Fgjur
MPL_CORE=CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d
DEVNET_GENESIS=EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG
DEVNET_TEST_MINT=${DEVNET_TEST_MINT:-4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU}   # devnet USDC: the smoke's Token Shrine
DENY_PREFIXES=(2cpDY 6wnu)                   # aTalisman-M mainnet mint wallet + treasury: never here
# SBPF: SIMD-0500 (active on devnet since slot 528,768,000) refuses NEW v0/v1/v2 deployments, so the
# deploy artifact is v3. LiteSVM 0.10 can't load v3, so the logic suite runs on a v0 twin of the SAME
# source; the v3 artifact itself runs on the real 4.5 runtime (the rehearsal + the smoke).
SBF_ARCH=${SBF_ARCH:-v3}
SIMD_0500_GATE=B8JJXCy5amZyWG9r7EnUYLwzXSXTxG7GZ1qZ1qggo83g
SPIKE_FIXTURE=$HOME/.cache/godsarefun-spikes/mplcore_spike/tests/fixtures/mpl_core.so
OUTBOX="/mnt/g/Chas_Ars/Michaelism_Metaverse/Committee of Knowledge Integration/Ministers/Seshat/Outbox/$(date +%F)"

step() { echo; echo "[STEP $1] $2"; }
pass() { echo "  PASS  $*"; }
fail() { echo "  FAIL  $*"; exit 1; }
VALIDATOR_PID=""
cleanup() { if [ -n "$VALIDATOR_PID" ]; then kill "$VALIDATOR_PID" 2>/dev/null || true; fi; }
trap cleanup EXIT
# A gate's state, read from its ACCOUNT by key (an older CLI's `feature status` list doesn't know newer
# gates; the 12-04 lesson). Prints active|inactive. FAILS CLOSED (G3 §6.3-4): only an explicit
# AccountNotFound means "inactive"; any other RPC error returns non-zero, and the caller aborts.
feature_state() {
  local out
  if out=$(solana account -u "$URL" "$1" --output json 2>&1); then
    python3 -c "import json,sys,base64; d=json.loads(sys.stdin.read())['account']; raw=base64.b64decode(d['data'][0]); print('active' if d['owner']=='Feature111111111111111111111111111111111111' and raw[:1]==b'\x01' else 'inactive')" <<<"$out" || return 2
  elif [[ "$out" =~ ^Error:\ AccountNotFound:\ pubkey=[1-9A-HJ-NP-Za-km-z]{32,44}$ ]]; then
    # exactly "account not found", nothing more. The CLI reports a NETWORK error as
    # "AccountNotFound: pubkey=…: error sending request…", and that must fail closed.
    echo inactive
  else
    return 2
  fi
}
# A program deployed (or upgraded) in slot N is callable only from slot N+1: calling it in the same slot answers
# "Program is not deployed" (the rehearsal hit this on 2026-12-19). Wait for the chain, not for a fixed time; fail closed.
await_callable() {
  local from now
  from=$(solana slot -u "$URL" --commitment confirmed) || return 1
  for _ in $(seq 1 120); do
    now=$(solana slot -u "$URL" --commitment confirmed) || return 1
    [ "$now" -ge $((from + 2)) ] && return 0
    sleep 0.25
  done
  return 1
}
sbpf_of() { python3 -c "import struct,sys; print(struct.unpack_from('<I', open(sys.argv[1],'rb').read(64), 48)[0])" "$1"; }

if [ "$MODE" = localnet ]; then URL=http://127.0.0.1:8899; else URL=devnet; fi

step 1 "Tools (the isolated toolchain)"
for t in solana solana-keygen solana-test-validator spl-token cargo cargo-build-sbf git sha256sum python3; do
  command -v "$t" >/dev/null || fail "missing tool: $t"
done
CLI_V=$(solana --version | awk '{print $2}'); SBF_V=$(cargo-build-sbf --version | head -1 | awk '{print $2}')
[[ "$(command -v solana)" == "$AGAVE_BIN/solana" ]] || fail "solana is not the isolated $AGAVE_BIN/solana"
python3 -c "import sys; v=[int(x) for x in '$SBF_V'.split('.')[:2]]; sys.exit(0 if v>=[4,2] else 1)" || fail "cargo-build-sbf $SBF_V < 4.2 (SBPF v3 needs >= 4.2 + platform-tools >= 1.56)"
[[ "$CLI_V" == 4.* ]] || fail "solana CLI $CLI_V is not 4.x"
pass "solana-cli $CLI_V · cargo-build-sbf $SBF_V (isolated: $TC)"

step 2 "Keys (fresh devnet-only; never a monorepo, aTalisman or ETH-deployer key)"
for f in "$ADMIN_KP" "$PROGRAM_KP" "$QUOTE_KP"; do
  [ -f "$f" ] || fail "missing keypair file: $f"
  [ "$(stat -c %a "$f")" = 600 ] || fail "$f must be mode 600"
done
ADMIN=$(solana-keygen pubkey "$ADMIN_KP"); QUOTE=$(solana-keygen pubkey "$QUOTE_KP")
[ "$(solana-keygen pubkey "$PROGRAM_KP")" = "$PROGRAM_ID" ] || fail "the program keypair is not $PROGRAM_ID"
[ "$ADMIN" != "$PROGRAM_ID" ] && [ "$ADMIN" != "$QUOTE" ] || fail "admin, program and quote keys must all differ"
for k in "$ADMIN" "$QUOTE"; do
  for p in "${DENY_PREFIXES[@]}"; do [[ "$k" != "$p"* ]] || fail "$k matches a denied mainnet key prefix ($p)"; done
done
if [ -f "$HOME/.config/solana/id.json" ]; then
  [ "$(solana-keygen pubkey "$HOME/.config/solana/id.json")" != "$ADMIN" ] || fail "the admin must not be the CLI default keypair"
fi
TREASURY=${TREASURY:-$ADMIN}
pass "admin/upgrade authority $ADMIN · quote signer $QUOTE · treasury $TREASURY · program $PROGRAM_ID"

step 3 "Build + test the exact commit"
COMMIT=${COMMIT:-$(git -C "$REPO" rev-parse --short feat/p1-shrine)}
FULL=$(git -C "$REPO" rev-parse --verify "$COMMIT^{commit}") || fail "unknown commit $COMMIT"
BUILD=$HOME/.cache/godsarefun-build/deploy-${FULL:0:12}-$(date +%s)
TARGET=$HOME/.cache/godsarefun-target/deploy-v3
mkdir -p "$BUILD"
if [ -n "${REHEARSE_DIR:-}" ]; then
  # Rehearse code that isn't committed yet. Never on devnet: what is deployed there is always a commit.
  [ "$MODE" = localnet ] || fail "REHEARSE_DIR works only with --localnet"
  [ -f "$REHEARSE_DIR/programs/shrine/Cargo.toml" ] || fail "REHEARSE_DIR has no programs/shrine"
  (cd "$REHEARSE_DIR" && tar -c --exclude=target --exclude=fixtures programs) | tar -x -C "$BUILD"
  echo "  NOTE  rehearsing the UNCOMMITTED tree $REHEARSE_DIR, not $COMMIT"
else
  git -C "$REPO" archive "$FULL" programs | tar -x -C "$BUILD"
fi
find "$BUILD" -type f \( -name '*.rs' -o -name '*.toml' \) -exec touch {} +   # WSL/drvfs clock skew
grep -q "declare_id!(\"$PROGRAM_ID\")" "$BUILD/programs/shrine/src/lib.rs" || fail "declare_id in $COMMIT is not $PROGRAM_ID"
mkdir -p "$BUILD/programs/shrine/tests/fixtures"
if [ -f "$SPIKE_FIXTURE" ]; then cp "$SPIKE_FIXTURE" "$BUILD/programs/shrine/tests/fixtures/mpl_core.so"
else solana program dump -u devnet "$MPL_CORE" "$BUILD/programs/shrine/tests/fixtures/mpl_core.so" >/dev/null; fi
cd "$BUILD/programs"
export CARGO_TARGET_DIR=$TARGET
# (a) the v0 twin of the SAME source for the LiteSVM logic suite (LiteSVM 0.10 can't load v3)
cargo build-sbf --arch v0 --manifest-path shrine/Cargo.toml --sbf-out-dir "$TARGET/deploy" -- --locked >"$BUILD/build-v0.log" 2>&1 || fail "the v0 twin build failed (see $BUILD/build-v0.log)"
cargo test --locked -p shrine >"$BUILD/test.log" 2>&1 || fail "tests failed at $COMMIT (see $BUILD/test.log)"
grep -q 'FAILED' "$BUILD/test.log" && fail "a test FAILED at $COMMIT"
[ "$(grep -c '^test result: ok' "$BUILD/test.log")" -ge 2 ] || fail "the unit + LiteSVM suites did not both run"
TESTS=$(grep '^test result: ok' "$BUILD/test.log" | awk '{s+=$4} END {print s}')
# (b) the deploy artifact, built for $SBF_ARCH
cargo build-sbf --arch "$SBF_ARCH" --manifest-path shrine/Cargo.toml --sbf-out-dir "$TARGET/deploy-$SBF_ARCH" -- --locked >"$BUILD/build-sbf.log" 2>&1 || fail "the $SBF_ARCH build failed (see $BUILD/build-sbf.log)"
if grep 'Error:' "$BUILD/build-sbf.log" | grep -v '_ZN8mpl_core' | grep -q .; then fail "a stack-frame error outside mpl-core (see $BUILD/build-sbf.log)"; fi
SO=$TARGET/deploy-$SBF_ARCH/shrine.so
SO_SHA=$(sha256sum "$SO" | cut -c1-64); SO_SIZE=$(stat -c %s "$SO"); SO_SBPF=$(sbpf_of "$SO")
[ "v$SO_SBPF" = "$SBF_ARCH" ] || fail "built SBPF v$SO_SBPF, expected $SBF_ARCH"
cargo build --release --locked --example devnet_init --example devnet_smoke >"$BUILD/example.log" 2>&1 || fail "the example builds failed (see $BUILD/example.log)"
INIT_BIN=$TARGET/release/examples/devnet_init; SMOKE_BIN=$TARGET/release/examples/devnet_smoke
pass "commit ${FULL:0:12} · $TESTS tests green (LiteSVM on the v0 twin) · deploy artifact SBPF v$SO_SBPF, $SO_SIZE bytes, sha256 ${SO_SHA:0:16}…"

step 4 "The cluster"
if [ "$MODE" = localnet ]; then
  LEDGER=$HOME/.cache/godsarefun-build/localnet-ledger-$(date +%s)
  solana-test-validator --ledger "$LEDGER" --quiet --rpc-port 8899 --url devnet --clone-feature-set \
    --bpf-program "$MPL_CORE" "$BUILD/programs/shrine/tests/fixtures/mpl_core.so" >/dev/null 2>&1 &
  VALIDATOR_PID=$!
  for _ in $(seq 1 90); do solana cluster-version -u "$URL" >/dev/null 2>&1 && break; sleep 1; done
  solana cluster-version -u "$URL" >/dev/null 2>&1 || fail "the local validator did not start"
  solana airdrop "$([ -n "${LOCALNET_THEN_SO:-}" ] && echo 20 || echo 10)" "$ADMIN" -u "$URL" >/dev/null || fail "local airdrop failed"
  LOCAL_V=$(solana cluster-version -u "$URL"); DEV_V=$(solana cluster-version -u devnet 2>/dev/null || echo "?")
  pass "local validator $LOCAL_V up (pid $VALIDATOR_PID; devnet's feature set cloned; devnet runs $DEV_V), admin funded"
  [ "$LOCAL_V" = "$DEV_V" ] || echo "  WARN  local $LOCAL_V ≠ devnet $DEV_V: the rehearsal may accept what devnet refuses"
  # Rehearse the UPGRADE path (as on devnet, where the program + config already exist): pre-deploy the
  # currently-live build and bootstrap it, so steps 6-9 below take the upgrade branch.
  if [ -n "${LOCALNET_PREDEPLOY_SO:-}" ]; then
    [ -f "$LOCALNET_PREDEPLOY_SO" ] || fail "LOCALNET_PREDEPLOY_SO not found: $LOCALNET_PREDEPLOY_SO"
    solana program deploy -u "$URL" --keypair "$ADMIN_KP" --fee-payer "$ADMIN_KP" --upgrade-authority "$ADMIN_KP" \
      --program-id "$PROGRAM_KP" "$LOCALNET_PREDEPLOY_SO" >"$BUILD/predeploy.log" 2>&1 || fail "the pre-deploy failed (see $BUILD/predeploy.log)"
    await_callable || fail "the slot did not advance after the pre-deploy"
    SHRINE_FIRST_CURVE=1 SHRINE_ALLOW_LOCALNET=1 "$INIT_BIN" "$URL" "$ADMIN_KP" "$QUOTE" "$TREASURY" >"$BUILD/predeploy-init.log" 2>&1 || fail "the pre-deploy bootstrap failed (see $BUILD/predeploy-init.log)"
    pass "pre-deployed + bootstrapped the previous build (sha256 $(sha256sum "$LOCALNET_PREDEPLOY_SO" | cut -c1-16)…): the deploy below is an UPGRADE"
    # Two upgrades on one day: rehearse the second one on top of the first, with the state the live program left.
    if [ -n "${LOCALNET_THEN_SO:-}" ]; then
      solana program deploy -u "$URL" --keypair "$ADMIN_KP" --fee-payer "$ADMIN_KP" --upgrade-authority "$ADMIN_KP" \
        --program-id "$PROGRAM_KP" "$LOCALNET_THEN_SO" >"$BUILD/then-deploy.log" 2>&1 || fail "the first upgrade failed (see $BUILD/then-deploy.log)"
      await_callable || fail "the slot did not advance after the first upgrade"
      pass "first upgrade done (sha256 $(sha256sum "$LOCALNET_THEN_SO" | cut -c1-16)…): the deploy below is the SECOND one"
    fi
  fi
else
  [ "$(solana genesis-hash -u devnet)" = "$DEVNET_GENESIS" ] || fail "-u devnet did not reach devnet (genesis mismatch)"
  pass "devnet confirmed by genesis hash (cluster $(solana cluster-version -u devnet))"
fi
solana account -u "$URL" "$MPL_CORE" --output json >/dev/null 2>&1 || fail "Metaplex Core is not on this cluster"
pass "Metaplex Core present"
GATE=$(feature_state "$SIMD_0500_GATE") || fail "could not read the SIMD-0500 gate (an RPC error): refusing to guess"
if [ "$GATE" = active ]; then
  [ "$SO_SBPF" = 3 ] || fail "SIMD-0500 is active here: only SBPF v3 can be deployed, this binary is v$SO_SBPF"
  pass "SIMD-0500 active: SBPF v3 artifact as required"
else
  pass "SIMD-0500 not active here (SBPF v$SO_SBPF)"
fi

step 5 "Balance"
NEED=$(python3 -c "import subprocess,re; o=subprocess.run(['solana','rent','-u','$URL','$((SO_SIZE + 45))'],capture_output=True,text=True).stdout; r=float(re.search(r'([0-9.]+) SOL',o).group(1)); print(int((r+0.30+(0.4 if $SMOKE else 0))*1e9))")
HAVE=$(solana balance -u "$URL" "$ADMIN" --lamports | awk '{print $1}')
[ "$HAVE" -ge "$NEED" ] || fail "admin has $(python3 -c "print($HAVE/1e9)") SOL; needs ≥ $(python3 -c "print(round($NEED/1e9,3))") SOL. Faucet: https://faucet.solana.com → $ADMIN"
pass "admin balance $(python3 -c "print($HAVE/1e9)") SOL ≥ $(python3 -c "print(round($NEED/1e9,3))") SOL needed (rent + 0.3 margin$([ $SMOKE = 1 ] && echo ' + 0.4 smoke'))"

if [ "$MODE" = check ]; then echo; echo "PREFLIGHT OK: nothing was sent. Deploy only after Arhmagos's GO."; exit 0; fi

step 6 "Program state before the deploy"
if solana program show -u "$URL" --keypair "$ADMIN_KP" "$PROGRAM_ID" --output json >"$BUILD/show-before.json" 2>/dev/null; then
  AUTH=$(python3 -c "import json;print(json.load(open('$BUILD/show-before.json')).get('authority',''))")
  [ "$AUTH" = "$ADMIN" ] || fail "the program exists with upgrade authority $AUTH (not $ADMIN): refusing"
  pass "existing program, our authority: this is an UPGRADE"
else
  pass "fresh deploy"
fi

step 7 "Deploy (-u $URL)"
solana program deploy -u "$URL" --keypair "$ADMIN_KP" --fee-payer "$ADMIN_KP" --upgrade-authority "$ADMIN_KP" \
  --program-id "$PROGRAM_KP" "$SO" >"$BUILD/deploy.log" 2>&1 || { tail -5 "$BUILD/deploy.log"; fail "solana program deploy failed (close the leftover buffer: solana program show --buffers -u $URL --keypair $ADMIN_KP)"; }
await_callable || fail "the slot did not advance after the deploy"
pass "$(grep -E 'Signature|Program Id' "$BUILD/deploy.log" | tr '\n' ' ')"

step 8 "Verify the deployed program"
solana program show -u "$URL" --keypair "$ADMIN_KP" "$PROGRAM_ID" --output json >"$BUILD/show-after.json" || fail "program show failed"
python3 - "$BUILD/show-after.json" "$ADMIN" "$PROGRAM_ID" "$SO_SIZE" <<'PY' || fail "on-chain program state does not match"
import json, sys
d = json.load(open(sys.argv[1])); admin, pid, size = sys.argv[2], sys.argv[3], int(sys.argv[4])
assert d.get("programId") == pid, f"programId {d.get('programId')}"
assert d.get("authority") == admin, f"authority {d.get('authority')}"
assert int(d.get("dataLen", 0)) >= size, f"dataLen {d.get('dataLen')} < {size}"
PY
solana program dump -u "$URL" --keypair "$ADMIN_KP" "$PROGRAM_ID" "$BUILD/onchain.so" >/dev/null || fail "program dump failed"
[ "$(head -c "$SO_SIZE" "$BUILD/onchain.so" | sha256sum | cut -c1-64)" = "$SO_SHA" ] || fail "the on-chain bytes differ from the built shrine.so"
pass "program id, upgrade authority = admin, and the on-chain bytes = the built SBPF v$SO_SBPF .so (sha256 ${SO_SHA:0:16}…)"

step 9 "Bootstrap: init_config + init_collection, verified on-chain"
RPC_URL=$URL; [ "$MODE" = localnet ] || RPC_URL=https://api.devnet.solana.com
if [ "$MODE" = localnet ]; then export SHRINE_ALLOW_LOCALNET=1; fi
"$INIT_BIN" "$RPC_URL" "$ADMIN_KP" "$QUOTE" "$TREASURY" | tee "$BUILD/init.log" | sed 's/^/  /'
grep -q '^DONE' "$BUILD/init.log" || fail "the bootstrap did not verify"

if [ "$SMOKE" = 1 ]; then
  step 10 "Smoke: the money path on the deployed SBPF v$SO_SBPF program"
  if [ "$MODE" = localnet ]; then
    TEST_MINT=$(spl-token create-token -u "$URL" --fee-payer "$ADMIN_KP" --mint-authority "$ADMIN_KP" 2>/dev/null | awk '/^Address:/ {print $2}')
    [ -n "$TEST_MINT" ] || fail "could not create a local test mint"
  else
    TEST_MINT=$DEVNET_TEST_MINT
  fi
  "$SMOKE_BIN" "$RPC_URL" "$ADMIN_KP" "$QUOTE_KP" "$TEST_MINT" | tee "$BUILD/smoke.log" | sed 's/^/  /'
  grep -q '^DONE' "$BUILD/smoke.log" || fail "the smoke did not pass"
fi

step 11 "Record"
if [ "$MODE" = deploy ]; then
  mkdir -p "$OUTBOX"
  REC="$OUTBOX/shrine-devnet-deploy-record-$(date +%H%M).md"
  {
    echo "# shrine devnet deploy record ($(date -Iseconds))"
    echo "- commit: \`$FULL\` · toolchain: solana-cli $CLI_V, cargo-build-sbf $SBF_V"
    echo "- program: \`$PROGRAM_ID\` · SBPF v$SO_SBPF · shrine.so $SO_SIZE bytes · sha256 \`$SO_SHA\`"
    echo "- upgrade authority = config admin: \`$ADMIN\` · treasury: \`$TREASURY\` · quote signer: \`$QUOTE\`"
    echo "- tests at the commit: $TESTS green (LiteSVM logic suite on the v0 twin)"
    echo; echo '```'; grep -hE '^(PASS|SENT|DONE|INFO)' "$BUILD/init.log" "$BUILD/smoke.log" 2>/dev/null; echo '```'
  } >"$REC"
  pass "record (no secrets): $REC"
fi
echo; echo "DONE ($MODE): deployed and verified on-chain. Program $PROGRAM_ID (SBPF v$SO_SBPF), admin $ADMIN."
