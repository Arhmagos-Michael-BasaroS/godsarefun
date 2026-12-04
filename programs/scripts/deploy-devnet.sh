#!/usr/bin/env bash
# deploy-devnet.sh: deploy godsare.fun `shrine` to Solana DEVNET and bootstrap it (init_config +
# init_collection), verifying every step. It never prints a secret key, and it never says "done"
# without having checked it on-chain.
#
#   COMMIT=<sha> programs/scripts/deploy-devnet.sh --check                   preflight only (no transactions)
#   COMMIT=<sha> programs/scripts/deploy-devnet.sh --localnet                full rehearsal on a throwaway local validator
#   COMMIT=<sha> programs/scripts/deploy-devnet.sh --deploy --i-have-arhmagos-go
#                                                                             the real devnet deploy: only after
#                                                                             Arhmagos typed the GO in Seshat's window
#
# The CLI's default RPC on this machine is MAINNET, so every solana call passes -u explicitly.
# There is no default CLI keypair either (by design), so calls that want a signer get --keypair.
set -euo pipefail

MODE=""; GO=0
for a in "$@"; do
  case "$a" in
    --check) MODE=check ;; --localnet) MODE=localnet ;; --deploy) MODE=deploy ;;
    --i-have-arhmagos-go) GO=1 ;;
    *) echo "unknown argument: $a"; exit 2 ;;
  esac
done
[ -n "$MODE" ] || { sed -n '2,12p' "$0"; exit 2; }
if [ "$MODE" = deploy ] && [ "$GO" != 1 ]; then
  echo "FAIL  --deploy needs --i-have-arhmagos-go (Arhmagos types the GO in Seshat's window first)"; exit 2
fi

REPO=/mnt/g/Chas_Ars/godsarefun            # read-only here: only `git archive` of COMMIT
KEYS=$HOME/.config/godsarefun/keys
ADMIN_KP=$KEYS/devnet-admin.json            # = the upgrade authority = the config admin
PROGRAM_KP=$KEYS/shrine-program-keypair.json
QUOTE_KP=$KEYS/devnet-quote-signer.json      # the Worker's quote key (only its PUBKEY goes on-chain)
PROGRAM_ID=BdEJT5Mpzuohn79vMoivnUQGDhPAP9nf1GbkC69Fgjur
MPL_CORE=CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d
DEVNET_GENESIS=EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG
DENY_PREFIXES=(2cpDY 6wnu)                   # aTalisman-M mainnet mint wallet + treasury: never here
# SBPF target. Devnet runs Agave 4.x, which REFUSES new SBPFv0 deployments (observed 2026-12-04: "Detected
# sbpf_version required by the executable which are not enabled"). v2 = the newest version devnet enables
# (feature F6UVKh1u…, SIMD-0173/0174); v3 is not active there yet.
SBF_ARCH=${SBF_ARCH:-v2}
SBPF_V1_GATE=JE86WkYvTrzW8HgNmrHY7dFYpCmSptUpKupbo2AdQ9cG
SBPF_V2_GATE=F6UVKh1ujTEFK3en2SyAL3cdVnqko1FVEXWhmdLRu6WP
SBPF_V3_GATE=BUwGLeF3Lxyfv1J1wY8biFHBB2hrk2QhbNftQf3VV3cC
# SIMD-0500 "Disable deployment of SBPF-v0, -v1 and -v2" (active on devnet since slot 528,768,000, ~2026-12-01).
# Gates are read from their ACCOUNTS by key: an older CLI's `feature status` list does not know newer gates
# (3.1.10 did not know this one, so two deploy attempts failed on 12-04).
SIMD_0500_GATE=B8JJXCy5amZyWG9r7EnUYLwzXSXTxG7GZ1qZ1qggo83g
SPIKE_FIXTURE=$HOME/.cache/godsarefun-spikes/mplcore_spike/tests/fixtures/mpl_core.so
OUTBOX="/mnt/g/Chas_Ars/Michaelism_Metaverse/Committee of Knowledge Integration/Ministers/Seshat/Outbox/$(date +%F)"

# A feature gate is active iff its account is owned by Feature111… and holds Some(activated_at) (byte 0 = 1).
feature_active() {
  solana account -u "$URL" "$1" --output json 2>/dev/null | python3 -c "import json,sys,base64; d=json.load(sys.stdin)['account']; raw=base64.b64decode(d['data'][0]); sys.exit(0 if d['owner']=='Feature111111111111111111111111111111111111' and raw[:1]==b'\x01' else 1)" 2>/dev/null
}
step() { echo; echo "[STEP $1] $2"; }
pass() { echo "  PASS  $*"; }
fail() { echo "  FAIL  $*"; exit 1; }
VALIDATOR_PID=""
cleanup() { if [ -n "$VALIDATOR_PID" ]; then kill "$VALIDATOR_PID" 2>/dev/null || true; fi; }
trap cleanup EXIT

