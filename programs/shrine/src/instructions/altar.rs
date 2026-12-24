use anchor_lang::prelude::*;
use mpl_core::instructions::CreateV2CpiBuilder;

use crate::constants::*;
use crate::error::ShrineError;
use crate::events::{AltarPieceListed, AltarPieceSwitched, AltarPieceTaken};
use crate::instructions::list_item::{name_ok, uri_ok};
use crate::math::{grace_left, spend_grace};
use crate::state::*;

/// The circle (freeze v1.17): an offering or a prayer brings Grace in that space, and Grace buys pieces for one's own Altar.
/// Nothing is bought for the Altar with SOL.
///
/// Grace is a NUMBER in the visitor's record, not a coin: what the record counts, minus what the purse has spent. It can't be
/// sent, and it counts only in the space that gave it. (In a Shrine the site calls it Embers; the numbers are the same.)
///
/// The makers of these pieces receive no SOL: a piece is the reason to buy their offerings. So a piece can be listed only where
/// its maker also has something on sale.
#[derive(Accounts)]
pub struct ListAltarPiece<'info> {
    #[account(mut)]
    pub maker: Signer<'info>,
    #[account(
        mut,
        seeds = [SEED_SPACE, space_state.space_id.as_ref()],
        bump = space_state.bump,
        constraint = space_state.opened @ ShrineError::SpaceNotOpen
    )]
    pub space_state: Box<Account<'info, SpaceState>>,
    /// Something of the maker's that is on sale here for SOL.
    #[account(
        constraint = offering.space == space_state.key() && offering.creator == maker.key() && offering.active
            @ ShrineError::NoOfferingHere
    )]
    pub offering: Box<Account<'info, Item>>,
    /// Items and pieces take their numbers from the same counter, so each number belongs to exactly one of them.
    #[account(
        init,
        payer = maker,
        space = 8 + AltarPiece::INIT_SPACE,
        seeds = [SEED_ALTAR_PIECE, space_state.key().as_ref(), &space_state.next_item_id.to_le_bytes()],
        bump
    )]
    pub piece: Box<Account<'info, AltarPiece>>,
    /// Made here, at the maker's cost, so that no visitor pays for a maker's counter.
    #[account(
        init_if_needed,
        payer = maker,
        space = 8 + Pull::INIT_SPACE,
        seeds = [SEED_PULL, space_state.key().as_ref(), maker.key().as_ref()],
        bump
    )]
    pub pull: Box<Account<'info, Pull>>,
    pub system_program: Program<'info, System>,
}

/// `cost` is in whole Grace. `limit` is how many there will ever be: nobody can raise it later.
pub fn handle_list_altar_piece(ctx: Context<ListAltarPiece>, cost: u64, limit: u32, name: String, uri: String) -> Result<()> {
    require!(cost >= MIN_ALTAR_COST, ShrineError::AltarCostTooLow);
    require!((1..=MAX_ALTAR_LIMIT).contains(&limit), ShrineError::AltarLimitInvalid);
    require!(name_ok(&name), ShrineError::InvalidName);
    require!(uri_ok(&uri), ShrineError::InvalidUri);

    let creator = ctx.accounts.maker.key();
    let s = &mut ctx.accounts.space_state;
    let (space, id) = (s.key(), s.next_item_id);
    s.next_item_id = id.checked_add(1).ok_or(ShrineError::MathOverflow)?;

    let pull = &mut ctx.accounts.pull;
    if pull.creator == Pubkey::default() {
        pull.bump = ctx.bumps.pull;
        pull.space = space;
        pull.creator = creator;
    }
    ctx.accounts.piece.set_inner(AltarPiece {
        bump: ctx.bumps.piece,
        space,
        id,
        creator,
        cost,
        limit,
        taken: 0,
        active: true,
        blocked: false,
        tier: 0,
        name,
        uri,
        _reserved: [0; 32],
    });
    emit!(AltarPieceListed { space, id, creator, cost, limit });
    Ok(())
}

