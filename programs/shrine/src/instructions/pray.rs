use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::ShrineError;
use crate::events::Prayed;
use crate::state::*;

/// The daily prayer: one per wallet per space per UTC day. It lights a lantern (the event), adds
/// unvested Effort Grace promised from the space's Effort Reserve (capped per day and never more
/// than the reserve holds) and Astral. G1 has wallet logins only, so the human weight is 1.
#[derive(Accounts)]
pub struct Pray<'info> {
    #[account(mut)]
    pub wallet: Signer<'info>,
    #[account(
        mut,
        seeds = [SEED_SPACE, space_state.space_id.as_ref()],
        bump = space_state.bump,
        constraint = space_state.opened @ ShrineError::SpaceNotOpen
    )]
    pub space_state: Box<Account<'info, SpaceState>>,
    #[account(
        init_if_needed,
        payer = wallet,
        space = 8 + Worshipper::INIT_SPACE,
        seeds = [SEED_WORSHIPPER, space_state.key().as_ref(), wallet.key().as_ref()],
        bump
    )]
    pub worshipper: Box<Account<'info, Worshipper>>,
    pub system_program: Program<'info, System>,
}

pub const HUMAN_WEIGHT_WALLET: u64 = 1;

pub fn init_worshipper_if_new(w: &mut Worshipper, bump: u8, space: Pubkey, wallet: Pubkey) {
    if w.wallet == Pubkey::default() {
        w.bump = bump;
        w.space = space;
        w.wallet = wallet;
        w.last_prayer_day = i64::MIN;
        w.paid_30d = Ring30::default();
    }
}

pub fn handle_pray(ctx: Context<Pray>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let day = now.div_euclid(SECONDS_PER_DAY);
    let wallet = ctx.accounts.wallet.key();
    let space_key = ctx.accounts.space_state.key();
    let w = &mut ctx.accounts.worshipper;
    init_worshipper_if_new(w, ctx.bumps.worshipper, space_key, wallet);
    require!(w.last_prayer_day < day, ShrineError::AlreadyPrayedToday);

    let s = &mut ctx.accounts.space_state;
    let p = s.params;
    let weight = HUMAN_WEIGHT_WALLET;
    if s.effort_day != day {
        s.effort_day = day;
        s.effort_today = 0;
    }
    let wanted = p.effort_per_prayer.saturating_mul(weight);
    let room_today = p.daily_effort_cap.saturating_sub(s.effort_today);
    let room_reserve = s.curve.reserve_tokens.saturating_sub(s.reserve_committed);
    // Past the cap the prayer still lights the lantern and earns Astral; Effort is 0 ("the reserve rests today").
    let granted = wanted.min(room_today).min(room_reserve);
    s.effort_today += granted;
    s.reserve_committed += granted;
    s.prayers_total += 1;
    // A keeper's prayer at their own space doesn't add Temple Power (self-dealing rule, St1-F2 spirit).
    if wallet != s.keeper {
        let cents = p.prayer_power_cents.saturating_mul(weight);
        s.tp_cents = s.tp_cents.saturating_add(cents);
        s.prayer_cents_30d.add(day, cents);
    }

    let astral = p.astral_per_prayer_milli.saturating_mul(weight);
    w.unvested_effort = w.unvested_effort.saturating_add(granted);
    w.astral_milli = w.astral_milli.saturating_add(astral);
    w.prayers += 1;
    w.last_prayer_day = day;

    emit!(Prayed {
        space: space_key,
        wallet,
        day,
        effort_granted: granted,
        astral_milli: astral,
        prayers_total: s.prayers_total,
    });
    Ok(())
}