if [ "$MODE" = localnet ]; then URL=http://127.0.0.1:8899; else URL=devnet; fi

step 1 "Tools"
for t in solana solana-keygen cargo cargo-build-sbf git sha256sum python3; do
  command -v "$t" >/dev/null || fail "missing tool: $t"
done
pass "$(solana --version | cut -d' ' -f1-2) · $(cargo build-sbf --version | head -1)"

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
TARGET=$HOME/.cache/godsarefun-target/deploy
mkdir -p "$BUILD"
git -C "$REPO" archive "$FULL" programs | tar -x -C "$BUILD"
find "$BUILD" -type f \( -name '*.rs' -o -name '*.toml' \) -exec touch {} +   # WSL/drvfs clock skew
grep -q "declare_id!(\"$PROGRAM_ID\")" "$BUILD/programs/shrine/src/lib.rs" || fail "declare_id in $COMMIT is not $PROGRAM_ID"
mkdir -p "$BUILD/programs/shrine/tests/fixtures"
if [ -f "$SPIKE_FIXTURE" ]; then cp "$SPIKE_FIXTURE" "$BUILD/programs/shrine/tests/fixtures/mpl_core.so"
else solana program dump -u devnet "$MPL_CORE" "$BUILD/programs/shrine/tests/fixtures/mpl_core.so" >/dev/null; fi
cd "$BUILD/programs"
export CARGO_TARGET_DIR=$TARGET
cargo build-sbf --arch "$SBF_ARCH" --manifest-path shrine/Cargo.toml --sbf-out-dir "$TARGET/deploy" -- --locked >"$BUILD/build-sbf.log" 2>&1 || fail "cargo build-sbf failed (see $BUILD/build-sbf.log)"
if grep 'Error:' "$BUILD/build-sbf.log" | grep -v '_ZN8mpl_core' | grep -q .; then fail "a stack-frame error outside mpl-core (see $BUILD/build-sbf.log)"; fi
SO=$TARGET/deploy/shrine.so
SO_SHA=$(sha256sum "$SO" | cut -c1-64); SO_SIZE=$(stat -c %s "$SO")
SO_SBPF=$(python3 -c "import struct,sys; print(struct.unpack_from('<I', open(sys.argv[1],'rb').read(64), 48)[0])" "$SO")
[ "v$SO_SBPF" = "$SBF_ARCH" ] || fail "built SBPF v$SO_SBPF, expected $SBF_ARCH"
cargo test --locked -p shrine >"$BUILD/test.log" 2>&1 || fail "tests failed at $COMMIT (see $BUILD/test.log)"
grep -q 'FAILED' "$BUILD/test.log" && fail "a test FAILED at $COMMIT"
RESULTS=$(grep -c '^test result: ok' "$BUILD/test.log")
[ "$RESULTS" -ge 2 ] || fail "expected the unit + LiteSVM suites to run (got $RESULTS ok results)"
cargo build --release --locked --example devnet_init >"$BUILD/example.log" 2>&1 || fail "devnet_init build failed (see $BUILD/example.log)"
INIT_BIN=$TARGET/release/examples/devnet_init
pass "commit ${FULL:0:12} · shrine.so SBPF v$SO_SBPF, $SO_SIZE bytes · sha256 ${SO_SHA:0:16}… · $(grep '^test result: ok' "$BUILD/test.log" | awk '{s+=$4} END {print s}') tests green"

step 4 "The cluster"
if [ "$MODE" = localnet ]; then
  LEDGER=$HOME/.cache/godsarefun-build/localnet-ledger-$(date +%s)
  solana-test-validator --ledger "$LEDGER" --quiet --rpc-port 8899 --url devnet --clone-feature-set \
    --bpf-program "$MPL_CORE" "$BUILD/programs/shrine/tests/fixtures/mpl_core.so" >/dev/null 2>&1 &
  VALIDATOR_PID=$!
  for _ in $(seq 1 60); do solana cluster-version -u "$URL" >/dev/null 2>&1 && break; sleep 1; done
  solana cluster-version -u "$URL" >/dev/null 2>&1 || fail "the local validator did not start"
  solana airdrop 10 "$ADMIN" -u "$URL" >/dev/null || fail "local airdrop failed"
  pass "local rehearsal validator up (pid $VALIDATOR_PID, devnet feature set cloned), admin funded"
  echo "  WARN  the local validator is $(solana-test-validator --version | cut -d' ' -f2); devnet runs $(solana cluster-version -u devnet 2>/dev/null): a newer runtime may refuse what this one accepts (it did for SBPFv0)"
