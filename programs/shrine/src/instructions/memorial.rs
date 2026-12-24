//! Memorials (freeze v1.15): a quiet page for an event or a person. A free candle once a day; a paid candle or incense,
//! minted as a Core NFT for the giver's own Altar, which nobody can pass on or sell. A sale is final. The price waits in the
//! memorial's escrow for 3 days (and through the memorial's first week), then anyone can release it: the keeper's share is booked, the treasury gets the rest.
//! Only when we close the memorial (a false report, a family's request) does what still waits go back to its buyers.
//!
//! The money rules (each one has a test in tests/memorial):
//! - the escrow holds at least its base + `held_lamports` + `keeper_due`; `held_lamports` = the sum of the open receipts;
//! - a payout is the receipt's lamports, never a balance: anyone can send lamports to the escrow, and they just stay;
//! - a receipt pays once: by a release while the memorial is open, by a refund once it is closed;
//! - the keeper collects exactly what releases booked, also after a closing, and nobody else can;
//! - rent can rise, and a buyer's wallet can be empty, without blocking any payout;
//! - no instruction lets the admin take lamports out early, change a keeper, or gain by closing a memorial.
use anchor_lang::prelude::*;
use anchor_lang::solana_program::{instruction::AccountMeta, program::invoke, system_instruction};
use anchor_lang::system_program::{self, Transfer};
use mpl_core::instructions::{BurnV1CpiBuilder, CreateV2CpiBuilder};
use mpl_core::types::{PermanentBurnDelegate, PermanentFreezeDelegate, Plugin, PluginAuthority, PluginAuthorityPair};

use crate::constants::*;
use crate::error::{math_err, ShrineError};
use crate::events::*;
use crate::instructions::list_item::{name_ok, uri_ok};
use crate::math::usd_cents_to_lamports;
use crate::quote::verify_quote;
use crate::state::*;

/// Move `amount` out of the escrow, leaving at least its base and everything still owed afterwards (`owed_after` = the open
/// receipts + the keeper's uncollected share).
fn pay_from_escrow<'info>(escrow: &Account<'info, MemorialEscrow>, to: &AccountInfo<'info>, amount: u64, owed_after: u64) -> Result<()> {
    let ai = escrow.to_account_info();
    let left = ai.lamports().checked_sub(amount).ok_or(ShrineError::EscrowShort)?;
    let owed = escrow.base_lamports.checked_add(owed_after).ok_or(ShrineError::MathOverflow)?;
    require!(left >= owed, ShrineError::EscrowShort);
    ai.sub_lamports(amount)?;
    to.add_lamports(amount)?;
    Ok(())
}

// ---- admin ----

#[derive(Accounts)]
pub struct SetMemorialGoods<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [SEED_CONFIG], bump = config.bump, has_one = admin @ ShrineError::Unauthorized)]
    pub config: Box<Account<'info, Config>>,
    #[account(init_if_needed, payer = admin, space = 8 + MemorialConfig::INIT_SPACE, seeds = [SEED_MEMORIAL_CONFIG], bump)]
    pub memorial_config: Box<Account<'info, MemorialConfig>>,
    pub system_program: Program<'info, System>,
}

/// The candle and the incense, for every memorial. A new price applies to new purchases only.
pub fn handle_set_memorial_goods(ctx: Context<SetMemorialGoods>, candle: MemorialGood, incense: MemorialGood) -> Result<()> {
    for g in [&candle, &incense] {
        require!(g.usd_cents > 0 && g.usd_cents <= MAX_USD_CENTS, ShrineError::InvalidPrice);
        require!(name_ok(&g.name), ShrineError::InvalidName);
        // One link for all memorials would show one memorial's words on the keepsakes of another.
        require!(uri_ok(&g.uri) && g.uri.contains(MEMORIAL_ID_MARK), ShrineError::InvalidUri);
    }
    let c = &mut ctx.accounts.memorial_config;
    c.bump = ctx.bumps.memorial_config;
    c.candle = candle;
    c.incense = incense;
    Ok(())
}

