use anchor_lang::prelude::*;

use crate::state::{CurveConfig, Params};

pub const SEED_CONFIG: &[u8] = b"config";
/// The PDA that is the Core collection's update authority and signs relic mints (S0-1).
pub const SEED_AUTHORITY: &[u8] = b"authority";
pub const SEED_SPACE: &[u8] = b"space";
pub const SEED_GRACE: &[u8] = b"grace";
pub const SEED_CURVE_VAULT: &[u8] = b"curve_vault";
pub const SEED_RESERVE_VAULT: &[u8] = b"reserve_vault";
pub const SEED_TITHE_VAULT: &[u8] = b"tithe_vault";
pub const SEED_ITEM: &[u8] = b"item";
pub const SEED_CREATOR: &[u8] = b"creator";
pub const SEED_WORSHIPPER: &[u8] = b"worshipper";
// The circle (freeze v1.17).
pub const SEED_ALTAR_PIECE: &[u8] = b"altar_piece";
pub const SEED_PURSE: &[u8] = b"purse";
pub const SEED_PULL: &[u8] = b"pull";
// Memorials (freeze v1.15): their own accounts, never a SpaceState.
pub const SEED_MEMORIAL_CONFIG: &[u8] = b"memorial_config";
pub const SEED_MEMORIAL: &[u8] = b"memorial";
pub const SEED_MEMORIAL_ESCROW: &[u8] = b"memorial_escrow";
pub const SEED_MEMORIAL_RECEIPT: &[u8] = b"memorial_receipt";
pub const SEED_VIGIL: &[u8] = b"vigil";

/// S0 rule 2: the Core id written with Anchor's own macro (two solana-pubkey versions coexist).
pub const MPL_CORE_ID: Pubkey = pubkey!("CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d");
pub const ED25519_PROGRAM_ID: Pubkey = pubkey!("Ed25519SigVerify111111111111111111111111111");
pub const INSTRUCTIONS_SYSVAR_ID: Pubkey = pubkey!("Sysvar1nstructions1111111111111111111111111");
pub const SPL_TOKEN_2022_ID: Pubkey = pubkey!("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");

pub const GRACE_DECIMALS: u8 = 6;
pub const SECONDS_PER_DAY: i64 = 86_400;
/// How long the price of an offering at a memorial waits before its release: time to notice a false report, not time to
/// reconsider (a sale is final). Copied into each receipt as a date.
pub const MEMORIAL_WAIT_SECONDS: i64 = 3 * SECONDS_PER_DAY;
/// And nothing at all is released in a memorial's first week, so an invented event found by then pays nobody.
pub const MEMORIAL_FIRST_WEEK_SECONDS: i64 = 7 * SECONDS_PER_DAY;
/// Stands in the link of both goods, and becomes the start of the memorial's id at each offering.
pub const MEMORIAL_ID_MARK: &str = "{id}";
/// A keeper's share can't be more than half.
pub const MEMORIAL_MAX_KEEPER_BPS: u16 = 5_000;
/// Ours, put into each memorial's escrow when it opens and never paid out (0.01 SOL). The network refuses any payout
/// that leaves an account under its CURRENT rent, and rent moves (6,960 lamports per byte until early December 2026,
/// 2,575 on the 19th). This covers about 56,000 per byte; above that, anyone can add lamports to the escrow.
pub const MEMORIAL_ESCROW_BASE: u64 = 10_000_000;

/// The least a piece for the Altar may cost: as much Grace as $1 of offerings brings.
pub const MIN_ALTAR_COST: u64 = 10_000;
/// Every piece ends: nobody can list an endless series.
pub const MAX_ALTAR_LIMIT: u32 = 10_000;

// The signed SOL/USD quote: b"godsarefun:solusd:v1" ‖ sol_usd_micro (u64 LE) ‖ expires_at (i64 LE).
pub const QUOTE_DOMAIN: &[u8; 20] = b"godsarefun:solusd:v1";
pub const QUOTE_MSG_LEN: usize = 36;
/// A quote may not be valid for longer than this (limits replay of an old rate).
pub const MAX_QUOTE_TTL_S: i64 = 300;
pub const MIN_SOL_USD_MICRO: u64 = 1_000_000; // $1
pub const MAX_SOL_USD_MICRO: u64 = 100_000_000_000; // $100,000

pub const MAX_USD_CENTS: u64 = 100_000_000; // $1M per item
pub const MAX_SYMBOL_LEN: usize = 10;
pub const MAX_NAME_LEN: usize = 32;
pub const MAX_URI_LEN: usize = 200;

/// Where a new coin's price starts: the curve behaves as if this much SOL were already in it. More = a calmer coin.
pub const V_SOL0: u64 = 300_000_000_000;

/// The one curve (Stilgariel, 2026-12-22): 1B Grace (6 decimals) = 800M on the curve + 200M Effort Reserve. The curve
/// starts with exactly the coins it can sell, so it never sells out. `fee_bps` is what a sale of Grace leaves in the curve.
/// Every new space takes this constant at its opening; the spaces opened before keep the curve stored in them (30 SOL,
/// 1.1B), and the copy in `Config` is not used any more.
pub const CURVE: CurveConfig = CurveConfig {
    supply_raw: 1_000_000_000_000_000,
    reserve_bps: 2_000,
    curve_tokens: 800_000_000_000_000,
    reserve_tokens: 200_000_000_000_000,
    v_sol0: V_SOL0,
    v_tok0: 800_000_000_000_000,
    fee_bps: 100,
};

/// The St1 defaults for the tunables.
pub const DEFAULT_PARAMS: Params = Params {
    burn_bps: 500,
    tithe_bps: 500,
    keeper_bps: 500,
    effort_per_prayer: 1_000_000_000,
    daily_effort_cap: 200_000_000_000,
    astral_per_prayer_milli: 5_000,
    prayer_power_cents: 10,
};

pub const MIN_BURN_BPS: u16 = 500;
pub const MAX_RESERVE_BPS: u16 = 3_000;

// The invariants, asserted at COMPILE TIME so a future edit can't drift (Stilgariel, 2026-12-04).
const _: () = assert!(CURVE.curve_tokens + CURVE.reserve_tokens == CURVE.supply_raw);
const _: () = assert!(CURVE.v_tok0 >= CURVE.curve_tokens);
const _: () = assert!(CURVE.reserve_bps <= MAX_RESERVE_BPS);
const _: () = assert!(CURVE.reserve_tokens as u128 * 10_000 == CURVE.supply_raw as u128 * CURVE.reserve_bps as u128);
const _: () = assert!(DEFAULT_PARAMS.burn_bps >= MIN_BURN_BPS);
const _: () = assert!(DEFAULT_PARAMS.daily_effort_cap >= DEFAULT_PARAMS.effort_per_prayer);
