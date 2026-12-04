use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token};

use crate::constants::*;
use crate::error::ShrineError;
use crate::events::SpaceOpened;
use crate::grace::{open_space, GraceAccounts, GraceBumps};
use crate::state::*;

/// `init_space`: a Temple (or a non-token Shrine) created by the admin in G1 (St1 addendum v1.11:
/// no caller-chosen curve, supply or reserve). The keeper earns the keeper share.
#[derive(Accounts)]
#[instruction(space_id: Pubkey)]
pub struct CreateSpace<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [SEED_CONFIG], bump = config.bump, has_one = admin @ ShrineError::Unauthorized)]
    pub config: Box<Account<'info, Config>>,
    #[account(init, payer = admin, space = 8 + SpaceState::INIT_SPACE, seeds = [SEED_SPACE, space_id.as_ref()], bump)]
    pub space_state: Box<Account<'info, SpaceState>>,
    /// CHECK: created and initialized in the handler at this PDA.
    #[account(mut, seeds = [SEED_GRACE, space_state.key().as_ref()], bump)]
    pub grace_mint: UncheckedAccount<'info>,
    /// CHECK: created and initialized in the handler at this PDA.
    #[account(mut, seeds = [SEED_CURVE_VAULT, space_state.key().as_ref()], bump)]
    pub curve_vault: UncheckedAccount<'info>,
    /// CHECK: created and initialized in the handler at this PDA.
    #[account(mut, seeds = [SEED_RESERVE_VAULT, space_state.key().as_ref()], bump)]
    pub reserve_vault: UncheckedAccount<'info>,
    /// CHECK: created and initialized in the handler at this PDA.
    #[account(mut, seeds = [SEED_TITHE_VAULT, space_state.key().as_ref()], bump)]
    pub tithe_vault: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_init_space(
    ctx: Context<CreateSpace>,
    space_id: Pubkey,
    kind: SpaceKind,
    symbol: String,
    keeper: Pubkey,
) -> Result<()> {
    let sym = symbol.trim().to_string();
    require!(!sym.is_empty() && sym.len() <= MAX_SYMBOL_LEN, ShrineError::InvalidSymbol);
    let (payer, space_ai, mint_ai, cv, rv, tv) = (
        ctx.accounts.admin.to_account_info(),
        ctx.accounts.space_state.to_account_info(),
        ctx.accounts.grace_mint.to_account_info(),
        ctx.accounts.curve_vault.to_account_info(),
        ctx.accounts.reserve_vault.to_account_info(),
        ctx.accounts.tithe_vault.to_account_info(),
    );
    let accounts = GraceAccounts {
        payer: &payer,
        space: &space_ai,
        grace_mint: &mint_ai,
        curve_vault: &cv,
        reserve_vault: &rv,
        tithe_vault: &tv,
    };
    let bumps = GraceBumps {
        space: ctx.bumps.space_state,
        grace_mint: ctx.bumps.grace_mint,
        curve_vault: ctx.bumps.curve_vault,
        reserve_vault: ctx.bumps.reserve_vault,
        tithe_vault: ctx.bumps.tithe_vault,
    };
    let config = (**ctx.accounts.config).clone();
    let space_key = space_ai.key();
    let grace_key = mint_ai.key();
    open_space(&mut ctx.accounts.space_state, accounts, bumps, kind, keeper, space_id, sym, &config)?;
    emit!(SpaceOpened { space: space_key, space_id, grace_mint: grace_key, keeper, is_shrine: kind == SpaceKind::Shrine });
    Ok(())
}

/// `open_shrine`: a Token Shrine opens on first use (freeze v1.11 §10). Anyone may open it, the
/// visitor pays the rent, and it's idempotent: an already-open Shrine is a no-op, so the client
/// can prepend it to the first Pray or buy without checking. No keeper → the keeper share burns.
#[derive(Accounts)]
pub struct OpenShrine<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(seeds = [SEED_CONFIG], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    /// CHECK: must be a mint owned by SPL Token or Token-2022 (checked in the handler).
    pub token_mint: UncheckedAccount<'info>,
    #[account(
        init_if_needed,
        payer = payer,
        space = 8 + SpaceState::INIT_SPACE,
        seeds = [SEED_SPACE, token_mint.key().as_ref()],
        bump
    )]
    pub space_state: Box<Account<'info, SpaceState>>,
    /// CHECK: created and initialized in the handler at this PDA (untouched if already open).
    #[account(mut, seeds = [SEED_GRACE, space_state.key().as_ref()], bump)]
    pub grace_mint: UncheckedAccount<'info>,
    /// CHECK: as above.
    #[account(mut, seeds = [SEED_CURVE_VAULT, space_state.key().as_ref()], bump)]
    pub curve_vault: UncheckedAccount<'info>,
    /// CHECK: as above.
    #[account(mut, seeds = [SEED_RESERVE_VAULT, space_state.key().as_ref()], bump)]
    pub reserve_vault: UncheckedAccount<'info>,
    /// CHECK: as above.
    #[account(mut, seeds = [SEED_TITHE_VAULT, space_state.key().as_ref()], bump)]
    pub tithe_vault: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

/// A classic SPL mint is 82 bytes; a Token-2022 mint is 82 bytes plus extensions (with the
/// account-type byte at offset 165). Byte 45 = is_initialized.
fn is_token_mint(info: &AccountInfo) -> bool {
    let owner = info.owner;
    let data = match info.try_borrow_data() {
        Ok(d) => d,
        Err(_) => return false,
    };
    if *owner == token::ID {
        data.len() == 82 && data[45] == 1
    } else if owner.to_bytes() == SPL_TOKEN_2022_ID.to_bytes() {
        (data.len() == 82 || (data.len() > 165 && data[165] == 1)) && data[45] == 1
    } else {
        false
    }
}

pub fn handle_open_shrine(ctx: Context<OpenShrine>) -> Result<()> {
    if ctx.accounts.space_state.opened {
        return Ok(()); // idempotent
    }
    require!(is_token_mint(&ctx.accounts.token_mint.to_account_info()), ShrineError::NotATokenMint);
    let token_mint = ctx.accounts.token_mint.key();
    let (payer, space_ai, mint_ai, cv, rv, tv) = (
        ctx.accounts.payer.to_account_info(),
        ctx.accounts.space_state.to_account_info(),
        ctx.accounts.grace_mint.to_account_info(),
        ctx.accounts.curve_vault.to_account_info(),
        ctx.accounts.reserve_vault.to_account_info(),
        ctx.accounts.tithe_vault.to_account_info(),
    );
    let accounts = GraceAccounts {
        payer: &payer,
        space: &space_ai,
        grace_mint: &mint_ai,
        curve_vault: &cv,
        reserve_vault: &rv,
        tithe_vault: &tv,
    };
    let bumps = GraceBumps {
        space: ctx.bumps.space_state,
        grace_mint: ctx.bumps.grace_mint,
        curve_vault: ctx.bumps.curve_vault,
        reserve_vault: ctx.bumps.reserve_vault,
        tithe_vault: ctx.bumps.tithe_vault,
    };
    let config = (**ctx.accounts.config).clone();
    let space_key = space_ai.key();
    let grace_key = mint_ai.key();
    open_space(
        &mut ctx.accounts.space_state,
        accounts,
        bumps,
        SpaceKind::Shrine,
        Pubkey::default(),
        token_mint,
        String::new(),
        &config,
    )?;
    emit!(SpaceOpened { space: space_key, space_id: token_mint, grace_mint: grace_key, keeper: Pubkey::default(), is_shrine: true });
    Ok(())
}
