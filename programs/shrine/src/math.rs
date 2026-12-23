//! Pure integer math for `shrine`: the demo curve, USD → lamports, the seller-side waterfall and
//! the Astral tiers. No accounts, no Anchor: every function is unit-tested natively against
//! Stilgariel's St1 vectors (`st1_g1_params.json`, 2026-12-04). All intermediate math is u128.

pub const BPS: u128 = 10_000;
pub const LAMPORTS_PER_SOL: u128 = 1_000_000_000;

#[derive(Debug, PartialEq, Eq)]
pub enum MathError {
    Overflow,
    ZeroOutput,
    /// F1: the curve may only buy back what it sold (`vt + dy ≤ v_tok0`).
    SellExceedsSold,
}

fn to_u64(x: u128) -> Result<u64, MathError> {
    u64::try_from(x).map_err(|_| MathError::Overflow)
}

/// Buy on the constant-product curve with virtual reserves: `out = vt·dx / (vs + dx)`, floored
/// (the floor favours the curve, so k never decreases).
pub fn curve_buy_out(v_sol: u64, v_tok: u64, sol_in: u64) -> Result<u64, MathError> {
    let num = (v_tok as u128).checked_mul(sol_in as u128).ok_or(MathError::Overflow)?;
    let den = (v_sol as u128).checked_add(sol_in as u128).ok_or(MathError::Overflow)?;
    let out = to_u64(num / den)?;
    if out == 0 {
        return Err(MathError::ZeroOutput);
    }
    Ok(out)
}

/// Sell back to the curve: `sol = vs·dy / (vt + dy)`, floored. Enforces St1-F1: the curve never
/// buys back more than it sold, so Grace that never came from the curve (the Effort Reserve)
/// can't drain the SOL vault.
pub fn curve_sell_out(v_sol: u64, v_tok: u64, v_tok0: u64, grace_in: u64) -> Result<u64, MathError> {
    let new_vt = (v_tok as u128).checked_add(grace_in as u128).ok_or(MathError::Overflow)?;
    if new_vt > v_tok0 as u128 {
        return Err(MathError::SellExceedsSold);
    }
    let num = (v_sol as u128).checked_mul(grace_in as u128).ok_or(MathError::Overflow)?;
    let out = to_u64(num / new_vt)?;
    if out == 0 {
        return Err(MathError::ZeroOutput);
    }
    Ok(out)
}

/// USD cents → lamports at `sol_usd_micro` (micro-USD per SOL), rounded UP so the seller side
/// always receives the full list value: `ceil(cents · 10_000 · 1e9 / sol_usd_micro)`.
pub fn usd_cents_to_lamports(usd_cents: u64, sol_usd_micro: u64) -> Result<u64, MathError> {
    if sol_usd_micro == 0 {
        return Err(MathError::Overflow);
    }
    let num = (usd_cents as u128)
        .checked_mul(10_000)
        .and_then(|x| x.checked_mul(LAMPORTS_PER_SOL))
        .ok_or(MathError::Overflow)?;
    let den = sol_usd_micro as u128;
    to_u64((num + den - 1) / den)
}

/// The fee on top, floored.
pub fn fee_on(value: u64, fee_bps: u16) -> u64 {
    ((value as u128) * (fee_bps as u128) / BPS) as u64
}

/// Of every purchase We get 5%, and everyone else shares the rest equally (freeze v1.16).
pub const US_BPS: u128 = 500;

/// One purchase, in lamports. `parties × each + us` is always exactly the price.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Split {
    pub each: u64,
    pub us: u64,
}

/// `parties` = the roles that share: the artist and the keeper, and later whoever claims the name. Everything is floored and
/// We get the dust.
pub fn split_price(price: u64, parties: u64) -> Split {
    let (p, n) = (price as u128, parties.max(1));
    let each = ((p - p * US_BPS / BPS) / n as u128) as u64;
    Split { each, us: price - each * n }
}

/// Creator bands on platform-wide lifetime USD-at-sale (cents): [from, to, creator_bps].
/// Freeze §8 / St1: I 0–$10k 55% · II $10k–$100k 70% · III $100k–$1M 80% · IV > $1M 90%.
pub const CREATOR_BANDS: [(u64, u64, u16); 4] = [
    (0, 1_000_000, 5_500),
    (1_000_000, 10_000_000, 7_000),
    (10_000_000, 100_000_000, 8_000),
    (100_000_000, u64::MAX, 9_000),
];