#[derive(Accounts)]
#[instruction(memorial_id: Pubkey)]
pub struct OpenMemorial<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [SEED_CONFIG], bump = config.bump, has_one = admin @ ShrineError::Unauthorized)]
    pub config: Box<Account<'info, Config>>,
    #[account(init, payer = admin, space = 8 + Memorial::INIT_SPACE, seeds = [SEED_MEMORIAL, memorial_id.as_ref()], bump)]
    pub memorial: Box<Account<'info, Memorial>>,
    #[account(init, payer = admin, space = 8 + MemorialEscrow::INIT_SPACE, seeds = [SEED_MEMORIAL_ESCROW, memorial.key().as_ref()], bump)]
    pub escrow: Box<Account<'info, MemorialEscrow>>,
    pub system_program: Program<'info, System>,
}

/// Opened by a curator after two independent sources confirm the event (checked off-chain; their hash is recorded).
/// On sale from the first day, public figures included (Arhmagos, 19 Dec 2026); `set_memorial` is the takedown switch.
pub fn handle_open_memorial(
    ctx: Context<OpenMemorial>,
    memorial_id: Pubkey,
    mode: MemorialMode,
    record_hash: [u8; 32],
    keeper: Pubkey,
    keeper_bps: u16,
) -> Result<()> {
    require!(mode != MemorialMode::Family, ShrineError::MemorialModeNotReady);
    require!(
        (keeper == Pubkey::default()) == (keeper_bps == 0) && keeper_bps <= MEMORIAL_MAX_KEEPER_BPS,
        ShrineError::KeeperShareInvalid
    );
    let memorial_key = ctx.accounts.memorial.key();
    let escrow_ai = ctx.accounts.escrow.to_account_info();
    let base = MEMORIAL_ESCROW_BASE.max(Rent::get()?.minimum_balance(escrow_ai.data_len()));
    let missing = base.saturating_sub(escrow_ai.lamports());
    if missing > 0 {
        system_program::transfer(
            CpiContext::new(system_program::ID, Transfer { from: ctx.accounts.admin.to_account_info(), to: escrow_ai }),
            missing,
        )?;
    }
    let e = &mut ctx.accounts.escrow;
    e.bump = ctx.bumps.escrow;
    e.memorial = memorial_key;
    e.base_lamports = base;

    let m = &mut ctx.accounts.memorial;
    m.bump = ctx.bumps.memorial;
    m.memorial_id = memorial_id;
    m.mode = mode;
    m.status = MemorialStatus::Open;
    m.void_reason = None;
    m.record_hash = record_hash;
    m.sales_open = true;
    m.opened_at = Clock::get()?.unix_timestamp;
    m.keeper = keeper;
    m.keeper_bps = keeper_bps;
    emit!(MemorialOpened { memorial: memorial_key, memorial_id, mode, record_hash, keeper, keeper_bps });
    Ok(())
}

#[derive(Accounts)]
pub struct ManageMemorial<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [SEED_CONFIG], bump = config.bump, has_one = admin @ ShrineError::Unauthorized)]
    pub config: Box<Account<'info, Config>>,
    #[account(
        mut,
        seeds = [SEED_MEMORIAL, memorial.memorial_id.as_ref()],
        bump = memorial.bump,
        constraint = memorial.status == MemorialStatus::Open @ ShrineError::MemorialIsVoided
    )]
    pub memorial: Box<Account<'info, Memorial>>,
}

/// Switch sales on or off, or correct the record. It touches no receipt: their price and date are fixed.
pub fn handle_set_memorial(ctx: Context<ManageMemorial>, sales_open: Option<bool>, record_hash: Option<[u8; 32]>) -> Result<()> {
    let m = &mut ctx.accounts.memorial;
    m.sales_open = sales_open.unwrap_or(m.sales_open);
    m.record_hash = record_hash.unwrap_or(m.record_hash);
    emit!(MemorialChanged { memorial: m.key(), sales_open: m.sales_open, record_hash: m.record_hash });
    Ok(())
}

/// Close a memorial for good (a false report, a family's request). What was already released stays released: that money
/// has left. Offerings still waiting can only go back to their buyers, with no
/// deadline; what is booked for the keeper stays the keeper's.
pub fn handle_void_memorial(ctx: Context<ManageMemorial>, reason: VoidReason) -> Result<()> {
    let m = &mut ctx.accounts.memorial;
    m.status = MemorialStatus::Voided;
    m.void_reason = Some(reason);
    m.sales_open = false;
    emit!(MemorialVoided { memorial: m.key(), reason, held_lamports: m.held_lamports, offerings_held: m.offerings_held });
    Ok(())
}

