//! Creating a space's Grace: the mint, the three vaults, the fixed supply, and the mint lock.
//! Shared by `init_space` (Temples, admin) and `open_shrine` (Token Shrines, anyone).
//!
//! The mint and vaults are created by hand (not `init_if_needed`): after the supply is minted the
//! mint authority is set to None, and Anchor's `mint::authority` re-check would then make a second
//! `open_shrine` fail instead of being the no-op the client relies on.

use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Allocate, Assign, CreateAccount, Transfer};
use anchor_spl::token::{self, spl_token::instruction::AuthorityType, InitializeAccount3, InitializeMint2, MintTo, SetAuthority};

use crate::constants::*;
use crate::state::*;

const MINT_LEN: usize = 82;
const TOKEN_ACCOUNT_LEN: usize = 165;

/// Create a PDA account owned by `owner`. If someone pre-funded the address (a griefing move that
/// makes `create_account` fail), top it up, then allocate + assign instead.
pub fn create_pda<'info>(
    payer: &AccountInfo<'info>,
    target: &AccountInfo<'info>,
    owner: &Pubkey,
    space: usize,
    seeds: &[&[u8]],
) -> Result<()> {
    let rent = Rent::get()?.minimum_balance(space);
    let signer: &[&[&[u8]]] = &[seeds];
    let sys = system_program::ID;
    if target.lamports() == 0 {
        system_program::create_account(
            CpiContext::new_with_signer(sys, CreateAccount { from: payer.clone(), to: target.clone() }, signer),
            rent,
            space as u64,
            owner,
        )?;
    } else {
        let need = rent.saturating_sub(target.lamports());
        if need > 0 {
            system_program::transfer(CpiContext::new(sys, Transfer { from: payer.clone(), to: target.clone() }), need)?;
        }
        system_program::allocate(
            CpiContext::new_with_signer(sys, Allocate { account_to_allocate: target.clone() }, signer),
            space as u64,
        )?;
        system_program::assign(CpiContext::new_with_signer(sys, Assign { account_to_assign: target.clone() }, signer), owner)?;
    }
    Ok(())
}

pub struct GraceAccounts<'a, 'info> {
    pub payer: &'a AccountInfo<'info>,
    pub space: &'a AccountInfo<'info>,
    pub grace_mint: &'a AccountInfo<'info>,
    pub curve_vault: &'a AccountInfo<'info>,
    pub reserve_vault: &'a AccountInfo<'info>,
    pub tithe_vault: &'a AccountInfo<'info>,
}

pub struct GraceBumps {
    pub space: u8,
    pub grace_mint: u8,
    pub curve_vault: u8,
    pub reserve_vault: u8,
    pub tithe_vault: u8,
}

/// Fill a fresh Space, create its Grace, mint the fixed supply into the curve + reserve vaults,
/// and lock the mint (authority → None): the supply can never grow.
pub fn open_space<'info>(
    space_state: &mut SpaceState,
    a: GraceAccounts<'_, 'info>,
    b: GraceBumps,
    kind: SpaceKind,
    keeper: Pubkey,
    space_id: Pubkey,
    symbol: String,
    config: &Config,
) -> Result<()> {
    let space_key = a.space.key();
    let tok = token::ID;

    create_pda(a.payer, a.grace_mint, &tok, MINT_LEN, &[SEED_GRACE, space_key.as_ref(), &[b.grace_mint]])?;
    token::initialize_mint2(
        CpiContext::new(tok, InitializeMint2 { mint: a.grace_mint.clone() }),
        GRACE_DECIMALS,
        &space_key,
        None,
    )?;
    for (vault, seed, bump) in [
        (a.curve_vault, SEED_CURVE_VAULT, b.curve_vault),
        (a.reserve_vault, SEED_RESERVE_VAULT, b.reserve_vault),
        (a.tithe_vault, SEED_TITHE_VAULT, b.tithe_vault),
    ] {
        create_pda(a.payer, vault, &tok, TOKEN_ACCOUNT_LEN, &[seed, space_key.as_ref(), &[bump]])?;
        token::initialize_account3(CpiContext::new(
            tok,
            InitializeAccount3 { account: vault.clone(), mint: a.grace_mint.clone(), authority: a.space.clone() },
        ))?;
    }

    let space_seeds: &[&[u8]] = &[SEED_SPACE, space_id.as_ref(), &[b.space]];
    let signer: &[&[&[u8]]] = &[space_seeds];
    let curve = CURVE; // never `config.curve`: that copy is from the first `init_config` and can't be changed
    token::mint_to(
        CpiContext::new_with_signer(
            tok,
            MintTo { mint: a.grace_mint.clone(), to: a.curve_vault.clone(), authority: a.space.clone() },
            signer,
        ),
        curve.curve_tokens,
    )?;
    token::mint_to(
        CpiContext::new_with_signer(
            tok,
            MintTo { mint: a.grace_mint.clone(), to: a.reserve_vault.clone(), authority: a.space.clone() },
            signer,
        ),
        curve.reserve_tokens,
    )?;
    token::set_authority(
        CpiContext::new_with_signer(
            tok,
            SetAuthority { current_authority: a.space.clone(), account_or_mint: a.grace_mint.clone() },
            signer,
        ),
        AuthorityType::MintTokens,
        None,
    )?;

    space_state.opened = true;
    space_state.bump = b.space;
    space_state.kind = kind;
    space_state.keeper = keeper;
    space_state.space_id = space_id;
    space_state.grace_mint = a.grace_mint.key();
    space_state.symbol = symbol;
    space_state.curve = curve;
    space_state.params = config.params;
    space_state.v_sol = curve.v_sol0;
    space_state.v_tok = curve.v_tok0;
    space_state.sol_reserve = 0;
    space_state.tokens_sold = 0;
    space_state.reserve_committed = 0;
    space_state.effort_day = 0;
    space_state.effort_today = 0;
    space_state.next_item_id = 0;
    space_state.tp_cents = 0;
    space_state.paid_cents_total = 0;
    space_state.prayers_total = 0;
    space_state.burned_raw = 0;
    space_state.paid_30d = Ring30::default();
    space_state.prayer_cents_30d = Ring30::default();
    Ok(())
}
