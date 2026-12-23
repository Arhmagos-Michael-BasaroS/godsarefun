use anchor_lang::prelude::*;
use mpl_core::instructions::CreateCollectionV2CpiBuilder;

use crate::constants::*;
use crate::error::ShrineError;
use crate::state::*;

pub fn validate_params(p: &Params) -> Result<()> {
    require!(p.burn_bps >= MIN_BURN_BPS && p.burn_bps <= 2_000, ShrineError::InvalidParams);
    require!(p.tithe_bps <= 2_000, ShrineError::InvalidParams);
    require!(p.keeper_bps <= 2_000, ShrineError::InvalidParams);
    require!(p.burn_bps as u32 + p.tithe_bps as u32 <= 5_000, ShrineError::InvalidParams);
    require!(p.effort_per_prayer > 0, ShrineError::InvalidParams);
    require!(p.daily_effort_cap >= p.effort_per_prayer, ShrineError::InvalidParams);
    require!(p.daily_effort_cap <= CURVE.reserve_tokens, ShrineError::InvalidParams);
    require!(p.prayer_power_cents <= 100, ShrineError::InvalidParams);
    Ok(())
}

#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [SEED_CONFIG], bump)]
    pub config: Account<'info, Config>,
    /// CHECK: the authority PDA holds no data; only its address and bump are recorded.
    #[account(seeds = [SEED_AUTHORITY], bump)]
    pub authority: UncheckedAccount<'info>,
    /// The program itself, to find its ProgramData. Only the program's UPGRADE AUTHORITY may
    /// initialize the config, so nobody can front-run the deploy and take the treasury and the
    /// quote key (automated security review of efb2961, 2026-12-04).
    #[account(constraint = program.programdata_address()? == Some(program_data.key()) @ ShrineError::Unauthorized)]
    pub program: Program<'info, crate::program::Shrine>,
    #[account(constraint = program_data.upgrade_authority_address == Some(admin.key()) @ ShrineError::Unauthorized)]
    pub program_data: Account<'info, ProgramData>,
    pub system_program: Program<'info, System>,
}

pub fn handle_init_config(
    ctx: Context<InitConfig>,
    treasury: Pubkey,
    quote_signer: Pubkey,
    curve: CurveConfig,
    params: Params,
) -> Result<()> {
    // St1 addendum v1.11: the curve is the one whitelisted config, never caller input.
    require!(curve == CURVE, ShrineError::NonDefaultCurve);
    validate_params(&params)?;
    require!(treasury != Pubkey::default() && quote_signer != Pubkey::default(), ShrineError::InvalidParams);
    let c = &mut ctx.accounts.config;
    c.admin = ctx.accounts.admin.key();
    c.treasury = treasury;
    c.quote_signer = quote_signer;
    c.collection = Pubkey::default();
    c.curve = curve;
    c.params = params;
    c.bump = ctx.bumps.config;
    c.authority_bump = ctx.bumps.authority;
    Ok(())
}

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [SEED_CONFIG], bump = config.bump, has_one = admin @ ShrineError::Unauthorized)]
    pub config: Account<'info, Config>,
}

/// Rotate the treasury or the Worker's quote key, or retune the params for NEW spaces
/// (existing spaces keep the params they were opened with).
pub fn handle_update_config(ctx: Context<UpdateConfig>, treasury: Pubkey, quote_signer: Pubkey, params: Params) -> Result<()> {
    validate_params(&params)?;
    require!(treasury != Pubkey::default() && quote_signer != Pubkey::default(), ShrineError::InvalidParams);
    let c = &mut ctx.accounts.config;
    c.treasury = treasury;
    c.quote_signer = quote_signer;
    c.params = params;
    Ok(())
}

#[derive(Accounts)]
pub struct InitCollection<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(mut, seeds = [SEED_CONFIG], bump = config.bump, has_one = admin @ ShrineError::Unauthorized)]
    pub config: Account<'info, Config>,
    /// The new Core collection account (a fresh keypair that signs its own creation).
    #[account(mut)]
    pub collection: Signer<'info>,
    /// CHECK: the program's authority PDA, recorded as the collection's update authority.
    #[account(seeds = [SEED_AUTHORITY], bump = config.authority_bump)]
    pub authority: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
    /// CHECK: pinned to the Metaplex Core program id.
    #[account(address = MPL_CORE_ID)]
    pub mpl_core_program: UncheckedAccount<'info>,
}

/// Create the "godsarefun Relics" Core collection with the program's PDA as its update authority.
/// Every offering and relic is minted INTO it by `purchase` (S0-1), so My Altar can trust membership.
pub fn handle_init_collection(ctx: Context<InitCollection>, name: String, uri: String) -> Result<()> {
    require!(ctx.accounts.config.collection == Pubkey::default(), ShrineError::CollectionAlreadySet);
    require!(!name.trim().is_empty() && name.len() <= MAX_NAME_LEN, ShrineError::InvalidName);
    require!(crate::instructions::list_item::uri_ok(&uri), ShrineError::InvalidUri);
    CreateCollectionV2CpiBuilder::new(&ctx.accounts.mpl_core_program.to_account_info())
        .collection(&ctx.accounts.collection.to_account_info())
        .update_authority(Some(&ctx.accounts.authority.to_account_info()))
        .payer(&ctx.accounts.admin.to_account_info())
        .system_program(&ctx.accounts.system_program.to_account_info())
        .name(name)
        .uri(uri)
        .invoke()?;
    ctx.accounts.config.collection = ctx.accounts.collection.key();
    Ok(())
}
