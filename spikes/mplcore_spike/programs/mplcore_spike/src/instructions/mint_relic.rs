//! Spike S0 (2026-12-04, Thoth): can an Anchor 1.x program mint a Metaplex Core asset via CPI?
//! If this builds and passes the LiteSVM test, the godsarefun `shrine::buy` can mint relics and
//! offering NFTs directly (no Worker co-sign fallback needed).
use anchor_lang::prelude::*;
use mpl_core::instructions::CreateV2CpiBuilder;

/// The Metaplex Core program id (written with Anchor's own Pubkey type, to avoid a pubkey-version clash).
pub const MPL_CORE_ID: Pubkey = pubkey!("CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d");

#[derive(Accounts)]
pub struct MintRelic<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// The new Core asset account (a fresh keypair, signs its own creation).
    #[account(mut)]
    pub asset: Signer<'info>,
    /// CHECK: any wallet may receive the relic ("Keep") or a space PDA ("Offer/Gift").
    pub owner: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
    /// CHECK: pinned to the Metaplex Core program id.
    #[account(address = MPL_CORE_ID)]
    pub mpl_core_program: UncheckedAccount<'info>,
}

pub fn handle_mint_relic(ctx: Context<MintRelic>, name: String, uri: String) -> Result<()> {
    if name.is_empty() || name.len() > 32 || uri.len() > 200 {
        return Err(ProgramError::InvalidArgument.into());
    }
    CreateV2CpiBuilder::new(&ctx.accounts.mpl_core_program.to_account_info())
        .asset(&ctx.accounts.asset.to_account_info())
        .payer(&ctx.accounts.payer.to_account_info())
        .owner(Some(&ctx.accounts.owner.to_account_info()))
        .system_program(&ctx.accounts.system_program.to_account_info())
        .name(name)
        .uri(uri)
        .invoke()?;
    msg!("relic minted via mpl-core CPI");
    Ok(())
}
