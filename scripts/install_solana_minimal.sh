#!/usr/bin/env bash
# Minimal Solana toolchain (subset of the official installer): apt deps, Rust, Agave CLI, Anchor 1.1.2 via avm.
# Skips: nvm/Node (system Node 24 stays), yarn, surfpool, global agent skills.
set -u
step(){ echo; echo "=== $1 ==="; }
step "apt deps"
sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq build-essential pkg-config libudev-dev llvm libclang-dev protobuf-compiler libssl-dev || { echo "FAIL apt"; exit 1; }
step "rustup"
if ! command -v rustup >/dev/null 2>&1 && [ ! -x "$HOME/.cargo/bin/rustup" ]; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y || { echo "FAIL rustup"; exit 1; }
fi
. "$HOME/.cargo/env"
rustc --version || { echo "FAIL rustc"; exit 1; }
step "agave (solana cli)"
sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)" || { echo "FAIL agave"; exit 1; }
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
solana --version || { echo "FAIL solana"; exit 1; }
step "avm + anchor 1.1.2"
cargo install --force --git https://github.com/solana-foundation/anchor --tag v1.1.2 avm || { echo "FAIL avm"; exit 1; }
avm install 1.1.2 && avm use 1.1.2 || { echo "FAIL anchor"; exit 1; }
step "versions"
rustc --version; cargo --version; solana --version; anchor --version && echo "ALL PASS"
