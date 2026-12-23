use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::ShrineError;
use crate::events::{ItemListed, ItemSwitched};
use crate::state::*;

/// S0-5 + G3 P1-4: a non-empty URI with an https://, ar:// or ipfs:// scheme, ≤ 200 bytes, no
/// whitespace or control characters.
pub fn uri_ok(uri: &str) -> bool {
    !uri.is_empty()
        && uri.len() <= MAX_URI_LEN
        && !uri.chars().any(|c| c.is_whitespace() || c.is_control())
        && ["https://", "ar://", "ipfs://"].iter().any(|p| uri.starts_with(p) && uri.len() > p.len())
}

pub fn name_ok(name: &str) -> bool {
    !name.trim().is_empty() && name.len() <= MAX_NAME_LEN && !name.chars().any(char::is_control)
}

/// Anyone lists an offering or a relic in an open space, at any USD price (Freeze §5).
/// Item ids come from the space's counter, so the shop is enumerable from RPC (0..next_item_id).
#[derive(Accounts)]
pub struct ListItem<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(
        mut,
        seeds = [SEED_SPACE, space_state.space_id.as_ref()],
        bump = space_state.bump,
        constraint = space_state.opened @ ShrineError::SpaceNotOpen
    )]
    pub space_state: Box<Account<'info, SpaceState>>,
    #[account(
        init,
        payer = creator,
        space = 8 + Item::INIT_SPACE,
        seeds = [SEED_ITEM, space_state.key().as_ref(), &space_state.next_item_id.to_le_bytes()],
        bump
    )]
    pub item: Box<Account<'info, Item>>,
    #[account(
        init_if_needed,
        payer = creator,
        space = 8 + Creator::INIT_SPACE,
        seeds = [SEED_CREATOR, creator.key().as_ref()],
        bump
    )]
    pub creator_stats: Box<Account<'info, Creator>>,
    pub system_program: Program<'info, System>,
}

pub fn handle_list_item(ctx: Context<ListItem>, kind: ItemKind, usd_cents: u64, name: String, uri: String) -> Result<()> {
    require!(usd_cents > 0 && usd_cents <= MAX_USD_CENTS, ShrineError::InvalidPrice);
    require!(name_ok(&name), ShrineError::InvalidName);
    require!(uri_ok(&uri), ShrineError::InvalidUri);

    let creator = ctx.accounts.creator.key();
    let stats = &mut ctx.accounts.creator_stats;
    if stats.wallet == Pubkey::default() {
        stats.bump = ctx.bumps.creator_stats;
        stats.wallet = creator;
        stats.lifetime_cents = 0;
    }

    let space_state = &mut ctx.accounts.space_state;
    let item_id = space_state.next_item_id;
    space_state.next_item_id = item_id.checked_add(1).ok_or(ShrineError::MathOverflow)?;

    let item = &mut ctx.accounts.item;
    item.bump = ctx.bumps.item;
    item.space = space_state.key();
    item.item_id = item_id;
    item.kind = kind;
    item.usd_cents = usd_cents;
    item.creator = creator;
    item.name = name;
    item.uri = uri;
    item.sold = 0;
    item.active = true;

    emit!(ItemListed { space: space_state.key(), item_id, creator, usd_cents, is_relic: kind == ItemKind::Relic });
    Ok(())
}

#[derive(Accounts)]
pub struct SetItemActive<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [SEED_CONFIG], bump = config.bump, has_one = admin @ ShrineError::Unauthorized)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [SEED_ITEM, item.space.as_ref(), &item.item_id.to_le_bytes()], bump = item.bump)]
    pub item: Box<Account<'info, Item>>,
}

/// The takedown (stolen art, a name used without a claim): off sale, or back on. What was sold stays with its owners.
pub fn handle_set_item_active(ctx: Context<SetItemActive>, active: bool) -> Result<()> {
    let item = &mut ctx.accounts.item;
    item.active = active;
    emit!(ItemSwitched { space: item.space, item_id: item.item_id, active });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn s0_5_uri_and_name_rules() {
        assert!(uri_ok("https://godsare.fun/relics/candle-001.json"));
        assert!(uri_ok("ar://abc"));
        assert!(uri_ok("ipfs://bafy"));
        for bad in ["", "https://", "http://x.y", "javascript:alert(1)", "https://a b", "data:x", &"https://x".repeat(40)] {
            assert!(!uri_ok(bad), "{bad}");
        }
        assert!(name_ok("Candle of Satoshi"));
        assert!(!name_ok("   "));
        assert!(!name_ok(""));
        assert!(!name_ok(&"n".repeat(33)));
    }

    #[test]
    fn p1_4_control_characters_are_refused() {
        assert!(!name_ok("Candle\u{0}"));
        assert!(!name_ok("Candle\u{1b}[31m"));
        assert!(!name_ok("Can\u{7f}dle"));
        assert!(!uri_ok("https://godsare.fun/a\u{0}b.json"));
        assert!(!uri_ok("https://godsare.fun/\u{1b}.json"));
        assert!(name_ok("Свічка Сатоші ✶")); // non-ASCII letters and symbols stay allowed
    }
}