else
  [ "$(solana genesis-hash -u devnet)" = "$DEVNET_GENESIS" ] || fail "-u devnet did not reach devnet (genesis mismatch)"
  pass "devnet confirmed by genesis hash"
fi
solana account -u "$URL" "$MPL_CORE" --output json >/dev/null 2>&1 || fail "Metaplex Core is not on this cluster"
pass "Metaplex Core present"
if feature_active "$SIMD_0500_GATE"; then
  [ "$SO_SBPF" = 3 ] || fail "SIMD-0500 is active here: only SBPF v3 can be deployed, this binary is v$SO_SBPF (build: platform-tools >= 1.56, cargo-build-sbf >= 4.2, --arch v3)"
  pass "SIMD-0500 active: SBPF v3 binary as required (cluster $(solana cluster-version -u "$URL" 2>/dev/null))"
else
  MAX_SBPF=0
  for pair in "1:$SBPF_V1_GATE" "2:$SBPF_V2_GATE" "3:$SBPF_V3_GATE"; do
    v=${pair%%:*}; gate=${pair#*:}
    if feature_active "$gate"; then MAX_SBPF=$v; fi
  done
  [ "$SO_SBPF" -le "$MAX_SBPF" ] || fail "the binary is SBPF v$SO_SBPF but this cluster enables up to v$MAX_SBPF"
  pass "SBPF v$SO_SBPF is enabled on this cluster (max v$MAX_SBPF; SIMD-0500 not active)"
fi

step 5 "Balance"
NEED=$(python3 -c "import subprocess,re; o=subprocess.run(['solana','rent','-u','$URL','$((SO_SIZE + 45))'],capture_output=True,text=True).stdout; r=float(re.search(r'([0-9.]+) SOL',o).group(1)); print(int((r+0.30)*1e9))")
HAVE=$(solana balance -u "$URL" "$ADMIN" --lamports | awk '{print $1}')
[ "$HAVE" -ge "$NEED" ] || fail "admin has $(python3 -c "print($HAVE/1e9)") SOL; needs ≥ $(python3 -c "print(round($NEED/1e9,3))") SOL (programdata rent + 0.3 margin). Faucet: https://faucet.solana.com → $ADMIN"
pass "admin balance $(python3 -c "print($HAVE/1e9)") SOL ≥ $(python3 -c "print(round($NEED/1e9,3))") SOL needed"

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
  --program-id "$PROGRAM_KP" "$SO" >"$BUILD/deploy.log" 2>&1 || { tail -5 "$BUILD/deploy.log"; fail "solana program deploy failed"; }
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
pass "program id, upgrade authority = admin, and the on-chain bytes = the built .so (sha256 ${SO_SHA:0:16}…)"

step 9 "Bootstrap: init_config + init_collection, verified on-chain"
INIT_URL=$URL; [ "$MODE" = localnet ] || INIT_URL=https://api.devnet.solana.com
if [ "$MODE" = localnet ]; then export SHRINE_ALLOW_LOCALNET=1; fi
"$INIT_BIN" "$INIT_URL" "$ADMIN_KP" "$QUOTE" "$TREASURY" | tee "$BUILD/init.log" | sed 's/^/  /'
grep -q '^DONE' "$BUILD/init.log" || fail "the bootstrap did not verify"

step 10 "Record"
if [ "$MODE" = deploy ]; then
  mkdir -p "$OUTBOX"
  REC="$OUTBOX/shrine-devnet-deploy-record-$(date +%H%M).md"
  {
    echo "# shrine devnet deploy record ($(date -Iseconds))"
    echo "- commit: \`$FULL\`"
    echo "- program: \`$PROGRAM_ID\` · shrine.so $SO_SIZE bytes · sha256 \`$SO_SHA\`"
    echo "- upgrade authority = config admin: \`$ADMIN\` · treasury: \`$TREASURY\` · quote signer: \`$QUOTE\`"
    echo "- tests at the commit: $(grep '^test result: ok' "$BUILD/test.log" | awk '{s+=$4} END {print s}') green"
    echo; echo '```'; grep -E '^(PASS|SENT|DONE|INFO)' "$BUILD/init.log"; echo '```'
  } >"$REC"
  pass "record (no secrets): $REC"
fi
echo; echo "DONE ($MODE): deployed and verified on-chain. Program $PROGRAM_ID, admin $ADMIN."
