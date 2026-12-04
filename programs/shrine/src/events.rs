use anchor_lang::prelude::*;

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

/// One per purchase: the app lights the sky and the Altar from these.
#[event]
pub struct Offered {
    pub space: Pubkey,
    pub item_id: u64,
    pub buyer: Pubkey,
    pub asset: Pubkey,
    pub usd_cents: u64,
    pub lamports_paid: u64,
    pub fee_lamports: u64,
    pub grace_out: u64,
    pub burned: u64,
    /// 0 = Keep, 1 = Offer, 2 = Gift
    pub destination: u8,
    /// Buyer = the item's creator or the space's keeper: no TP, no Blessing base (St1-F2).
    pub self_purchase: bool,
}

#[event]
pub struct GraceSold {
    pub space: Pubkey,
    pub seller: Pubkey,
    pub grace_in: u64,
    pub lamports_out: u64,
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
