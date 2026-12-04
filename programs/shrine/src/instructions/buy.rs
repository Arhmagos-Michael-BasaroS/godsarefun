use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};
use anchor_spl::associated_token::get_associated_token_address;
use anchor_spl::token::{self, Burn, Mint, Token, TokenAccount, TransferChecked};
use mpl_core::instructions::CreateV2CpiBuilder;

use crate::constants::*;
use crate::error::{math_err, ShrineError};
use crate::events::Offered;
use crate::instructions::pray::init_worshipper_if_new;
use crate::math::{
    apply_self_purchase, curve_buy_out, fee_on, usd_cents_to_lamports, waterfall, SpaceKindMath, WaterfallArgs,
    SELF_PURCHASE_POLICY,
};
use crate::quote::verify_quote;
use crate::state::*;

/// The unified shop (Freeze §5): pay the item's USD price in SOL at a Worker-signed SOL/USD
/// quote (+1% fee on top). The SOL buys Grace on the space's curve, the seller-side waterfall
/// splits that Grace, and the item is minted as a Core NFT into the relics collection.
/// Spend = Offer: the buyer always gets the item at list value.
///
/// remaining_accounts (writable, in this order): [0] ATA(keeper, grace) · [1] ATA(item.creator,
/// grace) · [2] ATA(treasury, grace). Each is verified by address when its share is > 0, and the
/// three may be the same wallet. They live outside the struct to keep `try_accounts` under the
/// 4 KB SBF stack frame (the SBF build flagged an 8-byte overflow with them inside).
#[derive(Accounts)]
#[instruction(item_id: u64)]
pub struct Buy<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    #[account(
        seeds = [SEED_CONFIG],
        bump = config.bump,
        constraint = config.collection != Pubkey::default() @ ShrineError::CollectionNotSet
    )]
    pub config: Box<Account<'info, Config>>,
    #[account(
        mut,
        seeds = [SEED_SPACE, space_state.space_id.as_ref()],
        bump = space_state.bump,
        constraint = space_state.opened @ ShrineError::SpaceNotOpen
    )]
    pub space_state: Box<Account<'info, SpaceState>>,
    #[account(mut, seeds = [SEED_ITEM, space_state.key().as_ref(), &item_id.to_le_bytes()], bump = item.bump)]
    pub item: Box<Account<'info, Item>>,
    #[account(mut, seeds = [SEED_CREATOR, item.creator.as_ref()], bump = creator_stats.bump)]
    pub creator_stats: Box<Account<'info, Creator>>,
    #[account(
        init_if_needed,
        payer = buyer,
        space = 8 + Worshipper::INIT_SPACE,
        seeds = [SEED_WORSHIPPER, space_state.key().as_ref(), buyer.key().as_ref()],
        bump
    )]
    pub worshipper: Box<Account<'info, Worshipper>>,
    #[account(mut, address = space_state.grace_mint)]
    pub grace_mint: Box<Account<'info, Mint>>,
    #[account(mut, seeds = [SEED_CURVE_VAULT, space_state.key().as_ref()], bump)]
    pub curve_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [SEED_TITHE_VAULT, space_state.key().as_ref()], bump)]
    pub tithe_vault: Box<Account<'info, TokenAccount>>,
    /// CHECK: receives the SOL fee; pinned to the config.
    #[account(mut, address = config.treasury)]
    pub treasury: UncheckedAccount<'info>,
    /// The new Core asset (a fresh keypair that signs its own creation).
    #[account(mut)]
    pub asset: Signer<'info>,
    /// CHECK: pinned to the config's relics collection.
    #[account(mut, address = config.collection)]
    pub collection: UncheckedAccount<'info>,
    /// CHECK: the collection's update authority PDA; signs the mint via invoke_signed (S0-1).
    #[account(seeds = [SEED_AUTHORITY], bump = config.authority_bump)]
    pub authority: UncheckedAccount<'info>,
    /// CHECK: the instructions sysvar (quote introspection).
    #[account(address = INSTRUCTIONS_SYSVAR_ID)]
    pub instructions: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
    /// CHECK: pinned to the Metaplex Core program id.
    #[account(address = MPL_CORE_ID)]
    pub mpl_core_program: UncheckedAccount<'info>,
}

