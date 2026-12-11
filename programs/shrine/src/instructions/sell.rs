use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::constants::*;
use crate::error::{math_err, ShrineError};
use crate::events::GraceSold;
use crate::math::{curve_sell_out, fee_on};
use crate::state::*;

/// Sell Grace back to the space's demo curve for SOL (minus the 1% fee), with a slippage floor.
/// St1-F1: the curve only buys back what it sold (`v_tok + grace_in ≤ v_tok0`), so reserve Grace
/// can never drain the SOL vault. Anchor-tested; G1 has no trading-terminal UI.
#[derive(Accounts)]
pub struct Sell<'info> {
    #[account(mut)]
    pub seller: Signer<'info>,
    #[account(seeds = [SEED_CONFIG], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(
        mut,
        seeds = [SEED_SPACE, space_state.space_id.as_ref()],
        bump = space_state.bump,
        constraint = space_state.opened @ ShrineError::SpaceNotOpen
    )]
    pub space_state: Box<Account<'info, SpaceState>>,
    #[account(address = space_state.grace_mint)]
    pub grace_mint: Box<Account<'info, Mint>>,
    #[account(mut, seeds = [SEED_CURVE_VAULT, space_state.key().as_ref()], bump)]
    pub curve_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = grace_mint, token::authority = seller)]
    pub seller_grace: Box<Account<'info, TokenAccount>>,
    /// CHECK: receives the SOL fee; pinned to the config.
    #[account(mut, address = config.treasury)]
    pub treasury: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_sell(ctx: Context<Sell>, grace_in: u64, min_lamports: u64) -> Result<()> {
    let s = &ctx.accounts.space_state;
    let sol_out = curve_sell_out(s.v_sol, s.v_tok, s.curve.v_tok0, grace_in).map_err(math_err)?;
    require!(sol_out <= s.sol_reserve, ShrineError::InsufficientCurveSol);
    let fee = fee_on(sol_out, s.curve.fee_bps);
    let net = sol_out - fee;
    require!(net > 0, ShrineError::ZeroOutput);
    require!(net >= min_lamports, ShrineError::SlippageExceeded);

    // Grace back into the curve vault.
    token::transfer_checked(
        CpiContext::new(
            token::ID,
            TransferChecked {
                from: ctx.accounts.seller_grace.to_account_info(),
                mint: ctx.accounts.grace_mint.to_account_info(),
                to: ctx.accounts.curve_vault.to_account_info(),
                authority: ctx.accounts.seller.to_account_info(),
            },
        ),
        grace_in,
        ctx.accounts.grace_mint.decimals,
    )?;

    // SOL out of the space account (program-owned): direct lamport moves.
    let space_ai = ctx.accounts.space_state.to_account_info();
    let rent_floor = Rent::get()?.minimum_balance(space_ai.data_len());
    require!(space_ai.lamports().saturating_sub(sol_out) >= rent_floor, ShrineError::InsufficientCurveSol);
    space_ai.sub_lamports(sol_out)?;
    ctx.accounts.seller.to_account_info().add_lamports(net)?;
    if fee > 0 {
        ctx.accounts.treasury.to_account_info().add_lamports(fee)?;
    }

    let space_key = space_ai.key();
    let s = &mut ctx.accounts.space_state;
    s.v_sol = s.v_sol.checked_sub(sol_out).ok_or(ShrineError::MathOverflow)?;
    s.v_tok = s.v_tok.checked_add(grace_in).ok_or(ShrineError::MathOverflow)?;
    s.sol_reserve -= sol_out;
    s.tokens_sold = s.tokens_sold.checked_sub(grace_in).ok_or(ShrineError::SellExceedsSold)?;

    emit!(GraceSold { space: space_key, seller: ctx.accounts.seller.key(), grace_in, lamports_out: net, fee_lamports: fee });
    Ok(())
}