#[derive(Accounts)]
pub struct TakeForAltar<'info> {
    #[account(mut)]
    pub visitor: Signer<'info>,
    #[account(
        seeds = [SEED_CONFIG],
        bump = config.bump,
        constraint = config.collection != Pubkey::default() @ ShrineError::CollectionNotSet
    )]
    pub config: Box<Account<'info, Config>>,
    /// What this visitor offered and prayed in the space of this piece.
    #[account(seeds = [SEED_WORSHIPPER, piece.space.as_ref(), visitor.key().as_ref()], bump = worshipper.bump)]
    pub worshipper: Box<Account<'info, Worshipper>>,
    /// What this visitor has spent there. No instruction closes it: that would bring all the Grace back.
    #[account(
        init_if_needed,
        payer = visitor,
        space = 8 + Purse::INIT_SPACE,
        seeds = [SEED_PURSE, piece.space.as_ref(), visitor.key().as_ref()],
        bump
    )]
    pub purse: Box<Account<'info, Purse>>,
    #[account(mut, seeds = [SEED_ALTAR_PIECE, piece.space.as_ref(), &piece.id.to_le_bytes()], bump = piece.bump)]
    pub piece: Box<Account<'info, AltarPiece>>,
    #[account(mut, seeds = [SEED_PULL, piece.space.as_ref(), piece.creator.as_ref()], bump = pull.bump)]
    pub pull: Box<Account<'info, Pull>>,
    /// The new Core asset (a fresh keypair that signs its own creation).
    #[account(mut)]
    pub asset: Signer<'info>,
    /// CHECK: pinned to the config's relics collection.
    #[account(mut, address = config.collection)]
    pub collection: UncheckedAccount<'info>,
    /// CHECK: the collection's update authority PDA; signs the mint via invoke_signed (S0-1).
    #[account(seeds = [SEED_AUTHORITY], bump = config.authority_bump)]
    pub authority: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
    /// CHECK: pinned to the Metaplex Core program id.
    #[account(address = MPL_CORE_ID)]
    pub mpl_core_program: UncheckedAccount<'info>,
}

/// Grace → a piece for the visitor's own Altar. Nobody is paid; the visitor pays only the network, for the new accounts.
pub fn handle_take_for_altar(ctx: Context<TakeForAltar>) -> Result<()> {
    let a = &mut *ctx.accounts;
    let visitor = a.visitor.key();

    // 1. Is there one, and is there enough Grace for it?
    require!(a.piece.active && !a.piece.blocked, ShrineError::ItemInactive);
    require!(a.piece.taken < a.piece.limit, ShrineError::AllTaken);
    let (space, cost) = (a.piece.space, a.piece.cost);
    let left = grace_left(a.worshipper.paid_cents_total, a.worshipper.prayers, a.purse.spent_paid, a.purse.spent_prayer);
    let part = spend_grace(left, cost).ok_or(ShrineError::NotEnoughGrace)?;

    // 2. Spend it, and count how wanted this maker's pieces are. Taking one's own piece says nothing about that.
    if a.purse.wallet == Pubkey::default() {
        a.purse.bump = ctx.bumps.purse;
        a.purse.space = space;
        a.purse.wallet = visitor;
    }
    a.purse.spent_paid = a.purse.spent_paid.checked_add(part.paid).ok_or(ShrineError::MathOverflow)?;
    a.purse.spent_prayer = a.purse.spent_prayer.checked_add(part.prayer).ok_or(ShrineError::MathOverflow)?;
    if visitor != a.piece.creator {
        a.pull.paid = a.pull.paid.saturating_add(part.paid);
        a.pull.prayed = a.pull.prayed.saturating_add(part.prayer);
    }
    a.piece.taken += 1; // below the limit, checked above

    // 3. The piece as a Core NFT in the relics collection, straight into the visitor's own wallet.
    let authority_bump = [a.config.authority_bump];
    let authority_seeds: &[&[u8]] = &[SEED_AUTHORITY, &authority_bump];
    let visitor_ai = a.visitor.to_account_info();
    CreateV2CpiBuilder::new(&a.mpl_core_program.to_account_info())
        .asset(&a.asset.to_account_info())
        .collection(Some(&a.collection.to_account_info()))
        .authority(Some(&a.authority.to_account_info()))
        .payer(&visitor_ai)
        .owner(Some(&visitor_ai))
        .system_program(&a.system_program.to_account_info())
        .name(a.piece.name.clone())
        .uri(a.piece.uri.clone())
        .invoke_signed(&[authority_seeds])?;

    emit!(AltarPieceTaken {
        space,
        id: a.piece.id,
        visitor,
        asset: a.asset.key(),
        paid: part.paid,
        prayed: part.prayer,
        taken: a.piece.taken,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct SetAltarPieceActive<'info> {
    pub signer: Signer<'info>,
    #[account(seeds = [SEED_CONFIG], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [SEED_ALTAR_PIECE, piece.space.as_ref(), &piece.id.to_le_bytes()], bump = piece.bump)]
    pub piece: Box<Account<'info, AltarPiece>>,
}

/// Two switches, one for the maker and one for Us, and a piece can be taken only while both are on. So a maker can't bring back
/// what We took down (stolen art), and We never bring back what its maker took off. What was taken stays with its owners.
pub fn handle_set_altar_piece_active(ctx: Context<SetAltarPieceActive>, active: bool) -> Result<()> {
    let signer = ctx.accounts.signer.key();
    let piece = &mut ctx.accounts.piece;
    let (us, maker) = (signer == ctx.accounts.config.admin, signer == piece.creator);
    require!(us || maker, ShrineError::Unauthorized);
    if us {
        piece.blocked = !active;
    }
    if maker {
        piece.active = active;
    }
    emit!(AltarPieceSwitched { space: piece.space, id: piece.id, active: piece.active, blocked: piece.blocked });
    Ok(())
}
