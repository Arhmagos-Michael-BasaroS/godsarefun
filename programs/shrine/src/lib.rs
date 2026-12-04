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

    pub fn buy<'info>(
        ctx: Context<'info, Buy<'info>>,
        item_id: u64,
        destination: Destination,
        sol_usd_micro: u64,
        quote_expires_at: i64,
        max_lamports: u64,
    ) -> Result<()> {
        instructions::buy::handle_buy(ctx, item_id, destination, sol_usd_micro, quote_expires_at, max_lamports)
    }

    pub fn sell(ctx: Context<Sell>, grace_in: u64, min_lamports: u64) -> Result<()> {
        instructions::sell::handle_sell(ctx, grace_in, min_lamports)
    }

    pub fn pray(ctx: Context<Pray>) -> Result<()> {
        instructions::pray::handle_pray(ctx)
    }
}