// ---- visitors ----

#[derive(Accounts)]
pub struct LightCandle<'info> {
    /// Pays the network cost. Usually the visitor; apart from `wallet`, so it could be us one day. BEFORE we ever
    /// sponsor it, the sponsor needs its own limit: a script with new wallets could drain it one candle at a time.
    #[account(mut)]
    pub payer: Signer<'info>,
    pub wallet: Signer<'info>,
    #[account(
        mut,
        seeds = [SEED_MEMORIAL, memorial.memorial_id.as_ref()],
        bump = memorial.bump,
        constraint = memorial.status == MemorialStatus::Open @ ShrineError::MemorialIsVoided
    )]
    pub memorial: Box<Account<'info, Memorial>>,
    #[account(
        init_if_needed,
        payer = payer,
        space = 8 + MemorialVigil::INIT_SPACE,
        seeds = [SEED_VIGIL, memorial.key().as_ref(), wallet.key().as_ref()],
        bump
    )]
    pub vigil: Box<Account<'info, MemorialVigil>>,
    pub system_program: Program<'info, System>,
}

/// The free candle: one per wallet per memorial per UTC day.
pub fn handle_light_candle(ctx: Context<LightCandle>) -> Result<()> {
    let day = Clock::get()?.unix_timestamp.div_euclid(SECONDS_PER_DAY);
    let (wallet, memorial) = (ctx.accounts.wallet.key(), ctx.accounts.memorial.key());
    let v = &mut ctx.accounts.vigil;
    if v.wallet == Pubkey::default() {
        v.bump = ctx.bumps.vigil;
        v.memorial = memorial;
        v.wallet = wallet;
        v.last_day = i64::MIN;
    }
    require!(v.last_day < day, ShrineError::AlreadyLitToday);
    v.last_day = day;
    v.candles = v.candles.saturating_add(1);
    let m = &mut ctx.accounts.memorial;
    m.candles_free = m.candles_free.saturating_add(1);
    emit!(MemorialCandleLit { memorial, wallet, day, candles_free: m.candles_free });
    Ok(())
}

#[derive(Accounts)]
pub struct OfferAtMemorial<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    #[account(
        seeds = [SEED_CONFIG],
        bump = config.bump,
        constraint = config.collection != Pubkey::default() @ ShrineError::CollectionNotSet
    )]
    pub config: Box<Account<'info, Config>>,
    #[account(seeds = [SEED_MEMORIAL_CONFIG], bump = memorial_config.bump)]
    pub memorial_config: Box<Account<'info, MemorialConfig>>,
    #[account(
        mut,
        seeds = [SEED_MEMORIAL, memorial.memorial_id.as_ref()],
        bump = memorial.bump,
        constraint = memorial.status == MemorialStatus::Open @ ShrineError::MemorialIsVoided,
        constraint = memorial.sales_open @ ShrineError::MemorialSalesClosed
    )]
    pub memorial: Box<Account<'info, Memorial>>,
    #[account(mut, seeds = [SEED_MEMORIAL_ESCROW, memorial.key().as_ref()], bump = escrow.bump)]
    pub escrow: Box<Account<'info, MemorialEscrow>>,
    #[account(
        init,
        payer = buyer,
        space = 8 + MemorialReceipt::INIT_SPACE,
        seeds = [SEED_MEMORIAL_RECEIPT, asset.key().as_ref()],
        bump
    )]
    pub receipt: Box<Account<'info, MemorialReceipt>>,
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

/// The NFT is the giver's, for the own Altar, and nobody can pass it on, burn it or unfreeze it: not the giver, not We. The
/// two permanent rights belong to the memorial's address, which signs only in `refund_offering`: a permanent burn right
/// works on a frozen NFT too (tested against the real Core program). Permanent rights can only be given at the mint.
fn bound_to_its_giver(memorial: Pubkey) -> Vec<PluginAuthorityPair> {
    let authority = Some(PluginAuthority::Address { address: memorial });
    vec![
        PluginAuthorityPair { plugin: Plugin::PermanentFreezeDelegate(PermanentFreezeDelegate { frozen: true }), authority: authority.clone() },
        PluginAuthorityPair { plugin: Plugin::PermanentBurnDelegate(PermanentBurnDelegate {}), authority },
    ]
}

