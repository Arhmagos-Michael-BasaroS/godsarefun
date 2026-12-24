use anchor_lang::prelude::*;

use crate::state::{MemorialMode, MemorialOffering, VoidReason};

#[event]
pub struct SpaceOpened {
    pub space: Pubkey,
    pub space_id: Pubkey,
    pub grace_mint: Pubkey,
    pub keeper: Pubkey,
    pub is_shrine: bool,
}

#[event]
pub struct ItemListed {
    pub space: Pubkey,
    pub item_id: u64,
    pub creator: Pubkey,
    pub usd_cents: u64,
    pub is_relic: bool,
}

#[event]
pub struct ItemSwitched {
    pub space: Pubkey,
    pub item_id: u64,
    pub active: bool,
}

/// One per `purchase` (freeze v1.16). `each_lamports` went to the artist, and as much again to the keeper: that is Us in a
/// space that names no keeper.
#[event]
pub struct Purchased {
    pub space: Pubkey,
    pub item_id: u64,
    pub buyer: Pubkey,
    pub asset: Pubkey,
    pub usd_cents: u64,
    pub lamports_paid: u64,
    pub each_lamports: u64,
    pub us_lamports: u64,
    /// 1 = Offer, 2 = Gift (0 = Keep ended with freeze v1.17)
    pub destination: u8,
    pub self_purchase: bool,
}

#[event]
pub struct GraceSold {
    pub space: Pubkey,
    pub seller: Pubkey,
    pub grace_in: u64,
    pub lamports_out: u64,
    /// Stays in the curve, behind the coin.
    pub fee_lamports: u64,
}

/// One per daily prayer: a lantern in the sky.
#[event]
pub struct Prayed {
    pub space: Pubkey,
    pub wallet: Pubkey,
    pub day: i64,
    pub effort_granted: u64,
    pub astral_milli: u64,
    pub prayers_total: u64,
}

#[event]
pub struct MemorialOpened {
    pub memorial: Pubkey,
    pub memorial_id: Pubkey,
    pub mode: MemorialMode,
    pub record_hash: [u8; 32],
    pub keeper: Pubkey,
    pub keeper_bps: u16,
}

#[event]
pub struct MemorialChanged {
    pub memorial: Pubkey,
    pub sales_open: bool,
    pub record_hash: [u8; 32],
}

/// Offerings released before this stay released; the rest can only be refunded.
#[event]
pub struct MemorialVoided {
    pub memorial: Pubkey,
    pub reason: VoidReason,
    pub held_lamports: u64,
    pub offerings_held: u64,
}

#[event]
pub struct MemorialCandleLit {
    pub memorial: Pubkey,
    pub wallet: Pubkey,
    pub day: i64,
    pub candles_free: u64,
}

#[event]
pub struct MemorialOffered {
    pub memorial: Pubkey,
    pub buyer: Pubkey,
    pub asset: Pubkey,
    pub kind: MemorialOffering,
    pub lamports: u64,
    pub release_from: i64,
}

#[event]
pub struct MemorialRefunded {
    pub memorial: Pubkey,
    pub buyer: Pubkey,
    pub asset: Pubkey,
    pub lamports: u64,
}

#[event]
pub struct MemorialReleased {
    pub memorial: Pubkey,
    pub asset: Pubkey,
    pub lamports: u64,
    /// The part of `lamports` booked for the keeper; the treasury got the rest.
    pub keeper_lamports: u64,
}

#[event]
pub struct MemorialKeeperPaid {
    pub memorial: Pubkey,
    pub keeper: Pubkey,
    pub lamports: u64,
}

#[event]
pub struct AltarPieceListed {
    pub space: Pubkey,
    pub id: u64,
    pub creator: Pubkey,
    pub cost: u64,
    pub limit: u32,
}

/// The maker's switch and Ours: it can be taken only while `active && !blocked`.
#[event]
pub struct AltarPieceSwitched {
    pub space: Pubkey,
    pub id: u64,
    pub active: bool,
    pub blocked: bool,
}

/// `paid + prayed` is the cost, in whole Grace.
#[event]
pub struct AltarPieceTaken {
    pub space: Pubkey,
    pub id: u64,
    pub visitor: Pubkey,
    pub asset: Pubkey,
    pub paid: u64,
    pub prayed: u64,
    pub taken: u32,
}
