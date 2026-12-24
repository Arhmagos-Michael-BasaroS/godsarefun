//! Pure integer math for `shrine`: the curve, USD → lamports, the split of a purchase, Grace and the Astral tiers. No accounts, no Anchor: every function is unit-tested natively against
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
/// (the floor favours the curve, so k never decreases). No instruction buys any more: the tests use it to put coins in
/// place for `sell`.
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

/// What a visitor receives for one cent of offerings, and for one prayer. The same in every space while there is one round.
pub const GRACE_PER_CENT: u64 = 100;

/// Grace by where it came from. Offerings cost money and prayers almost nothing, so the two are never mixed: paid Grace may one
/// day move shares between the artist and the keeper, and prayers must not.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Grace {
    pub paid: u64,
    pub prayer: u64,
}

/// What a visitor still has in one space.
pub fn grace_left(paid_cents: u64, prayers: u64, spent_paid: u64, spent_prayer: u64) -> Grace {
    Grace {
        paid: paid_cents.saturating_mul(GRACE_PER_CENT).saturating_sub(spent_paid),
        prayer: prayers.saturating_mul(GRACE_PER_CENT).saturating_sub(spent_prayer),
    }
}

/// The parts that make up `cost`, prayers first. None = not enough.
pub fn spend_grace(left: Grace, cost: u64) -> Option<Grace> {
    let prayer = left.prayer.min(cost);
    let paid = cost - prayer;
    (paid <= left.paid).then_some(Grace { paid, prayer })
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

    // St1 parameters (st1_g1_params.json): the first curve, still stored in the spaces opened before freeze v1.16.
    const V_SOL0: u64 = 30_000_000_000;
    const V_TOK0: u64 = 1_100_000_000_000_000;

    fn grace_raw(g: f64) -> u64 {
        (g * 1_000_000.0).round() as u64
    }

    #[test]
    fn grace_is_spent_from_prayers_first_and_never_twice() {
        let left = grace_left(500, 3, 0, 0);
        assert_eq!(left, Grace { paid: 50_000, prayer: 300 });
        assert_eq!(spend_grace(left, 10_000), Some(Grace { paid: 9_700, prayer: 300 }));
        assert_eq!(spend_grace(left, 200), Some(Grace { paid: 0, prayer: 200 }));
        assert_eq!(spend_grace(left, 50_300), Some(Grace { paid: 50_000, prayer: 300 }), "to the last one");
        assert_eq!(spend_grace(left, 50_301), None);
        assert_eq!(grace_left(500, 3, 9_700, 300), Grace { paid: 40_300, prayer: 0 });
        // Numbers nobody can reach don't wrap around: neither what came in nor what went out.
        assert_eq!(grace_left(u64::MAX, u64::MAX, 0, 0), Grace { paid: u64::MAX, prayer: u64::MAX });
        assert_eq!(grace_left(1, 1, 101, 101), Grace { paid: 0, prayer: 0 });
        assert_eq!(spend_grace(Grace { paid: 0, prayer: 0 }, u64::MAX), None);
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