pub fn handle_buy<'info>(
    ctx: Context<'info, Buy<'info>>,
    item_id: u64,
    destination: Destination,
    sol_usd_micro: u64,
    quote_expires_at: i64,
    max_lamports: u64,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let day = now.div_euclid(SECONDS_PER_DAY);
    let a = &ctx.accounts;

    // 1. The item and where it goes.
    require!(a.item.active, ShrineError::ItemInactive);
    require!(destination.valid_for(a.item.kind), ShrineError::InvalidDestination);

    // 2. The SOL/USD rate: only from a quote our Worker signed, directly before this instruction.
    verify_quote(&a.instructions.to_account_info(), &a.config.quote_signer, sol_usd_micro, quote_expires_at, now)?;

    // 3. What the buyer pays: the list value (rounded up) + the 1% fee on top, within slippage.
    let usd = a.item.usd_cents;
    let value = usd_cents_to_lamports(usd, sol_usd_micro).map_err(math_err)?;
    let fee = fee_on(value, a.space_state.curve.fee_bps);
    let total = value.checked_add(fee).ok_or(ShrineError::MathOverflow)?;
    require!(total <= max_lamports, ShrineError::SlippageExceeded);

    // 4. The curve: the SOL buys Grace.
    let grace_out = curve_buy_out(a.space_state.v_sol, a.space_state.v_tok, value).map_err(math_err)?;
    let sold_after = a.space_state.tokens_sold.checked_add(grace_out).ok_or(ShrineError::MathOverflow)?;
    require!(sold_after <= a.space_state.curve.curve_tokens, ShrineError::CurveComplete);

    // 5. The seller-side waterfall (G1: no charity link, no verified owner yet).
    let buyer = a.buyer.key();
    let keeper = a.space_state.keeper;
    let has_keeper = keeper != Pubkey::default();
    let creator = a.item.creator;
    let buyer_is_keeper = has_keeper && buyer == keeper;
    let buyer_is_creator = buyer == creator;
    let self_purchase = buyer_is_keeper || buyer_is_creator;
    let mut shares = waterfall(
        grace_out,
        &WaterfallArgs {
            kind: match a.space_state.kind {
                SpaceKind::Temple => SpaceKindMath::Temple,
                SpaceKind::Shrine => SpaceKindMath::Shrine,
            },
            burn_bps: a.space_state.params.burn_bps,
            tithe_bps: a.space_state.params.tithe_bps,
            charity_bps: 0,
            keeper_bps: a.space_state.params.keeper_bps,
            has_keeper,
            stage_bps: 0,
            platform_item: creator == a.config.admin,
            creator_lifetime_cents: a.creator_stats.lifetime_cents,
            usd_cents: usd,
        },
    );
    debug_assert!(shares.charity == 0 && shares.owner == 0);
    // The self-purchase rule lives in ONE function; the policy is the one-line switch in math.rs.
    let counts = apply_self_purchase(SELF_PURCHASE_POLICY, &mut shares, buyer_is_keeper, false, buyer_is_creator);

    // 6. Recipients (remaining_accounts) must be the right token accounts.
    require!(ctx.remaining_accounts.len() >= 3, ShrineError::WrongRecipient);
    let keeper_ata = &ctx.remaining_accounts[0];
    let creator_ata = &ctx.remaining_accounts[1];
    let treasury_ata = &ctx.remaining_accounts[2];
    let mint = a.space_state.grace_mint;
    if shares.keeper > 0 {
        require_keys_eq!(keeper_ata.key(), get_associated_token_address(&keeper, &mint), ShrineError::WrongRecipient);
    }
    if shares.creator > 0 {
        require_keys_eq!(creator_ata.key(), get_associated_token_address(&creator, &mint), ShrineError::WrongRecipient);
    }
    if shares.platform > 0 {
        require_keys_eq!(
            treasury_ata.key(),
            get_associated_token_address(&a.config.treasury, &mint),
            ShrineError::WrongRecipient
        );
    }

    // 7. SOL in: the value to the curve (held in the space account), the fee to the treasury.
    let buyer_ai = a.buyer.to_account_info();
    let space_ai = a.space_state.to_account_info();
    system_program::transfer(
        CpiContext::new(system_program::ID, Transfer { from: buyer_ai.clone(), to: space_ai.clone() }),
        value,
    )?;
    if fee > 0 {
        system_program::transfer(
            CpiContext::new(system_program::ID, Transfer { from: buyer_ai.clone(), to: a.treasury.to_account_info() }),
            fee,
        )?;
    }

    // 8. Grace out of the curve vault, signed by the space PDA.
    let space_id = a.space_state.space_id;
    let space_bump = [a.space_state.bump];
    let space_seeds: &[&[u8]] = &[SEED_SPACE, space_id.as_ref(), &space_bump];
    let signer: &[&[&[u8]]] = &[space_seeds];
    let tok = token::ID;
    let vault_ai = a.curve_vault.to_account_info();
    let mint_ai = a.grace_mint.to_account_info();
    let decimals = a.grace_mint.decimals;
    if shares.burn > 0 {
        token::burn(
            CpiContext::new_with_signer(
                tok,
                Burn { mint: mint_ai.clone(), from: vault_ai.clone(), authority: space_ai.clone() },
                signer,
            ),
            shares.burn,
        )?;
    }
    for (to, amount) in [
        (a.tithe_vault.to_account_info(), shares.tithe),
        (keeper_ata.clone(), shares.keeper),
        (creator_ata.clone(), shares.creator),
        (treasury_ata.clone(), shares.platform),
    ] {
        if amount == 0 {
            continue;
        }
        token::transfer_checked(
            CpiContext::new_with_signer(
                tok,
                TransferChecked { from: vault_ai.clone(), mint: mint_ai.clone(), to, authority: space_ai.clone() },
                signer,
            ),
            amount,
            decimals,
        )?;
    }

    // 9. The item as a Core NFT INTO the relics collection (S0-1). The owner is DERIVED from the
    //    destination, never taken from the caller (S0-2): Keep → the buyer; Offer/Gift → the space.
    let owner_ai = match destination {
        Destination::Keep => buyer_ai.clone(),
        Destination::Offer | Destination::Gift => space_ai.clone(),
    };
    let authority_bump = [a.config.authority_bump];
    let authority_seeds: &[&[u8]] = &[SEED_AUTHORITY, &authority_bump];
    CreateV2CpiBuilder::new(&a.mpl_core_program.to_account_info())
        .asset(&a.asset.to_account_info())
        .collection(Some(&a.collection.to_account_info()))
        .authority(Some(&a.authority.to_account_info()))
        .payer(&buyer_ai)
        .owner(Some(&owner_ai))
        .system_program(&a.system_program.to_account_info())
        .name(a.item.name.clone())
        .uri(a.item.uri.clone())
        .invoke_signed(&[authority_seeds])?;

    let asset_key = a.asset.key();
    let space_key = a.space_state.key();
    let worshipper_bump = ctx.bumps.worshipper;

    // 10. State.
    let s = &mut ctx.accounts.space_state;
    s.v_sol = s.v_sol.checked_add(value).ok_or(ShrineError::MathOverflow)?;
    s.v_tok = s.v_tok.checked_sub(grace_out).ok_or(ShrineError::MathOverflow)?;
    s.sol_reserve = s.sol_reserve.checked_add(value).ok_or(ShrineError::MathOverflow)?;
    s.tokens_sold = sold_after;
    s.burned_raw = s.burned_raw.saturating_add(shares.burn);
    if counts.counts_for_power {
        s.tp_cents = s.tp_cents.saturating_add(usd);
        s.paid_cents_total = s.paid_cents_total.saturating_add(usd);
        s.paid_30d.add(day, usd);
    }
    let item = &mut ctx.accounts.item;
    item.sold = item.sold.saturating_add(1);
    let w = &mut ctx.accounts.worshipper;
    init_worshipper_if_new(w, worshipper_bump, space_key, buyer);
    if counts.counts_for_power {
        w.paid_cents_total = w.paid_cents_total.saturating_add(usd);
        w.paid_30d.add(day, usd);
    }
    if counts.counts_for_creator_band {
        let cs = &mut ctx.accounts.creator_stats;
        cs.lifetime_cents = cs.lifetime_cents.saturating_add(usd);
    }

    emit!(Offered {
        space: space_key,
        item_id,
        buyer,
        asset: asset_key,
        usd_cents: usd,
        lamports_paid: value,
        fee_lamports: fee,
        grace_out,
        burned: shares.burn,
        destination: destination as u8,
        self_purchase,
    });
    Ok(())
}
