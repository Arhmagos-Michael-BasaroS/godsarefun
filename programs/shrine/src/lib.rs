//! godsare.fun `shrine` (G1, devnet): Spaces (Temples + Token Shrines) with a fixed-supply Grace
//! on a demo curve + an Effort Reserve, the unified shop (offerings and relics as Core NFTs in
//! one collection), and the daily prayer. Architecture: docs/ARCHITECTURE.md §3–§6.
pub mod constants;
pub mod error;
pub mod events;
pub mod grace;
pub mod instructions;
pub mod math;
pub mod quote;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("BdEJT5Mpzuohn79vMoivnUQGDhPAP9nf1GbkC69Fgjur");

#[program]
pub mod shrine {
    use super::*;

    pub fn init_config(
        ctx: Context<InitConfig>,
        treasury: Pubkey,
        quote_signer: Pubkey,
        curve: CurveConfig,
        params: Params,
    ) -> Result<()> {
        instructions::admin::handle_init_config(ctx, treasury, quote_signer, curve, params)
    }

    pub fn update_config(ctx: Context<UpdateConfig>, treasury: Pubkey, quote_signer: Pubkey, params: Params) -> Result<()> {
        instructions::admin::handle_update_config(ctx, treasury, quote_signer, params)
    }

    pub fn init_collection(ctx: Context<InitCollection>, name: String, uri: String) -> Result<()> {
        instructions::admin::handle_init_collection(ctx, name, uri)
    }

    pub fn init_space(ctx: Context<CreateSpace>, space_id: Pubkey, kind: SpaceKind, symbol: String, keeper: Pubkey) -> Result<()> {
        instructions::spaces::handle_init_space(ctx, space_id, kind, symbol, keeper)
    }

    pub fn open_shrine(ctx: Context<OpenShrine>) -> Result<()> {
        instructions::spaces::handle_open_shrine(ctx)
    }

    pub fn list_item(ctx: Context<ListItem>, kind: ItemKind, usd_cents: u64, name: String, uri: String) -> Result<()> {
        instructions::list_item::handle_list_item(ctx, kind, usd_cents, name, uri)
    }

    pub fn sell(ctx: Context<Sell>, grace_in: u64, min_lamports: u64) -> Result<()> {
        instructions::sell::handle_sell(ctx, grace_in, min_lamports)
    }

    pub fn pray(ctx: Context<Pray>) -> Result<()> {
        instructions::pray::handle_pray(ctx)
    }

    pub fn purchase(
        ctx: Context<Purchase>,
        item_id: u64,
        destination: Destination,
        sol_usd_micro: u64,
        quote_expires_at: i64,
        max_lamports: u64,
    ) -> Result<()> {
        instructions::purchase::handle_purchase(ctx, item_id, destination, sol_usd_micro, quote_expires_at, max_lamports)
    }

    pub fn set_item_active(ctx: Context<SetItemActive>, active: bool) -> Result<()> {
        instructions::list_item::handle_set_item_active(ctx, active)
    }

    // ---- The circle (freeze v1.17) ----

    pub fn list_altar_piece(ctx: Context<ListAltarPiece>, cost: u64, limit: u32, name: String, uri: String) -> Result<()> {
        instructions::altar::handle_list_altar_piece(ctx, cost, limit, name, uri)
    }

    pub fn take_for_altar(ctx: Context<TakeForAltar>) -> Result<()> {
        instructions::altar::handle_take_for_altar(ctx)
    }

    pub fn set_altar_piece_active(ctx: Context<SetAltarPieceActive>, active: bool) -> Result<()> {
        instructions::altar::handle_set_altar_piece_active(ctx, active)
    }

    // ---- Memorials (freeze v1.15) ----

    pub fn set_memorial_goods(ctx: Context<SetMemorialGoods>, candle: MemorialGood, incense: MemorialGood) -> Result<()> {
        instructions::memorial::handle_set_memorial_goods(ctx, candle, incense)
    }

    pub fn open_memorial(
        ctx: Context<OpenMemorial>,
        memorial_id: Pubkey,
        mode: MemorialMode,
        record_hash: [u8; 32],
        keeper: Pubkey,
        keeper_bps: u16,
    ) -> Result<()> {
        instructions::memorial::handle_open_memorial(ctx, memorial_id, mode, record_hash, keeper, keeper_bps)
    }

    pub fn set_memorial(ctx: Context<ManageMemorial>, sales_open: Option<bool>, record_hash: Option<[u8; 32]>) -> Result<()> {
        instructions::memorial::handle_set_memorial(ctx, sales_open, record_hash)
    }

    pub fn void_memorial(ctx: Context<ManageMemorial>, reason: VoidReason) -> Result<()> {
        instructions::memorial::handle_void_memorial(ctx, reason)
    }

    pub fn light_candle(ctx: Context<LightCandle>) -> Result<()> {
        instructions::memorial::handle_light_candle(ctx)
    }

    pub fn offer_at_memorial(
        ctx: Context<OfferAtMemorial>,
        kind: MemorialOffering,
        sol_usd_micro: u64,
        quote_expires_at: i64,
        max_lamports: u64,
    ) -> Result<()> {
        instructions::memorial::handle_offer_at_memorial(ctx, kind, sol_usd_micro, quote_expires_at, max_lamports)
    }

    pub fn refund_offering(ctx: Context<RefundOffering>) -> Result<()> {
        instructions::memorial::handle_refund_offering(ctx)
    }

    pub fn release_offering(ctx: Context<ReleaseOffering>) -> Result<()> {
        instructions::memorial::handle_release_offering(ctx)
    }

    pub fn claim_keeper_share(ctx: Context<ClaimKeeperShare>) -> Result<()> {
        instructions::memorial::handle_claim_keeper_share(ctx)
    }
}