/// One pair of goods serves every memorial, and each memorial has files of its own: the first 8 bytes of its id, in hex,
/// stand in the link. Never a name: the giver can't remove the NFT, and today no instruction changes its name. What the
/// file behind the link says is ours to change when a family asks.
fn link_of(uri: &str, memorial_id: &Pubkey) -> String {
    let start: String = memorial_id.to_bytes()[..8].iter().map(|b| format!("{b:02x}")).collect();
    uri.replace(MEMORIAL_ID_MARK, &start)
}

/// Buy a candle or incense for the memorial, at the Worker-signed SOL/USD quote that must directly precede this
/// instruction. The price is the whole price: no fee on top.
pub fn handle_offer_at_memorial(
    ctx: Context<OfferAtMemorial>,
    kind: MemorialOffering,
    sol_usd_micro: u64,
    quote_expires_at: i64,
    max_lamports: u64,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let a = &ctx.accounts;
    verify_quote(&a.instructions.to_account_info(), &a.config.quote_signer, sol_usd_micro, quote_expires_at, now)?;
    let good = match kind {
        MemorialOffering::Candle => &a.memorial_config.candle,
        MemorialOffering::Incense => &a.memorial_config.incense,
    };
    let lamports = usd_cents_to_lamports(good.usd_cents, sol_usd_micro).map_err(math_err)?;
    require!(lamports <= max_lamports, ShrineError::SlippageExceeded);
    let release_from = now
        .checked_add(MEMORIAL_WAIT_SECONDS)
        .zip(a.memorial.opened_at.checked_add(MEMORIAL_FIRST_WEEK_SECONDS))
        .map(|(sale, opening)| sale.max(opening))
        .ok_or(ShrineError::MathOverflow)?;

    system_program::transfer(
        CpiContext::new(system_program::ID, Transfer { from: a.buyer.to_account_info(), to: a.escrow.to_account_info() }),
        lamports,
    )?;

    let authority_bump = [a.config.authority_bump];
    let authority_seeds: &[&[u8]] = &[SEED_AUTHORITY, &authority_bump];
    CreateV2CpiBuilder::new(&a.mpl_core_program.to_account_info())
        .asset(&a.asset.to_account_info())
        .collection(Some(&a.collection.to_account_info()))
        .authority(Some(&a.authority.to_account_info()))
        .payer(&a.buyer.to_account_info())
        .owner(Some(&a.buyer.to_account_info()))
        .plugins(bound_to_its_giver(a.memorial.key()))
        .system_program(&a.system_program.to_account_info())
        .name(good.name.clone())
        .uri(link_of(&good.uri, &a.memorial.memorial_id))
        .invoke_signed(&[authority_seeds])?;

    let (memorial, asset, buyer) = (a.memorial.key(), a.asset.key(), a.buyer.key());
    let r = &mut ctx.accounts.receipt;
    r.bump = ctx.bumps.receipt;
    r.memorial = memorial;
    r.asset = asset;
    r.buyer = buyer;
    r.kind = kind;
    r.lamports = lamports;
    r.paid_at = now;
    r.release_from = release_from;
    let m = &mut ctx.accounts.memorial;
    m.held_lamports = m.held_lamports.checked_add(lamports).ok_or(ShrineError::MathOverflow)?;
    m.offerings_held = m.offerings_held.checked_add(1).ok_or(ShrineError::MathOverflow)?;
    emit!(MemorialOffered { memorial, buyer, asset, kind, lamports, release_from });
    Ok(())
}

