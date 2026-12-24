use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};
use mpl_core::instructions::CreateV2CpiBuilder;

use crate::constants::*;
use crate::error::{math_err, ShrineError};
use crate::events::Purchased;
use crate::instructions::pray::init_worshipper_if_new;
use crate::math::{split_price, usd_cents_to_lamports};
use crate::quote::verify_quote;
use crate::state::*;

/// One rule for every Temple and every Shrine (freeze v1.16, as Arhmagos corrected it on 23 Dec 2026): of every price We get
/// 5%, and the artist and the keeper share the rest equally, in SOL, inside the purchase. No fee on top, and no coin part:
/// a purchase never touches the space's coin. It replaced `buy`, which paid everyone in that coin.
///
/// The rules:
/// - every space has a keeper: a space that names none on-chain is looked after by Us, so that part is Ours;
/// - all or nobody: a wallet that can't receive its part refuses the purchase, and nobody is paid;
/// - a missing or a wrong address refuses it too.
#[derive(Accounts)]
#[instruction(item_id: u64)]
pub struct Purchase<'info> {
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
    #[account(
        init_if_needed,
        payer = buyer,
        space = 8 + Worshipper::INIT_SPACE,
        seeds = [SEED_WORSHIPPER, space_state.key().as_ref(), buyer.key().as_ref()],
        bump
    )]
    pub worshipper: Box<Account<'info, Worshipper>>,
    /// CHECK: the wallet of the item's artist; pinned to the item.
    #[account(mut, address = item.creator @ ShrineError::WrongRecipient)]
    pub artist: UncheckedAccount<'info>,
    /// CHECK: the wallet of the space's keeper: required when there is one, refused when there is none (in the handler).
    #[account(mut)]
    pub keeper: Option<UncheckedAccount<'info>>,
    /// CHECK: Our wallet; pinned to the config.
    #[account(mut, address = config.treasury @ ShrineError::WrongRecipient)]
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
    pub system_program: Program<'info, System>,
    /// CHECK: pinned to the Metaplex Core program id.
    #[account(address = MPL_CORE_ID)]
    pub mpl_core_program: UncheckedAccount<'info>,
}

/// One entry per WALLET, not per role: one person may be the artist and the keeper, and the network only looks at what a
/// wallet holds in the end, so its parts must be added up before asking whether it can receive them.
fn add_part<'info>(parts: &mut Vec<(AccountInfo<'info>, u64)>, wallet: AccountInfo<'info>, lamports: u64) {
    match parts.iter_mut().find(|(w, _)| w.key == wallet.key) {
        Some(part) => part.1 += lamports,
        None => parts.push((wallet, lamports)),
    }
}

pub fn handle_purchase(
    ctx: Context<Purchase>,
    item_id: u64,
    destination: Destination,
    sol_usd_micro: u64,
    quote_expires_at: i64,
    max_lamports: u64,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let day = now.div_euclid(SECONDS_PER_DAY);
    let a = &ctx.accounts;

    // 1. The item, where it goes, and the SOL/USD rate: only from a quote our Worker signed, directly before this.
    require!(a.item.active, ShrineError::ItemInactive);
    require!(destination.valid_for(a.item.kind), ShrineError::InvalidDestination);
    verify_quote(&a.instructions.to_account_info(), &a.config.quote_signer, sol_usd_micro, quote_expires_at, now)?;
    let usd = a.item.usd_cents;
    let price = usd_cents_to_lamports(usd, sol_usd_micro).map_err(math_err)?;
    require!(price <= max_lamports, ShrineError::SlippageExceeded);

    // 2. Who shares: always two roles. The keeper's account must be there exactly when the space names a keeper, and be that
    //    wallet; when it names none, We look after the space.
    let named = Some(a.space_state.keeper).filter(|k| *k != Pubkey::default());
    require!(a.keeper.as_ref().map(|k| k.key()) == named, ShrineError::WrongRecipient);
    let treasury = a.treasury.to_account_info();
    let keeper = a.keeper.as_ref().map_or_else(|| treasury.clone(), |k| k.to_account_info());
    // Our own items: We are the artist.
    let artist = if a.item.creator == a.config.admin { treasury.clone() } else { a.artist.to_account_info() };
    let (artist_key, keeper_key) = (artist.key(), keeper.key()); // the wallets that are paid
    let split = split_price(price, 2);
    let mut parts = Vec::with_capacity(3);
    add_part(&mut parts, treasury, split.us);
    add_part(&mut parts, artist, split.each);
    add_part(&mut parts, keeper, split.each);

    // 3. Pay them, all or nobody. An empty wallet can't hold less than the rent minimum, and the network would refuse the
    //    whole transaction with a message nobody understands, so We say it first.
    let buyer_ai = a.buyer.to_account_info();
    let rent = Rent::get()?;
    for (wallet, lamports) in parts {
        if lamports == 0 {
            continue;
        }
        let after = wallet.lamports().saturating_add(lamports);
        require!(after >= rent.minimum_balance(wallet.data_len()), ShrineError::WalletCannotReceive);
        system_program::transfer(
            CpiContext::new(system_program::ID, Transfer { from: buyer_ai.clone(), to: wallet }),
            lamports,
        )?;
    }

    // 4. The item as a Core NFT INTO the relics collection (S0-1). The owner is DERIVED from the destination, never taken
    //    from the caller (S0-2): Keep → the buyer; Offer/Gift → the space.
    let owner_ai = match destination {
        Destination::Keep => buyer_ai.clone(),
        Destination::Offer | Destination::Gift => a.space_state.to_account_info(),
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

    // 5. State. A purchase by the artist or the keeper pays everyone as usual, but earns no Power and isn't counted in the
    //    visitor's record. Nothing gives out Grace today; it is planned, and the rule isn't decided.
    let (buyer, asset, space) = (a.buyer.key(), a.asset.key(), a.space_state.key());
    let self_purchase = buyer == a.item.creator || buyer == artist_key || buyer == keeper_key;
    let worshipper_bump = ctx.bumps.worshipper;
    let s = &mut ctx.accounts.space_state;
    let w = &mut ctx.accounts.worshipper;
    init_worshipper_if_new(w, worshipper_bump, space, buyer);
    if !self_purchase {
        s.tp_cents = s.tp_cents.saturating_add(usd);
        s.paid_cents_total = s.paid_cents_total.saturating_add(usd);
        s.paid_30d.add(day, usd);
        w.paid_cents_total = w.paid_cents_total.saturating_add(usd);
        w.paid_30d.add(day, usd);
    }
    ctx.accounts.item.sold = ctx.accounts.item.sold.saturating_add(1);

    emit!(Purchased {
        space,
        item_id,
        buyer,
        asset,
        usd_cents: usd,
        lamports_paid: price,
        each_lamports: split.each,
        us_lamports: split.us,
        destination: destination as u8,
        self_purchase,
    });
    Ok(())
}
