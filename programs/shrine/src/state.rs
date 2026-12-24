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
    /// To the buyer's wallet. Refused since freeze v1.17: only Grace brings pieces to an Altar. It keeps its place, so that no
    /// other number moves.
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
            (ItemKind::Offering, Destination::Offer) | (ItemKind::Relic, Destination::Gift)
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

/// A piece for the Altar. It costs Grace of its space and no SOL, so its maker is paid only by the offerings around it.
#[account]
#[derive(InitSpace)]
pub struct AltarPiece {
    pub bump: u8,
    pub space: Pubkey,
    /// From the space's one counter (`next_item_id`), which it shares with the items.
    pub id: u64,
    pub creator: Pubkey,
    /// In whole Grace.
    pub cost: u64,
    /// How many there will ever be, and how many are gone.
    pub limit: u32,
    pub taken: u32,
    /// The maker's switch.
    pub active: bool,
    /// Ours, for a takedown.
    pub blocked: bool,
    /// Reserved for rarity: always 0 today.
    pub tier: u8,
    #[max_len(32)]
    pub name: String,
    #[max_len(200)]
    pub uri: String,
    pub _reserved: [u8; 32],
}

/// What a visitor has spent in one space, in whole Grace. What they have left is `math::grace_left` of their `Worshipper` record
/// and this. There must never be a way to close it.
#[account]
#[derive(InitSpace)]
pub struct Purse {
    pub bump: u8,
    pub space: Pubkey,
    pub wallet: Pubkey,
    pub spent_paid: u64,
    pub spent_prayer: u64,
    pub _reserved: [u8; 32],
}

/// How much Grace other people spent on one maker's pieces in one space. Nothing reads it yet: it counts from the first day, so
/// that a later rule can start from real numbers.
#[account]
#[derive(InitSpace)]
pub struct Pull {
    pub bump: u8,
    pub space: Pubkey,
    pub creator: Pubkey,
    pub paid: u64,
    pub prayed: u64,
    pub _reserved: [u8; 32],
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

// ───────────────────────────────────────────── Memorials (freeze v1.15)
//
// Their own account types, NOT a third `SpaceKind`: `purchase`, `sell`, `pray` and `list_item` refuse a memorial by its
// type, so "no Grace, no curve, no tithe, no ranking, no third-party items" needs no guard that someone could forget.

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum MemorialMode {
    Event,
    PublicFigure,
    /// Reserved: family memorials need their own privacy design first.
    Family,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum MemorialStatus {
    Open,
    /// One way. Offerings still in escrow can only go back to their buyers, with no deadline.
    Voided,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum VoidReason {
    FalseReport,
    FamilyRequest,
    EstateRequest,
    LegalRequest,
    Other,
}

/// The only two things a memorial sells. Plain goods: nobody's name is on them.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum MemorialOffering {
    Candle,
    Incense,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, PartialEq, Eq, InitSpace, Debug)]
pub struct MemorialGood {
    pub usd_cents: u64,
    #[max_len(32)]
    pub name: String,
    #[max_len(200)]
    pub uri: String,
}

/// One for the whole program, apart from `Config`, so the live Config account never changes size.
#[account]
#[derive(InitSpace)]
pub struct MemorialConfig {
    pub bump: u8,
    pub candle: MemorialGood,
    pub incense: MemorialGood,
    pub _reserved: [u8; 64],
}

#[account]
#[derive(InitSpace)]
pub struct Memorial {
    pub bump: u8,
    /// The PDA seed.
    pub memorial_id: Pubkey,
    pub mode: MemorialMode,
    pub status: MemorialStatus,
    pub void_reason: Option<VoidReason>,
    /// sha256 of the off-chain record (the title and the two sources). No name or title is ever written on-chain: it
    /// could never be taken back when a family asks.
    pub record_hash: [u8; 32],
    pub sales_open: bool,
    pub opened_at: i64,
    /// Free candles, not people: one person can use many wallets.
    pub candles_free: u64,
    /// Open receipts, and the lamports owed on them.
    pub offerings_held: u64,
    pub held_lamports: u64,
    pub offerings_released: u64,
    /// Reserved. Always empty and 0, and no instruction can set them: no charity claim until a named charity and the
    /// transfer path exist (freeze v1.15, guard 3).
    pub charity: Pubkey,
    pub charity_bps: u16,
    /// Who opened the page and looks after it, and that person's part of each release. Set at opening, never changed.
    /// No keeper = the default address and 0. A lost wallet's share stays in the escrow.
    pub keeper: Pubkey,
    pub keeper_bps: u16,
    /// Booked by releases, not collected yet. It stays the keeper's when the memorial is closed.
    pub keeper_due: u64,
    pub _reserved: [u8; 22],
}

/// Holds the buyers' lamports. Payouts are computed from receipts, NEVER from this balance: anyone can send lamports here.
#[account]
#[derive(InitSpace)]
pub struct MemorialEscrow {
    pub bump: u8,
    pub memorial: Pubkey,
    /// Ours, not the buyers': at least `MEMORIAL_ESCROW_BASE`, so that rent can rise without blocking a payout.
    pub base_lamports: u64,
}

/// One per purchase. It is closed by exactly one of `refund_offering` or `release_offering`.
///
/// Who shares is fixed at the moment of the sale. This receipt stores no parties, and needs none, because the memorial's
/// keeper and share are set once at opening. A version in which parties can change (claims) must write a NEW receipt type
/// that stores them, and must keep releasing these receipts under this rule.
#[account]
#[derive(InitSpace)]
pub struct MemorialReceipt {
    pub bump: u8,
    pub memorial: Pubkey,
    pub asset: Pubkey,
    pub buyer: Pubkey,
    pub kind: MemorialOffering,
    /// The exact price paid. A refund returns this; the network's own costs can't be returned.
    pub lamports: u64,
    pub paid_at: i64,
    /// Released from this second on: the later of the sale + 3 days and the opening + 7 days. Fixed at purchase, never recomputed. A refund needs a closed memorial, not a date.
    pub release_from: i64,
}

#[account]
#[derive(InitSpace)]
pub struct MemorialVigil {
    pub bump: u8,
    pub memorial: Pubkey,
    pub wallet: Pubkey,
    pub last_day: i64,
    pub candles: u64,
}
