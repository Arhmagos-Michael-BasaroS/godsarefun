pub mod constants;
pub mod error;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("9FSLBdwBT9Wo8hUDmX9YcQMdEZJnL3Hz8S4Gst8GNMHt");

#[program]
pub mod mplcore_spike {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        crate::instructions::initialize::handle_initialize(ctx)
    }

    pub fn increment(ctx: Context<Increment>) -> Result<()> {
        crate::instructions::increment::handle_increment(ctx)
    }

    pub fn mint_relic(ctx: Context<MintRelic>, name: String, uri: String) -> Result<()> {
        crate::instructions::mint_relic::handle_mint_relic(ctx, name, uri)
    }
}