#[derive(Accounts)]
pub struct RefundOffering<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    #[account(seeds = [SEED_CONFIG], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [SEED_MEMORIAL, memorial.memorial_id.as_ref()], bump = memorial.bump)]
    pub memorial: Box<Account<'info, Memorial>>,
    #[account(mut, seeds = [SEED_MEMORIAL_ESCROW, memorial.key().as_ref()], bump = escrow.bump)]
    pub escrow: Box<Account<'info, MemorialEscrow>>,
    #[account(
        mut,
        close = buyer,
        seeds = [SEED_MEMORIAL_RECEIPT, asset.key().as_ref()],
        bump = receipt.bump,
        has_one = buyer @ ShrineError::Unauthorized,
        has_one = memorial @ ShrineError::Unauthorized
    )]
    pub receipt: Box<Account<'info, MemorialReceipt>>,
    /// CHECK: the offering's NFT; the receipt's seeds pin it.
    #[account(mut)]
    pub asset: UncheckedAccount<'info>,
    /// CHECK: pinned to the config's relics collection.
    #[account(mut, address = config.collection)]
    pub collection: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
    /// CHECK: pinned to the Metaplex Core program id.
    #[account(address = MPL_CORE_ID)]
    pub mpl_core_program: UncheckedAccount<'info>,
}

/// After a closing the buyer takes the price back: burn the NFT (the memorial holds the burn right and signs), return the receipt's exact lamports.
pub fn handle_refund_offering(ctx: Context<RefundOffering>) -> Result<()> {
    let a = &ctx.accounts;
    require!(a.memorial.status == MemorialStatus::Voided, ShrineError::RefundOnlyWhenClosed);

    // The price first. Whatever the burn needs below comes out of it, so an almost empty wallet can take its refund too.
    let lamports = a.receipt.lamports;
    let held = a.memorial.held_lamports.checked_sub(lamports).ok_or(ShrineError::EscrowShort)?;
    let owed = held.checked_add(a.memorial.keeper_due).ok_or(ShrineError::MathOverflow)?;
    pay_from_escrow(&a.escrow, &a.buyer.to_account_info(), lamports, owed)?;

    // Core's burn hands back TODAY's rent for the NFT's size, less the 1 byte it leaves behind. If rent rose since the
    // purchase, the NFT's account may hold less than that and the burn fails, so the buyer first brings it up to today's
    // rent and gets it straight back in the same burn. Core's own fee is not part of it: that was paid at the mint.
    // The transfer always runs, even for 0, and carries the escrow: after a direct payment the runtime has to see both
    // sides of it in the next call, or it refuses the call as unbalanced. Built by hand, because Anchor's own `transfer`
    // drops `remaining_accounts` without a word.
    let (buyer_ai, asset_ai, escrow_ai) = (a.buyer.to_account_info(), a.asset.to_account_info(), a.escrow.to_account_info());
    let missing = Rent::get()?.minimum_balance(asset_ai.data_len()).saturating_sub(asset_ai.lamports());
    let mut top_up = system_instruction::transfer(buyer_ai.key, asset_ai.key, missing);
    top_up.accounts.push(AccountMeta::new_readonly(escrow_ai.key(), false));
    invoke(&top_up, &[buyer_ai, asset_ai, escrow_ai])?;

    let memorial_bump = [a.memorial.bump];
    let memorial_seeds: &[&[u8]] = &[SEED_MEMORIAL, a.memorial.memorial_id.as_ref(), &memorial_bump];
    BurnV1CpiBuilder::new(&a.mpl_core_program.to_account_info())
        .asset(&a.asset.to_account_info())
        .collection(Some(&a.collection.to_account_info()))
        .payer(&a.buyer.to_account_info())
        .authority(Some(&a.memorial.to_account_info()))
        .system_program(Some(&a.system_program.to_account_info()))
        .invoke_signed(&[memorial_seeds])?;

    let (buyer, asset) = (a.buyer.key(), a.asset.key());
    let m = &mut ctx.accounts.memorial;
    m.held_lamports = held;
    m.offerings_held = m.offerings_held.checked_sub(1).ok_or(ShrineError::MathOverflow)?;
    emit!(MemorialRefunded { memorial: m.key(), buyer, asset, lamports });
    Ok(())
}

