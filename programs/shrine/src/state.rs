use anchor_lang::prelude::*;

/// The curve and supply of a space's Grace. G1 has exactly ONE whitelisted config (`CURVE`):
/// caller-chosen curves let a launcher set a tiny v_sol0 and front-run the next buyer
/// (St1 addendum v1.11, Thoth 2026-12-04). Eternal may whitelist more.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub struct CurveConfig {
    pub supply_raw: u64,
    pub reserve_bps: u16,
    pub curve_tokens: u64,
    pub reserve_tokens: u64,
    pub v_sol0: u64,
    pub v_tok0: u64,
    pub fee_bps: u16,
}

/// The tunable G1 numbers (St1), set by the admin and validated in `Params::validate`.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub struct Params {
    pub burn_bps: u16,
    pub tithe_bps: u16,
    pub keeper_bps: u16,
    pub effort_per_prayer: u64,
    pub daily_effort_cap: u64,
    pub astral_per_prayer_milli: u64,
    pub prayer_power_cents: u64,
}

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    /// Receives the SOL fee and the platform's Grace share.
    pub treasury: Pubkey,
    /// The Worker's ed25519 key that signs SOL/USD quotes.
    pub quote_signer: Pubkey,
    /// The "godsarefun Relics" Core collection (Pubkey::default until `init_collection`).
    pub collection: Pubkey,
    pub curve: CurveConfig,
    pub params: Params,
    pub bump: u8,
    pub authority_bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum SpaceKind {
    Temple,
    Shrine,
}

/// 30 daily buckets (UTC days) for rolling 30-day sums: the live measure and the Blessing base.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub struct Ring30 {
    pub day: i64,
    pub buckets: [u64; 30],
}

impl Default for Ring30 {
    fn default() -> Self {
        Self { day: 0, buckets: [0; 30] }
    }
}

impl Ring30 {
    fn roll(&mut self, today: i64) {
        if today <= self.day {
            return;
        }
        if today - self.day >= 30 {
            self.buckets = [0; 30];
        } else {
            for d in (self.day + 1)..=today {
                self.buckets[d.rem_euclid(30) as usize] = 0;
            }
        }
        self.day = today;
    }

    pub fn add(&mut self, today: i64, amount: u64) {
        self.roll(today);
        let i = today.rem_euclid(30) as usize;
        self.buckets[i] = self.buckets[i].saturating_add(amount);
    }

    pub fn sum(&self, today: i64) -> u64 {
        let mut c = *self;
        c.roll(today);
        c.buckets.iter().fold(0u64, |a, b| a.saturating_add(*b))
    }
}

#[account]
#[derive(InitSpace)]
pub struct SpaceState {
    pub opened: bool,
    pub bump: u8,
    pub kind: SpaceKind,
    /// Pubkey::default() = no keeper (G1 Token Shrines): the keeper share burns.
    pub keeper: Pubkey,
    /// The PDA seed: the token mint for Token Shrines, an id for Temples/other Shrines.
    pub space_id: Pubkey,
    pub grace_mint: Pubkey,
    #[max_len(10)]
    pub symbol: String,
    pub curve: CurveConfig,
    pub params: Params,
    // The demo curve (virtual reserves) + the real SOL it holds (kept in this account's lamports).
    pub v_sol: u64,
    pub v_tok: u64,
    pub sol_reserve: u64,
    pub tokens_sold: u64,
    // The Effort Reserve: promises never exceed the balance.
    pub reserve_committed: u64,
    pub effort_day: i64,
    pub effort_today: u64,
    // The shop: items are 0..next_item_id (enumerable from RPC, no indexer).
    pub next_item_id: u64,
    // Power (USD cents).
    pub tp_cents: u64,
    pub paid_cents_total: u64,
    pub prayers_total: u64,
    pub burned_raw: u64,
    pub paid_30d: Ring30,
    pub prayer_cents_30d: Ring30,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum ItemKind {
    Offering,
    Relic,
}

/// Where the bought NFT goes. The owner is DERIVED from this, never taken from the caller (S0-2).
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum Destination {
    /// To the buyer's wallet (My Altar).
    Keep,
    /// An offering given into the space (it burns for its lifetime, then stays as an ember).
    Offer,
    /// A relic gifted to the space (Giver rank).
    Gift,
}

impl Destination {
    pub fn valid_for(self, kind: ItemKind) -> bool {
        matches!(
            (kind, self),
            (_, Destination::Keep) | (ItemKind::Offering, Destination::Offer) | (ItemKind::Relic, Destination::Gift)
        )
    }
}

#[account]
#[derive(InitSpace)]
pub struct Item {
    pub bump: u8,
    pub space: Pubkey,
    pub item_id: u64,
    pub kind: ItemKind,
    pub usd_cents: u64,
    pub creator: Pubkey,
    #[max_len(32)]
    pub name: String,
    #[max_len(200)]
    pub uri: String,
    pub sold: u64,
    pub active: bool,
}

/// A creator's platform-wide lifetime USD-at-sale (non-self sales), for the marginal bands.
#[account]
#[derive(InitSpace)]
pub struct Creator {
    pub bump: u8,
    pub wallet: Pubkey,
    pub lifetime_cents: u64,
}

#[account]
#[derive(InitSpace)]
pub struct Worshipper {
    pub bump: u8,
    pub space: Pubkey,
    pub wallet: Pubkey,
    pub last_prayer_day: i64,
    pub prayers: u64,
    /// Effort Grace promised from the reserve. G1: never withdrawn (burn-only spend is SHOULD).
    pub unvested_effort: u64,
    pub astral_milli: u64,
    pub paid_cents_total: u64,
    /// Paid offerings at this space, last 30 days: the Blessing base (excludes self-purchases).
    pub paid_30d: Ring30,
}