/// The creator's share of `amount`, applied MARGINALLY across the bands the sale spans
/// (e.g. $9,995 lifetime + a $10 sale = $5 at 55% + $5 at 70%).
fn creator_marginal(amount: u128, lifetime_cents: u64, usd_cents: u64) -> u128 {
    if usd_cents == 0 {
        return 0;
    }
    let start = lifetime_cents as u128;
    let end = start + usd_cents as u128;
    let mut weighted: u128 = 0; // Σ cents_in_band × bps
    for (from, to, bps) in CREATOR_BANDS {
        let lo = start.max(from as u128);
        let hi = end.min(to as u128);
        if hi > lo {
            weighted += (hi - lo) * bps as u128;
        }
    }
    amount * weighted / (usd_cents as u128 * BPS)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SpaceKindMath {
    Temple,
    Shrine,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Shares {
    pub burn: u64,
    pub tithe: u64,
    pub charity: u64,
    pub keeper: u64,
    pub owner: u64,
    pub creator: u64,
    pub platform: u64,
}

impl Shares {
    pub fn total(&self) -> u128 {
        [self.burn, self.tithe, self.charity, self.keeper, self.owner, self.creator, self.platform]
            .iter()
            .map(|x| *x as u128)
            .sum()
    }
}

pub struct WaterfallArgs {
    pub kind: SpaceKindMath,
    pub burn_bps: u16,
    pub tithe_bps: u16,
    pub charity_bps: u16,
    pub keeper_bps: u16,
    /// false for G1 Token Shrines (no keeper): the keeper share burns (freeze v1.11 §10).
    pub has_keeper: bool,
    /// 0 / 5000 / 7500 / 9000 (unclaimed / Claimed / Partner / Sovereign).
    pub stage_bps: u16,
    /// Our own items: the creator step pays 100% to the platform.
    pub platform_item: bool,
    pub creator_lifetime_cents: u64,
    pub usd_cents: u64,
}

/// The seller-side waterfall (Freeze §5, ARCHITECTURE §4): burn → tithe (Shrines: burn) →
/// charity → keeper → verified owner → creator by marginal band → platform takes the remainder.
/// Each share is floored; the platform gets the dust, so the shares always sum to `grace_in`.
pub fn waterfall(grace_in: u64, a: &WaterfallArgs) -> Shares {
    let g = grace_in as u128;
    let mut s = Shares::default();
    let mut burn = g * a.burn_bps as u128 / BPS;
    let tithe = g * a.tithe_bps as u128 / BPS;
    let mut rem = g - burn - tithe;
    match a.kind {
        SpaceKindMath::Temple => s.tithe = tithe as u64,
        SpaceKindMath::Shrine => burn += tithe,
    }
    let charity = rem * a.charity_bps as u128 / BPS;
    rem -= charity;
    let keeper = rem * a.keeper_bps as u128 / BPS;
    rem -= keeper;
    if a.has_keeper {
        s.keeper = keeper as u64;
    } else {
        burn += keeper;
    }
    let owner = rem * a.stage_bps as u128 / BPS;
    rem -= owner;
    let creator = if a.platform_item { 0 } else { creator_marginal(rem, a.creator_lifetime_cents, a.usd_cents) };
    rem -= creator;
    s.burn = burn as u64;
    s.charity = charity as u64;
    s.owner = owner as u64;
    s.creator = creator as u64;
    s.platform = rem as u64;
    s
}

/// Self-purchases (the buyer is the item's creator, the space's keeper or its verified owner).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SelfPurchasePolicy {
    /// St1-F2 (the freeze today): the shares are unchanged, but the purchase earns no Temple Power,
    /// no Blessing base (paid_offerings_30d) and no creator-band progress.
    F2ExcludeFromPower,
    /// St1 S1 (proposed by Stilgariel, pending Arhmagos): the purchase counts fully for TP, the
    /// Blessing base and ranks, but the buyer's OWN keeper/owner/creator shares burn. Still no
    /// creator-band progress (and never part of the Effort base or the booster).
    S1CountAndBurnOwnShares,
}

/// THE switch (Thoth, 2026-12-04): F2 ships until Arhmagos confirms S1.
pub const SELF_PURCHASE_POLICY: SelfPurchasePolicy = SelfPurchasePolicy::F2ExcludeFromPower;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SelfPurchaseOutcome {
    pub counts_for_power: bool,
    pub counts_for_creator_band: bool,
}

pub fn apply_self_purchase(
    policy: SelfPurchasePolicy,
    shares: &mut Shares,
    buyer_is_keeper: bool,
    buyer_is_owner: bool,
    buyer_is_creator: bool,
) -> SelfPurchaseOutcome {
    if !(buyer_is_keeper || buyer_is_owner || buyer_is_creator) {
        return SelfPurchaseOutcome { counts_for_power: true, counts_for_creator_band: true };
    }
    match policy {
        SelfPurchasePolicy::F2ExcludeFromPower => {
            SelfPurchaseOutcome { counts_for_power: false, counts_for_creator_band: false }
        }
        SelfPurchasePolicy::S1CountAndBurnOwnShares => {
            for (is_self, share) in [
                (buyer_is_keeper, &mut shares.keeper),
                (buyer_is_owner, &mut shares.owner),
                (buyer_is_creator, &mut shares.creator),
            ] {
                if is_self {
                    shares.burn += *share;
                    *share = 0;
                }
            }
            SelfPurchaseOutcome { counts_for_power: true, counts_for_creator_band: false }
        }
    }
}

/// Astral per hour (milli-Astral) by God's Grace Force tier (GGF in USD cents at mint).
/// Freeze §6 / St1: $20 → 0.1 · $100 → 0.2 · $250 → 0.4 · $500 → 0.8 · $1,000 → 2.5; below $20 → 0.
pub fn astral_milli_per_hour(ggf_cents: u64) -> u64 {
    const TIERS: [(u64, u64); 5] = [(100_000, 2_500), (50_000, 800), (25_000, 400), (10_000, 200), (2_000, 100)];
    for (min, rate) in TIERS {
        if ggf_cents >= min {
            return rate;
        }
    }
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    // St1 parameters (st1_g1_params.json)
    const V_SOL0: u64 = 30_000_000_000;
    const V_TOK0: u64 = 1_100_000_000_000_000;

    fn grace_raw(g: f64) -> u64 {
        (g * 1_000_000.0).round() as u64
    }

    #[test]
    fn st1_curve_impact_vectors() {
        // (sol_in, grace_out) from St1; raw = Grace × 1e6, floored by the program
        for (sol, grace) in [(0.01, 366_544.485171), (0.1, 3_654_485.049833), (1.0, 35_483_870.967741), (5.0, 157_142_857.142857)] {
            let out = curve_buy_out(V_SOL0, V_TOK0, (sol * 1e9) as u64).unwrap();
            assert_eq!(out, grace_raw(grace), "sol_in {sol}");
        }
    }

    #[test]
    fn st1_grace_per_usd_vectors() {
        // (sol_usd, usd, lamports, grace)
        let v = [
            (150, 1, 6_666_667, 244_390.147742),
            (150, 5, 33_333_334, 1_220_865.729162),
            (150, 20, 133_333_334, 4_867_256.661396),
            (150, 100, 666_666_667, 23_913_043.489957),
            (250, 1, 4_000_000, 146_647.113718),
            (250, 5, 20_000_000, 732_844.770153),
            (250, 20, 80_000_000, 2_925_531.914893),
            (250, 100, 400_000_000, 14_473_684.210526),
        ];
        for (sol_usd, usd, lamports, grace) in v {
            let lam = usd_cents_to_lamports(usd * 100, sol_usd * 1_000_000).unwrap();
            assert_eq!(lam, lamports, "${usd} at SOL ${sol_usd}");
            assert_eq!(curve_buy_out(V_SOL0, V_TOK0, lam).unwrap(), grace_raw(grace), "${usd} at SOL ${sol_usd}");
        }
    }

    fn args(kind: SpaceKindMath) -> WaterfallArgs {
        WaterfallArgs {
            kind,
            burn_bps: 500,
            tithe_bps: 500,
            charity_bps: 0,
            keeper_bps: 500,
            has_keeper: true,
            stage_bps: 0,
            platform_item: false,
            creator_lifetime_cents: 0,
            usd_cents: 1_000,
        }
    }

    fn sh(burn: u64, tithe: u64, charity: u64, keeper: u64, owner: u64, creator: u64, platform: u64) -> Shares {
        Shares { burn, tithe, charity, keeper, owner, creator, platform }
    }

    #[test]
    fn st1_waterfall_vectors() {
        let g = 1_000_000_000_000;
        assert_eq!(
            waterfall(g, &args(SpaceKindMath::Temple)),
            sh(50_000_000_000, 50_000_000_000, 0, 45_000_000_000, 0, 470_250_000_000, 384_750_000_000),
            "temple_keeper_initiate"
        );
        assert_eq!(
            waterfall(g, &args(SpaceKindMath::Shrine)),
            sh(100_000_000_000, 0, 0, 45_000_000_000, 0, 470_250_000_000, 384_750_000_000),
            "shrine_keeper_initiate"
        );
        let mut a = args(SpaceKindMath::Temple);
        a.platform_item = true;
        assert_eq!(
            waterfall(g, &a),
            sh(50_000_000_000, 50_000_000_000, 0, 45_000_000_000, 0, 0, 855_000_000_000),
            "temple_platform_item"
        );
        let mut a = args(SpaceKindMath::Temple);
        a.charity_bps = 5_000;
        assert_eq!(
            waterfall(g, &a),
            sh(50_000_000_000, 50_000_000_000, 450_000_000_000, 22_500_000_000, 0, 235_125_000_000, 192_375_000_000),
            "temple_charity_50"
        );
        let mut a = args(SpaceKindMath::Temple);
        a.creator_lifetime_cents = 999_500;
        assert_eq!(
            waterfall(g, &a),
            sh(50_000_000_000, 50_000_000_000, 0, 45_000_000_000, 0, 534_375_000_000, 320_625_000_000),
            "temple_band_crossing"
        );
        let mut a = args(SpaceKindMath::Temple);
        a.stage_bps = 9_000;
        a.creator_lifetime_cents = 200_000_000;
        a.usd_cents = 100_000;
        assert_eq!(
            waterfall(g, &a),
            sh(50_000_000_000, 50_000_000_000, 0, 45_000_000_000, 769_500_000_000, 76_950_000_000, 8_550_000_000),
            "temple_sovereign_archon"
        );
    }

    #[test]
    fn token_shrine_without_keeper_burns_the_keeper_share() {
        let mut a = args(SpaceKindMath::Shrine);
        a.has_keeper = false;
        let s = waterfall(1_000_000_000_000, &a);
        assert_eq!(s.keeper, 0);
        assert_eq!(s.burn, 145_000_000_000); // 5% + 5% (Shrine tithe) + 4.5% keeper share
        assert_eq!(s.total(), 1_000_000_000_000);
    }

    #[test]
    fn st1_v1_11_token_shrine_no_keeper_vector() {
        // St1 addendum v1.11: a G1 Token Shrine (no keeper → the keeper share burns), platform item.
        let mut a = args(SpaceKindMath::Shrine);
        a.has_keeper = false;
        a.platform_item = true;
        assert_eq!(
            waterfall(1_000_000_000_000, &a),
            sh(145_000_000_000, 0, 0, 0, 0, 0, 855_000_000_000),
            "token_shrine_no_keeper_v1_11"
        );
    }

    #[test]
    fn s1_self_purchase_sovereign_archon_vector() {
        // St1 S1 vector: the buyer is keeper + Sovereign owner + Archon creator → all own shares burn.
        let mut a = args(SpaceKindMath::Temple);
        a.stage_bps = 9_000;
        a.creator_lifetime_cents = 200_000_000;
        a.usd_cents = 100_000;
        let mut s = waterfall(1_000_000_000_000, &a);
        let o = apply_self_purchase(SelfPurchasePolicy::S1CountAndBurnOwnShares, &mut s, true, true, true);
        assert_eq!(s, sh(941_450_000_000, 50_000_000_000, 0, 0, 0, 0, 8_550_000_000));
        assert_eq!(o, SelfPurchaseOutcome { counts_for_power: true, counts_for_creator_band: false });
        assert_eq!(s.total(), 1_000_000_000_000);
    }

    #[test]
    fn f2_self_purchase_keeps_shares_but_earns_no_power() {
        let a = args(SpaceKindMath::Temple);
        let before = waterfall(1_000_000_000_000, &a);
        let mut s = before;
        let o = apply_self_purchase(SelfPurchasePolicy::F2ExcludeFromPower, &mut s, false, false, true);
        assert_eq!(s, before);
        assert_eq!(o, SelfPurchaseOutcome { counts_for_power: false, counts_for_creator_band: false });
        // Not a self-purchase: counts for everything under either policy.
        for p in [SelfPurchasePolicy::F2ExcludeFromPower, SelfPurchasePolicy::S1CountAndBurnOwnShares] {
            let mut s = before;
            assert_eq!(apply_self_purchase(p, &mut s, false, false, false), SelfPurchaseOutcome { counts_for_power: true, counts_for_creator_band: true });
            assert_eq!(s, before);
        }
    }

    #[test]
    fn waterfall_always_sums_to_the_input() {
        let mut x: u64 = 0x9E37_79B9_7F4A_7C15;
        for _ in 0..20_000 {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            let g = x % 1_000_000_000_000_000;
            let mut a = args(if x & 1 == 0 { SpaceKindMath::Temple } else { SpaceKindMath::Shrine });
            a.charity_bps = ((x >> 8) % 5_001) as u16;
            a.stage_bps = [0, 5_000, 7_500, 9_000][((x >> 20) % 4) as usize];
            a.has_keeper = (x >> 3) & 1 == 0;
            a.platform_item = (x >> 5) & 1 == 0;
            a.creator_lifetime_cents = (x >> 24) % 300_000_000;
            a.usd_cents = 1 + (x >> 40) % 10_000_000;
            assert_eq!(waterfall(g, &a).total(), g as u128);
        }
    }

    #[test]
    fn st1_astral_tier_edges() {
        for (ggf, rate) in [
            (0, 0), (1_999, 0), (2_000, 100), (9_999, 100), (10_000, 200), (25_000, 400),
            (50_000, 800), (99_999, 800), (100_000, 2_500), (500_000, 2_500),
        ] {
            assert_eq!(astral_milli_per_hour(ggf), rate, "ggf {ggf}");
        }
    }

    #[test]
    fn f1_sell_cannot_buy_back_more_than_was_sold() {
        // Fresh curve: nothing sold → any sell is rejected.
        assert_eq!(curve_sell_out(V_SOL0, V_TOK0, V_TOK0, 1), Err(MathError::SellExceedsSold));
        // Buy 1 SOL, then sell back exactly what was bought: allowed; one raw unit more: rejected.
        let out = curve_buy_out(V_SOL0, V_TOK0, 1_000_000_000).unwrap();
        let (vs, vt) = (V_SOL0 + 1_000_000_000, V_TOK0 - out);
        let back = curve_sell_out(vs, vt, V_TOK0, out).unwrap();
        assert!(back <= 1_000_000_000, "the round trip never returns more SOL than was paid");
        assert_eq!(curve_sell_out(vs, vt, V_TOK0, out + 1), Err(MathError::SellExceedsSold));
    }

    #[test]
    fn k_never_decreases_and_real_sol_never_goes_negative() {
        let (mut vs, mut vt) = (V_SOL0, V_TOK0);
        let mut x: u64 = 42;
        for _ in 0..20_000 {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            let k_before = vs as u128 * vt as u128;
            if x & 1 == 0 {
                let dx = 1 + x % 3_000_000_000;
                if let Ok(out) = curve_buy_out(vs, vt, dx) {
                    vs += dx;
                    vt -= out;
                }
            } else {
                let sold = V_TOK0 - vt;
                if sold == 0 {
                    continue;
                }
                let dy = 1 + x % sold;
                if let Ok(sol) = curve_sell_out(vs, vt, V_TOK0, dy) {
                    vs -= sol;
                    vt += dy;
                }
            }
            assert!(vs as u128 * vt as u128 >= k_before, "k decreased");
            assert!(vs >= V_SOL0, "real SOL went negative: vs {vs} < v_sol0");
            assert!(vt <= V_TOK0);
        }
    }

    #[test]
    fn usd_rounds_up_and_fee_rounds_down() {
        assert_eq!(usd_cents_to_lamports(1, 3_000_000_000_000), Ok(4)); // 3.33 lamports rounds UP to 4
        assert_eq!(fee_on(66_666, 100), 666);
        assert_eq!(usd_cents_to_lamports(100, 0), Err(MathError::Overflow));
    }
}