#[derive(Accounts)]
pub struct ReleaseOffering<'info> {
    #[account(seeds = [SEED_CONFIG], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(
        mut,
        seeds = [SEED_MEMORIAL, memorial.memorial_id.as_ref()],
        bump = memorial.bump,
        constraint = memorial.status == MemorialStatus::Open @ ShrineError::MemorialIsVoided
    )]
    pub memorial: Box<Account<'info, Memorial>>,
    #[account(mut, seeds = [SEED_MEMORIAL_ESCROW, memorial.key().as_ref()], bump = escrow.bump)]
    pub escrow: Box<Account<'info, MemorialEscrow>>,
    /// Closed by hand in the handler, so that the buyer's wallet can never block the payout.
    #[account(
        mut,
        seeds = [SEED_MEMORIAL_RECEIPT, receipt.asset.as_ref()],
        bump = receipt.bump,
        has_one = buyer @ ShrineError::Unauthorized,
        has_one = memorial @ ShrineError::Unauthorized
    )]
    pub receipt: Box<Account<'info, MemorialReceipt>>,
    /// CHECK: gets the receipt's rent back when it can receive it; pinned by the receipt.
    #[account(mut)]
    pub buyer: UncheckedAccount<'info>,
    /// CHECK: gets the price; pinned to the config.
    #[account(mut, address = config.treasury)]
    pub treasury: UncheckedAccount<'info>,
}

/// After the wait anyone may release the price: the keeper's share is booked and stays in the escrow until the keeper
/// collects it (so no wallet can block a release), the treasury gets the rest. The NFT stays the giver's.
pub fn handle_release_offering(ctx: Context<ReleaseOffering>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let a = &ctx.accounts;
    require!(now >= a.receipt.release_from, ShrineError::ReleaseTooEarly);
    let lamports = a.receipt.lamports;
    let held = a.memorial.held_lamports.checked_sub(lamports).ok_or(ShrineError::EscrowShort)?;
    // Rounded down; the treasury gets the odd lamport, so the two always add up to the receipt.
    let keeper_lamports = (lamports as u128 * a.memorial.keeper_bps as u128 / 10_000) as u64;
    let due = a.memorial.keeper_due.checked_add(keeper_lamports).ok_or(ShrineError::MathOverflow)?;
    let owed = held.checked_add(due).ok_or(ShrineError::MathOverflow)?;
    pay_from_escrow(&a.escrow, &a.treasury.to_account_info(), lamports - keeper_lamports, owed)?;
    let asset = a.receipt.asset;
    // The receipt's rent is the buyer's. The network refuses to leave a wallet under its rent minimum, so an emptied
    // wallet could otherwise block the release for ever; then the rent stays in the escrow, as nobody's profit.
    let buyer_ai = a.buyer.to_account_info();
    let after = buyer_ai.lamports().saturating_add(a.receipt.to_account_info().lamports());
    let can_receive = !buyer_ai.executable && after >= Rent::get()?.minimum_balance(buyer_ai.data_len());
    a.receipt.close(if can_receive { buyer_ai } else { a.escrow.to_account_info() })?;
    let m = &mut ctx.accounts.memorial;
    m.held_lamports = held;
    m.offerings_held = m.offerings_held.checked_sub(1).ok_or(ShrineError::MathOverflow)?;
    m.keeper_due = due;
    m.offerings_released = m.offerings_released.saturating_add(1);
    emit!(MemorialReleased { memorial: m.key(), asset, lamports, keeper_lamports });
    Ok(())
}

#[derive(Accounts)]
pub struct ClaimKeeperShare<'info> {
    #[account(mut)]
    pub keeper: Signer<'info>,
    /// Open or closed: what was booked stays the keeper's.
    #[account(mut, seeds = [SEED_MEMORIAL, memorial.memorial_id.as_ref()], bump = memorial.bump, has_one = keeper @ ShrineError::Unauthorized)]
    pub memorial: Box<Account<'info, Memorial>>,
    #[account(mut, seeds = [SEED_MEMORIAL_ESCROW, memorial.key().as_ref()], bump = escrow.bump)]
    pub escrow: Box<Account<'info, MemorialEscrow>>,
}

/// The keeper collects everything booked so far.
pub fn handle_claim_keeper_share(ctx: Context<ClaimKeeperShare>) -> Result<()> {
    let a = &ctx.accounts;
    let lamports = a.memorial.keeper_due;
    require!(lamports > 0, ShrineError::NothingToClaim);
    pay_from_escrow(&a.escrow, &a.keeper.to_account_info(), lamports, a.memorial.held_lamports)?;
    let m = &mut ctx.accounts.memorial;
    m.keeper_due = 0;
    emit!(MemorialKeeperPaid { memorial: m.key(), keeper: m.keeper, lamports });
    Ok(())
}
