//! Memorials (freeze v1.15): a free daily candle; a paid candle or incense, final sale: the price waits in
//! escrow for 3 days and is then released to the keeper and the treasury; only a closed memorial gives it back. No Grace, no curve, no ranking.
use super::*;
use anchor_lang::solana_program::instruction::AccountMeta;
use shrine::{MEMORIAL_ESCROW_BASE, MEMORIAL_FIRST_WEEK_SECONDS, MEMORIAL_WAIT_SECONDS, SEED_MEMORIAL, SEED_MEMORIAL_CONFIG, SEED_MEMORIAL_ESCROW, SEED_MEMORIAL_RECEIPT, SEED_VIGIL};

const DAY: i64 = 86_400;
const CANDLE_CENTS: u64 = 100;
const INCENSE_CENTS: u64 = 300;
/// What Metaplex Core adds to an asset's rent at the mint (measured 19 Dec 2026). It is the network's cost, not ours.
const CORE_ASSET_FEE: u64 = 1_500_000;

fn goods_pda() -> Pubkey { pda(&[SEED_MEMORIAL_CONFIG]) }
fn memorial_pda(id: &Pubkey) -> Pubkey { pda(&[SEED_MEMORIAL, id.as_ref()]) }
fn escrow_pda(m: &Pubkey) -> Pubkey { pda(&[SEED_MEMORIAL_ESCROW, m.as_ref()]) }
fn receipt_pda(asset: &Pubkey) -> Pubkey { pda(&[SEED_MEMORIAL_RECEIPT, asset.as_ref()]) }
fn vigil_pda(m: &Pubkey, w: &Pubkey) -> Pubkey { pda(&[SEED_VIGIL, m.as_ref(), w.as_ref()]) }

fn good(name: &str, cents: u64) -> MemorialGood {
    MemorialGood { usd_cents: cents, name: name.into(), uri: "https://godsare.fun/relics/memorial/{id}/x.json".into() }
}
fn goods_ix(admin: &Pubkey, candle: MemorialGood, incense: MemorialGood) -> Instruction {
    Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::SetMemorialGoods { candle, incense }.data(),
        shrine::accounts::SetMemorialGoods { admin: *admin, config: config_pda(), memorial_config: goods_pda(), system_program: sys() }
            .to_account_metas(None),
    )
}
fn open_ix(admin: &Pubkey, id: Pubkey, mode: MemorialMode) -> Instruction { open_kept_ix(admin, id, mode, Pubkey::default(), 0) }
fn open_kept_ix(admin: &Pubkey, id: Pubkey, mode: MemorialMode, keeper: Pubkey, keeper_bps: u16) -> Instruction {
    let memorial = memorial_pda(&id);
    Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::OpenMemorial { memorial_id: id, mode, record_hash: [7; 32], keeper, keeper_bps }.data(),
        shrine::accounts::OpenMemorial { admin: *admin, config: config_pda(), memorial, escrow: escrow_pda(&memorial), system_program: sys() }
            .to_account_metas(None),
    )
}
fn set_ix(admin: &Pubkey, memorial: Pubkey, sales_open: Option<bool>, record_hash: Option<[u8; 32]>) -> Instruction {
    Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::SetMemorial { sales_open, record_hash }.data(),
        shrine::accounts::ManageMemorial { admin: *admin, config: config_pda(), memorial }.to_account_metas(None),
    )
}
fn void_ix(admin: &Pubkey, memorial: Pubkey, reason: VoidReason) -> Instruction {
    Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::VoidMemorial { reason }.data(),
        shrine::accounts::ManageMemorial { admin: *admin, config: config_pda(), memorial }.to_account_metas(None),
    )
}
fn light_ix(payer: &Pubkey, wallet: &Pubkey, memorial: Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::LightCandle {}.data(),
        shrine::accounts::LightCandle { payer: *payer, wallet: *wallet, memorial, vigil: vigil_pda(&memorial, wallet), system_program: sys() }
            .to_account_metas(None),
    )
}
struct Offer { memorial: Pubkey, kind: MemorialOffering, rate: u64, expires: i64, max: u64 }
fn offer_ixs(env: &Env, buyer: &Pubkey, asset: &Pubkey, o: &Offer, signer: &Keypair) -> Vec<Instruction> {
    vec![
        quote_ix(signer, o.rate, o.expires),
        Instruction::new_with_bytes(
            shrine::ID,
            &shrine::instruction::OfferAtMemorial { kind: o.kind, sol_usd_micro: o.rate, quote_expires_at: o.expires, max_lamports: o.max }.data(),
            shrine::accounts::OfferAtMemorial {
                buyer: *buyer, config: config_pda(), memorial_config: goods_pda(), memorial: o.memorial, escrow: escrow_pda(&o.memorial),
                receipt: receipt_pda(asset), asset: *asset, collection: env.collection, authority: authority_pda(),
                instructions: INSTRUCTIONS_SYSVAR_ID, system_program: sys(), mpl_core_program: MPL_CORE_ID,
            }
            .to_account_metas(None),
        ),
    ]
}
fn refund_ix(env: &Env, buyer: &Pubkey, memorial: Pubkey, asset: &Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::RefundOffering {}.data(),
        shrine::accounts::RefundOffering {
            buyer: *buyer, config: config_pda(), memorial, escrow: escrow_pda(&memorial), receipt: receipt_pda(asset), asset: *asset,
            collection: env.collection, system_program: sys(), mpl_core_program: MPL_CORE_ID,
        }
        .to_account_metas(None),
    )
}
fn release_ix(env: &Env, memorial: Pubkey, asset: &Pubkey, buyer: &Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::ReleaseOffering {}.data(),
        shrine::accounts::ReleaseOffering {
            config: config_pda(), memorial, escrow: escrow_pda(&memorial), receipt: receipt_pda(asset), buyer: *buyer, treasury: env.treasury.pubkey(),
        }
        .to_account_metas(None),
    )
}

fn claim_ix(keeper: &Pubkey, memorial: Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::ClaimKeeperShare {}.data(),
        shrine::accounts::ClaimKeeperShare { keeper: *keeper, memorial, escrow: escrow_pda(&memorial) }.to_account_metas(None),
    )
}

/// Equal shares (Arhmagos, 22 Dec): keeper 47.50, the artist 47.50, We 5. The candle is Ours, so the treasury gets the rest.
const KEEPER_BPS: u16 = 4_750;
fn keeper_part(lamports: u64) -> u64 { (lamports as u128 * KEEPER_BPS as u128 / 10_000) as u64 }

struct Bench { env: Env, admin: Keypair, m: Pubkey }
fn bench_mode(mode: MemorialMode) -> Bench {
    let mut env = setup();
    let admin = env.admin.insecure_clone();
    env.send(&[goods_ix(&admin.pubkey(), good("Vigil Wax Candle", CANDLE_CENTS), good("Cedar Incense", INCENSE_CENTS))], &admin, &[]).expect("goods");
    let id = Keypair::new().pubkey();
    env.set_time(T0 - 10 * DAY); // opened long before the first sale; the first week has its own test
    env.send(&[open_ix(&admin.pubkey(), id, mode)], &admin, &[]).expect("open_memorial");
    env.set_time(T0);
    Bench { env, admin, m: memorial_pda(&id) }
}
fn bench() -> Bench { bench_mode(MemorialMode::Event) }
/// The same, with a second memorial that has a keeper.
fn bench_kept() -> (Bench, Keypair) {
    let mut b = bench();
    let (keeper, id, a) = (b.env.user(1), Keypair::new().pubkey(), b.admin.insecure_clone());
    b.env.set_time(T0 - 10 * DAY);
    b.env.send(&[open_kept_ix(&a.pubkey(), id, MemorialMode::Event, keeper.pubkey(), KEEPER_BPS)], &a, &[]).expect("open with a keeper");
    b.env.set_time(T0);
    b.m = memorial_pda(&id);
    (b, keeper)
}
impl Bench {
    /// We close the memorial: the only way to a refund.
    fn close(&mut self) {
        let (a, m) = (self.admin.insecure_clone(), self.m);
        self.env.send(&[void_ix(&a.pubkey(), m, VoidReason::FalseReport)], &a, &[]).expect("void");
    }
    fn claim(&mut self, keeper: &Keypair) -> Result<u64, String> {
        // The admin pays the network's fee, so the keeper's balance moves by the share alone.
        let (ix, payer) = (claim_ix(&keeper.pubkey(), self.m), self.admin.insecure_clone());
        self.env.send(&[ix], &payer, &[keeper])
    }
    fn offer(&mut self, buyer: &Keypair, kind: MemorialOffering) -> Result<Pubkey, String> {
        let m = self.m;
        self.offer_at(m, buyer, kind)
    }
    fn offer_at(&mut self, m: Pubkey, buyer: &Keypair, kind: MemorialOffering) -> Result<Pubkey, String> {
        let asset = Keypair::new();
        let o = Offer { memorial: m, kind, rate: RATE, expires: self.env.now() + 60, max: SOL };
        let ixs = offer_ixs(&self.env, &buyer.pubkey(), &asset.pubkey(), &o, &self.env.quote.insecure_clone());
        self.env.send(&ixs, buyer, &[&asset]).map(|_| asset.pubkey())
    }
    fn refund(&mut self, buyer: &Keypair, asset: &Pubkey) -> Result<u64, String> {
        let ix = refund_ix(&self.env, &buyer.pubkey(), self.m, asset);
        self.env.send(&[ix], buyer, &[])
    }
    fn release(&mut self, cranker: &Keypair, asset: &Pubkey, buyer: &Pubkey) -> Result<u64, String> {
        let ix = release_ix(&self.env, self.m, asset, buyer);
        self.env.send(&[ix], cranker, &[])
    }
    fn memorial(&self) -> Memorial { self.env.state(&self.m) }
    fn escrow(&self) -> u64 { self.env.lamports(&escrow_pda(&self.m)) }
    /// Thoth (a): an inequality. Anyone may add lamports; nobody may take the buyers' money.
    fn check_money(&self, open: &[Pubkey]) {
        let held = self.memorial().held_lamports;
        let sum: u64 = open.iter().map(|a| self.env.state::<MemorialReceipt>(&receipt_pda(a)).lamports).sum();
        assert_eq!(held, sum, "held = the sum of the open receipts");
        assert_eq!(self.memorial().offerings_held, open.len() as u64);
        assert!(self.escrow() >= MEMORIAL_ESCROW_BASE + held + self.memorial().keeper_due, "escrow ≥ our base + held + the keeper's");
    }
}
fn system_transfer(from: &Pubkey, to: &Pubkey, lamports: u64) -> Instruction {
    anchor_lang::solana_program::system_instruction::transfer(from, to, lamports)
}
fn price(cents: u64) -> u64 { math::usd_cents_to_lamports(cents, RATE).unwrap() }
fn gone(env: &Env, key: &Pubkey) -> bool { env.svm.get_account(key).map(|a| a.data.len() <= 1).unwrap_or(true) }
fn refused(r: Result<impl Sized, String>, e: ShrineError) {
    let want = code(e);
    match r { Ok(_) => panic!("expected {want}, but it succeeded"), Err(m) => assert!(m.contains(&want), "expected {want}, got {m}") }
}

#[test]
fn only_the_admin_opens_a_memorial_and_sales_are_on_from_day_one() {
    for mode in [MemorialMode::Event, MemorialMode::PublicFigure] {
        let b = bench_mode(mode);
        let m = b.memorial();
        assert!(m.sales_open, "Arhmagos, 19 Dec: on sale from day 1, public figures too");
        assert!(m.status == MemorialStatus::Open && m.mode == mode && m.record_hash == [7; 32]);
        assert_eq!((m.charity, m.charity_bps, m.held_lamports, m.offerings_held, m.candles_free), (Pubkey::default(), 0, 0, 0, 0));
        assert_eq!(b.escrow(), MEMORIAL_ESCROW_BASE, "our own base, from the first moment");
        // No Grace, no curve: none of a space's token accounts exist for it.
        for seed in [SEED_GRACE, SEED_CURVE_VAULT, SEED_RESERVE_VAULT, SEED_TITHE_VAULT] {
            assert!(b.env.svm.get_account(&vault(seed, &b.m)).is_none());
        }
    }
    let mut b = bench();
    let thief = b.env.user(5);
    let id = Keypair::new().pubkey();
    refused(b.env.send(&[open_ix(&thief.pubkey(), id, MemorialMode::Event)], &thief, &[]), ShrineError::Unauthorized);
    refused(b.env.send(&[goods_ix(&thief.pubkey(), good("A", 1), good("B", 1))], &thief, &[]), ShrineError::Unauthorized);
    refused(b.env.send(&[set_ix(&thief.pubkey(), b.m, Some(false), None)], &thief, &[]), ShrineError::Unauthorized);
    refused(b.env.send(&[void_ix(&thief.pubkey(), b.m, VoidReason::Other)], &thief, &[]), ShrineError::Unauthorized);
    // Family memorials need their own privacy design first.
    let a = b.admin.insecure_clone();
    refused(b.env.send(&[open_ix(&a.pubkey(), id, MemorialMode::Family)], &a, &[]), ShrineError::MemorialModeNotReady);
    for bad in [good("", 100), good("Candle", 0), MemorialGood { usd_cents: 100, name: "Candle".into(), uri: "http://x.y/{id}".into() },
        MemorialGood { usd_cents: 100, name: "Candle".into(), uri: "https://godsare.fun/relics/one-for-all.json".into() }] {
        assert!(b.env.send(&[goods_ix(&a.pubkey(), bad, good("B", 1))], &a, &[]).is_err());
    }
}

#[test]
fn the_free_candle_is_once_a_day_and_the_payer_can_be_someone_else() {
    let mut b = bench();
    let sponsor = b.env.user(2);
    let visitor = Keypair::new(); // no SOL at all
    let ix = light_ix(&sponsor.pubkey(), &visitor.pubkey(), b.m);
    b.env.send(&[ix.clone()], &sponsor, &[&visitor]).expect("a visitor without SOL lights a candle");
    assert_eq!(b.env.lamports(&visitor.pubkey()), 0);
    refused(b.env.send(&[ix.clone()], &sponsor, &[&visitor]), ShrineError::AlreadyLitToday);
    b.env.set_time((T0.div_euclid(DAY) + 1) * DAY); // the first second of the next UTC day
    b.env.send(&[ix], &sponsor, &[&visitor]).expect("the next day");
    assert_eq!(b.memorial().candles_free, 2);
    let v: MemorialVigil = b.env.state(&vigil_pda(&b.m, &visitor.pubkey()));
    assert_eq!((v.candles, v.wallet, v.memorial), (2, visitor.pubkey(), b.m));
    assert_eq!(b.memorial().held_lamports, 0, "free: nothing is taken");
}

#[test]
fn an_offering_puts_the_exact_price_in_escrow_and_gives_the_nft_to_the_giver() {
    let mut b = bench();
    let buyer = b.env.user(5);
    let (t0, e0) = (b.env.lamports(&b.env.treasury.pubkey()), b.escrow());
    let candle = b.offer(&buyer, MemorialOffering::Candle).expect("candle");
    let incense = b.offer(&buyer, MemorialOffering::Incense).expect("incense");
    assert_eq!(b.escrow() - e0, price(CANDLE_CENTS) + price(INCENSE_CENTS), "the whole price, and no fee");
    assert_eq!(b.env.lamports(&b.env.treasury.pubkey()), t0, "the treasury gets nothing yet");
    b.check_money(&[candle, incense]);
    let r: MemorialReceipt = b.env.state(&receipt_pda(&incense));
    assert_eq!((r.memorial, r.asset, r.buyer, r.lamports), (b.m, incense, buyer.pubkey(), price(INCENSE_CENTS)));
    assert!(r.kind == MemorialOffering::Incense && r.release_from == b.env.now() + 3 * DAY);
    assert_eq!(MEMORIAL_WAIT_SECONDS, 3 * DAY);
    let acc = b.env.svm.get_account(&candle).unwrap();
    assert_eq!(acc.owner.to_bytes(), MPL_CORE_ID.to_bytes());
    assert_eq!(&acc.data[1..33], buyer.pubkey().to_bytes().as_slice(), "it belongs to the giver, for the own Altar");
    assert!(acc.data.windows(32).any(|w| w == b.env.collection.to_bytes()), "in the relics collection");
}

/// Core's own instructions, sent straight to the real Core program, as any wallet or marketplace could.
fn core_ixs(b: &Bench, asset: &Pubkey, by: &Pubkey, to: &Pubkey) -> [(&'static str, Instruction); 3] {
    use mpl_core::instructions::{BurnV1Builder, TransferV1Builder, UpdatePluginV1Builder};
    use mpl_core::types::{PermanentFreezeDelegate, Plugin};
    let col = Some(b.env.collection);
    [
        ("pass it on", TransferV1Builder::new().asset(*asset).collection(col).payer(*by).new_owner(*to).instruction()),
        ("burn it", BurnV1Builder::new().asset(*asset).collection(col).payer(*by).instruction()),
        ("unfreeze it", UpdatePluginV1Builder::new().asset(*asset).collection(col).payer(*by)
            .plugin(Plugin::PermanentFreezeDelegate(PermanentFreezeDelegate { frozen: false })).instruction()),
    ]
}

/// A memory is not for trade (Arhmagos, 15 and 23 Dec 2026). It also protects a third person: a refund burns the NFT, and
/// nobody may have bought it from the giver in the meantime.
#[test]
fn a_memorial_nft_stays_with_its_giver_for_good() {
    let mut b = bench();
    let (giver, stranger) = (b.env.user(5), b.env.user(5));
    let x = b.offer(&giver, MemorialOffering::Candle).unwrap();
    let nobody_can = |b: &mut Bench, when: &str| {
        for who in [&giver, &stranger] {
            for (what, ix) in core_ixs(b, &x, &who.pubkey(), &stranger.pubkey()) {
                assert!(b.env.send(&[ix], who, &[]).is_err(), "{when}: somebody could {what}");
            }
        }
        let acc = b.env.svm.get_account(&x).unwrap();
        assert_eq!(&acc.data[1..33], giver.pubkey().to_bytes().as_slice(), "{when}: still the giver's");
    };
    nobody_can(&mut b, "while the payment waits");
    b.env.set_time(T0 + 3 * DAY);
    let before = b.env.svm.get_account(&x).unwrap();
    b.release(&stranger, &x, &giver.pubkey()).expect("release");
    let after = b.env.svm.get_account(&x).unwrap();
    assert_eq!((before.data, before.lamports), (after.data, after.lamports), "a release doesn't touch the NFT");
    nobody_can(&mut b, "after the payment went out");
    // An ordinary NFT of the shop can be passed on: the instruction above is a real one, and only the freeze refuses it.
    let t = temple_with_relic(&mut b.env, 500);
    let y = purchase::keep_one(&mut b.env, &giver, &t);
    let [(_, pass_on), ..] = core_ixs(&b, &y, &giver.pubkey(), &stranger.pubkey());
    b.env.send(&[pass_on], &giver, &[]).expect("a relic of the shop can be given away");
}

/// The giver can't remove the NFT, and a family may ask us to take a name away. So nothing on the chain names anybody: the
/// name is the good's own, and the link holds only the start of the memorial's id. The file behind it is ours to change.
#[test]
fn each_memorial_has_its_own_link_and_no_name_is_written_on_the_chain() {
    let mut b = bench();
    let (giver, a, id) = (b.env.user(9), b.admin.insecure_clone(), Keypair::new().pubkey());
    b.env.send(&[open_ix(&a.pubkey(), id, MemorialMode::Event)], &a, &[]).unwrap();
    let (first, other) = (b.m, memorial_pda(&id));
    let mut links = vec![];
    for m in [first, other] {
        let x = b.offer_at(m, &giver, MemorialOffering::Candle).unwrap();
        let start: String = b.env.state::<Memorial>(&m).memorial_id.to_bytes()[..8].iter().map(|n| format!("{n:02x}")).collect();
        let link = format!("https://godsare.fun/relics/memorial/{start}/x.json");
        let data = b.env.svm.get_account(&x).unwrap().data;
        // The asset's own layout: key, owner, update authority (1 + 32), then the name and the link, each with its length.
        let text = |at: usize| { let n = u32::from_le_bytes(data[at..at + 4].try_into().unwrap()) as usize; String::from_utf8(data[at + 4..at + 4 + n].to_vec()).unwrap() };
        let name = text(66);
        assert_eq!((name.as_str(), text(66 + 4 + name.len())), ("Vigil Wax Candle", link.clone()));
        links.push(link);
    }
    assert_ne!(links[0], links[1], "another memorial, another link");
}

/// After a closing the refund burns it out of the giver's wallet, frozen as it is, and only for the giver.
#[test]
fn a_refund_takes_the_nft_back_from_the_givers_wallet() {
    let mut b = bench();
    let (giver, thief) = (b.env.user(5), b.env.user(5));
    let (x, kept) = (b.offer(&giver, MemorialOffering::Candle).unwrap(), b.offer(&giver, MemorialOffering::Incense).unwrap());
    b.close();
    refused(b.refund(&thief, &x), ShrineError::Unauthorized);
    let e0 = b.escrow();
    b.refund(&giver, &x).expect("refund");
    assert!(gone(&b.env, &x) && e0 - b.escrow() == price(CANDLE_CENTS), "the money comes back and the NFT is gone: never both");
    assert!(b.refund(&giver, &x).is_err() && e0 - b.escrow() == price(CANDLE_CENTS), "and never twice");
    assert_eq!(&b.env.svm.get_account(&kept).unwrap().data[1..33], giver.pubkey().to_bytes().as_slice(), "the other one is untouched");
    b.check_money(&[kept]);
}

#[test]
fn an_offering_needs_our_fresh_quote_a_fair_price_and_open_sales() {
    let mut b = bench();
    let buyer = b.env.user(5);
    let quote = b.env.quote.insecure_clone();
    let now = b.env.now();
    let try_offer = |b: &mut Bench, f: &dyn Fn(&mut Offer), signer: &Keypair| {
        let asset = Keypair::new();
        let mut o = Offer { memorial: b.m, kind: MemorialOffering::Candle, rate: RATE, expires: now + 60, max: SOL };
        f(&mut o);
        let ixs = offer_ixs(&b.env, &buyer.pubkey(), &asset.pubkey(), &o, signer);
        b.env.send(&ixs, &buyer, &[&asset])
    };
    refused(try_offer(&mut b, &|_| {}, &Keypair::new()), ShrineError::QuoteInvalid);
    refused(try_offer(&mut b, &|o| o.expires = now - 1, &quote), ShrineError::QuoteExpired);
    refused(try_offer(&mut b, &|o| o.max = price(CANDLE_CENTS) - 1, &quote), ShrineError::SlippageExceeded);
    try_offer(&mut b, &|o| o.max = price(CANDLE_CENTS), &quote).expect("the exact price is enough");
    // Without the quote instruction in front.
    let asset = Keypair::new();
    let o = Offer { memorial: b.m, kind: MemorialOffering::Candle, rate: RATE, expires: now + 60, max: SOL };
    let only = offer_ixs(&b.env, &buyer.pubkey(), &asset.pubkey(), &o, &quote).pop().unwrap();
    refused(b.env.send(&[only], &buyer, &[&asset]), ShrineError::QuoteMissing);
    // The takedown switch stops sales, not the free candle, and can be turned back on.
    let a = b.admin.insecure_clone();
    b.env.send(&[set_ix(&a.pubkey(), b.m, Some(false), None)], &a, &[]).unwrap();
    refused(b.offer(&buyer, MemorialOffering::Candle), ShrineError::MemorialSalesClosed);
    let ix = light_ix(&buyer.pubkey(), &buyer.pubkey(), b.m);
    b.env.send(&[ix], &buyer, &[]).expect("the free candle stays");
    b.env.send(&[set_ix(&a.pubkey(), b.m, Some(true), Some([9; 32]))], &a, &[]).unwrap();
    assert_eq!(b.memorial().record_hash, [9; 32], "a correction to the record");
    b.offer(&buyer, MemorialOffering::Candle).expect("open again");
}

#[test]
fn a_refund_returns_the_exact_price_once_and_only_to_the_buyer() {
    let mut b = bench();
    let (buyer, thief) = (b.env.user(5), b.env.user(5));
    let keep = b.offer(&buyer, MemorialOffering::Incense).unwrap();
    let asset = b.offer(&buyer, MemorialOffering::Candle).unwrap();
    b.close();
    // A thief signs as the buyer of someone else's receipt.
    refused(b.refund(&thief, &asset), ShrineError::Unauthorized);
    let receipt_rent = b.env.lamports(&receipt_pda(&asset));
    let (before, e0) = (b.env.lamports(&buyer.pubkey()), b.escrow());
    b.refund(&buyer, &asset).expect("refund");
    let got = b.env.lamports(&buyer.pubkey()) - before;
    assert_eq!(e0 - b.escrow(), price(CANDLE_CENTS), "exactly the lamports paid leave the escrow");
    assert!(got >= price(CANDLE_CENTS) + receipt_rent - 5_000, "the price and the receipt's rent come back (minus the network fee)");
    assert!(gone(&b.env, &asset) && b.env.svm.get_account(&receipt_pda(&asset)).is_none(), "NFT burned, receipt closed");
    assert!(b.refund(&buyer, &asset).is_err(), "never twice");
    b.check_money(&[keep]);
}

#[test]
fn a_sale_is_final_and_its_release_starts_at_the_boundary_second() {
    let mut b = bench();
    let buyer = b.env.user(9);
    let x = b.offer(&buyer, MemorialOffering::Candle).unwrap();
    let from = b.env.state::<MemorialReceipt>(&receipt_pda(&x)).release_from;
    // A later change of price, hash or switch never moves an existing receipt.
    let a = b.admin.insecure_clone();
    b.env.send(&[goods_ix(&a.pubkey(), good("Candle", 900), good("Incense", 900)), set_ix(&a.pubkey(), b.m, Some(false), Some([1; 32]))], &a, &[]).unwrap();
    let r: MemorialReceipt = b.env.state(&receipt_pda(&x));
    assert_eq!((r.release_from, r.lamports), (from, price(CANDLE_CENTS)));
    refused(b.refund(&buyer, &x), ShrineError::RefundOnlyWhenClosed); // the first second
    b.env.set_time(from - 1);
    refused(b.release(&buyer, &x, &buyer.pubkey()), ShrineError::ReleaseTooEarly);
    refused(b.refund(&buyer, &x), ShrineError::RefundOnlyWhenClosed); // the last second of the wait
    b.env.set_time(from);
    refused(b.refund(&buyer, &x), ShrineError::RefundOnlyWhenClosed); // and after it
    b.check_money(&[x]);
    b.release(&buyer, &x, &buyer.pubkey()).expect("release from the boundary second");
    b.check_money(&[]);
}

/// The later of sale + 3 days and opening + 7 days (Stilgariel, 22 Dec): an invented death found within a week pays nobody.
#[test]
fn in_its_first_week_a_memorial_releases_nothing() {
    assert_eq!(MEMORIAL_FIRST_WEEK_SECONDS, 7 * DAY);
    let mut b = bench();
    let (buyer, a, id) = (b.env.user(9), b.admin.insecure_clone(), Keypair::new().pubkey());
    b.env.send(&[open_ix(&a.pubkey(), id, MemorialMode::Event)], &a, &[]).unwrap(); // opened at T0
    b.m = memorial_pda(&id);
    let mut sold = vec![];
    // (sold so long after the opening, released from): the opening decides before day 4, the sale after it.
    for (at, from) in [(0, 7 * DAY), (4 * DAY - 1, 7 * DAY), (4 * DAY, 7 * DAY), (4 * DAY + 1, 7 * DAY + 1), (6 * DAY, 9 * DAY)] {
        b.env.set_time(T0 + at);
        let x = b.offer(&buyer, MemorialOffering::Candle).unwrap();
        assert_eq!(b.env.state::<MemorialReceipt>(&receipt_pda(&x)).release_from, T0 + from, "sold {at} s after the opening");
        sold.push((x, T0 + from));
    }
    for (x, from) in sold {
        b.env.set_time(from - 1);
        refused(b.release(&buyer, &x, &buyer.pubkey()), ShrineError::ReleaseTooEarly);
        b.env.set_time(from);
        b.release(&buyer, &x, &buyer.pubkey()).expect("from its own second on");
    }
    b.check_money(&[]);
}

#[test]
fn anyone_releases_after_the_wait_to_the_treasury_only_and_once() {
    let mut b = bench();
    let (buyer, cranker) = (b.env.user(5), b.env.user(1));
    let asset = b.offer(&buyer, MemorialOffering::Incense).unwrap();
    b.env.set_time(T0 + 3 * DAY);
    // Nobody can redirect the money or the receipt's rent.
    let mut bad = release_ix(&b.env, b.m, &asset, &buyer.pubkey());
    bad.accounts[5].pubkey = cranker.pubkey();
    assert!(b.env.send(&[bad], &cranker, &[]).is_err(), "a false treasury");
    refused(b.release(&cranker, &asset, &cranker.pubkey()), ShrineError::Unauthorized);
    let t = b.env.treasury.pubkey();
    let (t0, b0, rr) = (b.env.lamports(&t), b.env.lamports(&buyer.pubkey()), b.env.lamports(&receipt_pda(&asset)));
    b.release(&cranker, &asset, &buyer.pubkey()).expect("release");
    assert_eq!(b.env.lamports(&t) - t0, price(INCENSE_CENTS));
    assert_eq!(b.env.lamports(&buyer.pubkey()) - b0, rr, "the receipt's rent goes back to the buyer");
    assert!(!gone(&b.env, &asset), "the offering stays in the memorial");
    assert!(b.release(&cranker, &asset, &buyer.pubkey()).is_err(), "never twice");
    b.close();
    assert!(b.refund(&buyer, &asset).is_err(), "and no refund after it, even when the memorial is closed");
    b.check_money(&[]);
}

#[test]
fn a_strangers_lamports_in_the_escrow_change_no_payout_and_lock_nothing() {
    let mut b = bench();
    let (buyer, stranger) = (b.env.user(5), b.env.user(5));
    let gift = 123_456_789;
    let send = system_transfer(&stranger.pubkey(), &escrow_pda(&b.m), gift);
    b.env.send(&[send], &stranger, &[]).expect("anyone can send lamports there");
    let (x, y) = (b.offer(&buyer, MemorialOffering::Candle).unwrap(), b.offer(&buyer, MemorialOffering::Candle).unwrap());
    b.env.set_time(T0 + 3 * DAY);
    let t0 = b.env.lamports(&b.env.treasury.pubkey());
    b.release(&stranger, &y, &buyer.pubkey()).expect("release still works");
    assert_eq!(b.env.lamports(&b.env.treasury.pubkey()) - t0, price(CANDLE_CENTS), "the surplus pays nobody");
    b.close();
    let e0 = b.escrow();
    b.refund(&buyer, &x).expect("refund still works");
    assert_eq!(e0 - b.escrow(), price(CANDLE_CENTS));
    assert_eq!(b.escrow(), MEMORIAL_ESCROW_BASE + gift, "it just stays");
    b.check_money(&[]);
}

#[test]
fn voiding_stops_everything_but_refunds_which_then_have_no_deadline() {
    let mut b = bench();
    let buyer = b.env.user(9);
    let released = b.offer(&buyer, MemorialOffering::Candle).unwrap();
    b.env.set_time(T0 + 2 * DAY);
    let open = b.offer(&buyer, MemorialOffering::Incense).unwrap();
    b.env.set_time(T0 + 3 * DAY);
    b.release(&buyer, &released, &buyer.pubkey()).unwrap();
    let t = b.env.lamports(&b.env.treasury.pubkey());
    let a = b.admin.insecure_clone();
    b.env.send(&[void_ix(&a.pubkey(), b.m, VoidReason::FalseReport)], &a, &[]).expect("void");
    let m = b.memorial();
    assert!(m.status == MemorialStatus::Voided && m.void_reason == Some(VoidReason::FalseReport) && !m.sales_open);
    b.env.set_time(T0 + 60 * DAY);
    refused(b.offer(&buyer, MemorialOffering::Candle), ShrineError::MemorialIsVoided);
    let ix = light_ix(&buyer.pubkey(), &buyer.pubkey(), b.m);
    refused(b.env.send(&[ix], &buyer, &[]), ShrineError::MemorialIsVoided);
    refused(b.release(&buyer, &open, &buyer.pubkey()), ShrineError::MemorialIsVoided);
    // One way: it can't be reopened to take the money.
    refused(b.env.send(&[set_ix(&a.pubkey(), b.m, Some(true), None)], &a, &[]), ShrineError::MemorialIsVoided);
    refused(b.env.send(&[void_ix(&a.pubkey(), b.m, VoidReason::Other)], &a, &[]), ShrineError::MemorialIsVoided);
    let e0 = b.escrow();
    b.refund(&buyer, &open).expect("a refund long after the wait");
    assert_eq!(e0 - b.escrow(), price(INCENSE_CENTS));
    assert!(b.refund(&buyer, &released).is_err(), "what was released before stays released");
    assert_eq!(b.env.lamports(&b.env.treasury.pubkey()), t);
    b.check_money(&[]);
}

#[test]
fn a_receipt_of_one_memorial_never_opens_another_escrow() {
    let mut b = bench();
    let buyer = b.env.user(9);
    let a = b.admin.insecure_clone();
    let id = Keypair::new().pubkey();
    b.env.send(&[open_ix(&a.pubkey(), id, MemorialMode::Event)], &a, &[]).unwrap();
    let other = memorial_pda(&id);
    let here = b.offer(&buyer, MemorialOffering::Candle).unwrap();
    let there = b.offer_at(other, &buyer, MemorialOffering::Incense).unwrap();
    b.env.set_time(T0 + 3 * DAY);
    let ix = release_ix(&b.env, other, &here, &buyer.pubkey());
    refused(b.env.send(&[ix], &buyer, &[]), ShrineError::Unauthorized);
    b.close();
    b.env.send(&[void_ix(&a.pubkey(), other, VoidReason::Other)], &a, &[]).unwrap();
    let ix = refund_ix(&b.env, &buyer.pubkey(), other, &here);
    refused(b.env.send(&[ix], &buyer, &[]), ShrineError::Unauthorized); // the receipt itself, before the NFT's owner
    let mut ix = refund_ix(&b.env, &buyer.pubkey(), b.m, &here);
    ix.accounts[3].pubkey = escrow_pda(&other);
    assert!(b.env.send(&[ix], &buyer, &[]).is_err(), "another escrow");
    let mut ix = refund_ix(&b.env, &buyer.pubkey(), b.m, &here);
    ix.accounts[5].pubkey = there;
    assert!(b.env.send(&[ix], &buyer, &[]).is_err(), "another NFT");
    for x in [here, there] {
        assert_eq!(&b.env.svm.get_account(&x).unwrap().data[1..33], buyer.pubkey().to_bytes().as_slice(), "no memorial burned the other's NFT");
    }
    b.check_money(&[here]);
    b.refund(&buyer, &here).expect("with its own accounts it works: the refusals above are about the accounts");
}

#[test]
fn the_shop_and_prayer_refuse_a_memorial_by_its_type() {
    let mut b = bench();
    let u = b.env.user(5);
    let list = list_item_ix(&u.pubkey(), b.m, 0, ItemKind::Relic, 100, "Souvenir", "https://x.y/z.json");
    for ix in [pray_ix(&u.pubkey(), b.m), list, sell_ix(&u.pubkey(), b.m, 1, 0)] {
        let e = b.env.send(&[ix], &u, &[]).unwrap_err();
        assert!(e.contains("Custom(3002)"), "AccountDiscriminatorMismatch, got {e}");
    }
    // And a space is not a memorial.
    let t = temple_with_relic(&mut b.env, 500);
    let e = b.env.send(&[light_ix(&u.pubkey(), &u.pubkey(), t.space)], &u, &[]).unwrap_err();
    assert!(e.contains("Custom(3002)"), "{e}");
}

#[test]
fn many_random_steps_never_break_the_money_rule() {
    let (mut b, keeper) = bench_kept();
    let users: Vec<Keypair> = (0..4).map(|_| b.env.user(50)).collect();
    let (mut open, mut seed, mut now): (Vec<(Pubkey, usize)>, u64, i64) = (vec![], 0x9E37_79B9_7F4A_7C15, T0);
    let mut rnd = |n: u64| { seed ^= seed << 13; seed ^= seed >> 7; seed ^= seed << 17; seed % n };
    let (mut paid, mut kept, mut due, mut claims, mut early) = (0u64, 0u64, 0u64, 0u32, 0u32);
    let (t0, k0) = (b.env.lamports(&b.env.treasury.pubkey()), b.env.lamports(&keeper.pubkey()));
    let (mut claimed, step) = (0u64, DAY as u64);
    for _ in 0..240 {
        now += rnd(step) as i64;
        b.env.set_time(now);
        match rnd(5) {
            0 | 1 => {
                let (w, kind) = (rnd(4) as usize, if rnd(2) == 0 { MemorialOffering::Candle } else { MemorialOffering::Incense });
                paid += price(if kind == MemorialOffering::Candle { CANDLE_CENTS } else { INCENSE_CENTS });
                let asset = b.offer(&users[w], kind).expect("offer");
                open.push((asset, w));
            }
            2 | 3 if !open.is_empty() => {
                let i = rnd(open.len() as u64) as usize;
                let (asset, w) = open[i];
                let r: MemorialReceipt = b.env.state(&receipt_pda(&asset));
                refused(b.refund(&users[w], &asset), ShrineError::RefundOnlyWhenClosed);
                let released = b.release(&users[(w + 1) % 4], &asset, &users[w].pubkey()).is_ok();
                assert_eq!(released, now >= r.release_from);
                if released {
                    kept += r.lamports - keeper_part(r.lamports);
                    due += keeper_part(r.lamports);
                    open.swap_remove(i);
                } else {
                    early += 1;
                }
            }
            _ => {
                let ok = b.claim(&keeper).is_ok();
                assert_eq!(ok, due > 0, "a claim works exactly when something is due");
                if ok { claimed += due; due = 0; claims += 1; }
            }
        }
        b.check_money(&open.iter().map(|o| o.0).collect::<Vec<_>>());
        let m = b.memorial();
        assert_eq!(m.keeper_due, due);
        assert_eq!(b.escrow(), MEMORIAL_ESCROW_BASE + m.held_lamports + due, "to the lamport");
    }
    let waiting = b.memorial().held_lamports;
    b.close();
    let mut back = 0;
    for (asset, w) in open.drain(..) {
        back += b.env.state::<MemorialReceipt>(&receipt_pda(&asset)).lamports;
        refused(b.release(&users[w], &asset, &users[w].pubkey()), ShrineError::MemorialIsVoided);
        b.refund(&users[w], &asset).expect("everything that waited goes back");
    }
    if due > 0 { b.claim(&keeper).expect("booked before the closing"); claimed += due; claims += 1; }
    assert_eq!(back, waiting);
    assert_eq!(paid, back + kept + claimed, "every lamport is accounted for");
    assert_eq!(b.env.lamports(&b.env.treasury.pubkey()) - t0, kept);
    assert_eq!(b.env.lamports(&keeper.pubkey()) - k0, claimed);
    assert_eq!(b.escrow(), MEMORIAL_ESCROW_BASE, "only our own base is left");
    assert!(back > 0 && kept > 0 && claims > 3 && early > 3, "every path ran");
}

#[test]
fn an_escrow_that_is_short_refuses_to_pay_instead_of_taking_from_the_others() {
    let mut b = bench();
    let buyer = b.env.user(9);
    let x = b.offer(&buyer, MemorialOffering::Candle).unwrap();
    let _y = b.offer(&buyer, MemorialOffering::Incense).unwrap();
    // No instruction can cause this: the test takes one lamport away by hand.
    let key = escrow_pda(&b.m);
    let mut acc = b.env.svm.get_account(&key).unwrap();
    acc.lamports -= 1;
    b.env.svm.set_account(key, acc).unwrap();
    b.env.set_time(T0 + 3 * DAY);
    refused(b.release(&buyer, &x, &buyer.pubkey()), ShrineError::EscrowShort);
    b.close();
    refused(b.refund(&buyer, &x), ShrineError::EscrowShort);
}

/// The network's rent is not a constant: 6,960 lamports per byte until early December 2026, 2,575 on the 19th.
fn set_rent_per_byte_year(env: &mut Env, lamports: u64) {
    let mut r: anchor_lang::prelude::Rent = env.svm.get_sysvar();
    r.lamports_per_byte_year = lamports;
    env.svm.set_sysvar(&r);
}

/// Which account did the network refuse? Keys are ordered by address, so an index alone says nothing.
fn name_the_account(b: &Bench, ixs: &[Instruction], payer: &Pubkey, asset: &Pubkey, e: &str) -> String {
    let Some(i) = e.split("account_index: ").nth(1).and_then(|x| x.split(' ').next()).and_then(|x| x.parse::<usize>().ok()) else { return e.chars().take(300).collect() };
    let key = Message::new(ixs, Some(payer)).account_keys[i];
    let names = [(escrow_pda(&b.m), "the escrow"), (b.m, "the memorial"), (receipt_pda(asset), "the receipt"), (*asset, "the NFT"),
        (b.env.collection, "the collection"), (*payer, "the caller"), (b.env.treasury.pubkey(), "the treasury")];
    let name = names.iter().find(|n| n.0 == key).map(|n| n.1).unwrap_or("another account");
    format!("rent refused on {name}: holds {} for {} bytes", b.env.lamports(&key), b.env.svm.get_account(&key).map(|a| a.data.len()).unwrap_or(0))
}

#[test]
fn rent_rising_never_locks_the_last_refund_or_the_last_release() {
    let mut bad = vec![];
    // (rent when the offering is bought, rent when it is refunded or released), per byte and year.
    for (bought, later) in [(1_288, 3_480), (3_480, 3 * 3_480), (1_288, 3 * 3_480)] {
        for refund in [true, false] {
            let mut b = bench();
            let buyer = b.env.user(9);
            set_rent_per_byte_year(&mut b.env, bought);
            let x = b.offer(&buyer, MemorialOffering::Candle).unwrap();
            set_rent_per_byte_year(&mut b.env, later);
            if refund { b.close() } else { b.env.set_time(T0 + 3 * DAY) }
            let ix = if refund { refund_ix(&b.env, &buyer.pubkey(), b.m, &x) } else { release_ix(&b.env, b.m, &x, &buyer.pubkey()) };
            if let Err(e) = b.env.send(&[ix.clone()], &buyer, &[]) {
                bad.push(format!("{} bought at {bought}, later {later}: {}", if refund { "refund" } else { "release" }, name_the_account(&b, &[ix], &buyer.pubkey(), &x, &e)));
            } else {
                assert_eq!(b.memorial().held_lamports, 0);
                if refund {
                    let stub = b.env.svm.minimum_balance_for_rent_exemption(1) + CORE_ASSET_FEE;
                    assert!(b.env.lamports(&x) <= stub, "what the buyer added above the 1-byte stub came straight back");
                }
            }
        }
    }
    assert!(bad.is_empty(), "{}", bad.join("\n"));
}

/// LiteSVM 0.10 does not enforce rent on accounts without data, so it would let the rent reach the empty wallet; the
/// real network refuses the whole transaction (InsufficientFundsForRent). Hence the check on WHERE the rent goes.
#[test]
fn rent_an_empty_buyer_wallet_never_blocks_a_release() {
    let mut b = bench();
    let (buyer, cranker) = (b.env.user(1), b.env.user(1));
    set_rent_per_byte_year(&mut b.env, 1_288); // today's rent: a receipt holds less than an empty wallet once needed
    let x = b.offer(&buyer, MemorialOffering::Candle).unwrap();
    let all = b.env.lamports(&buyer.pubkey()) - 5_000;
    let away = system_transfer(&buyer.pubkey(), &cranker.pubkey(), all);
    b.env.send(&[away], &buyer, &[]).expect("the buyer empties the wallet");
    set_rent_per_byte_year(&mut b.env, 3_480); // and rent goes back up
    b.env.set_time(T0 + 3 * DAY);
    let (t0, e0, rr) = (b.env.lamports(&b.env.treasury.pubkey()), b.escrow(), b.env.lamports(&receipt_pda(&x)));
    b.release(&cranker, &x, &buyer.pubkey()).expect("release");
    assert_eq!(b.env.lamports(&b.env.treasury.pubkey()) - t0, price(CANDLE_CENTS), "the treasury gets the price, not the rent");
    assert_eq!(b.escrow(), e0 - price(CANDLE_CENTS) + rr, "rent the buyer can't receive stays in the escrow: nobody's profit");
    assert!(b.env.svm.get_account(&receipt_pda(&x)).is_none(), "the receipt is closed all the same");
}

/// Core keeps its fee inside each NFT's account, and anyone may call Core's own `Collect` to sweep it out at any time.
/// The real instruction of the real program, so the test doesn't rest on our reading of its source.
fn core_collect_ix(asset: &Pubkey) -> Instruction {
    let to = |k: &str| AccountMeta::new(k.parse().unwrap(), false);
    let accounts = vec![
        to("8AT6o8Qk5T9QnZvPThMrF9bcCQLTGkyGvVZZzHgCw11v"),
        to("MmHsqX4LxTfifxoH8BVRLUKrwDn1LPCac6YcCZTHhwt"),
        AccountMeta::new(*asset, false),
    ];
    Instruction { program_id: MPL_CORE_ID, accounts, data: vec![19] }
}

#[test]
fn a_refund_never_charges_the_core_fee_a_second_time() {
    for swept in [false, true] {
        let mut b = bench();
        let (buyer, stranger) = (b.env.user(5), b.env.user(5));
        let x = b.offer(&buyer, MemorialOffering::Candle).unwrap();
        let rent = b.env.svm.minimum_balance_for_rent_exemption(b.env.svm.get_account(&x).unwrap().data.len());
        assert_eq!(b.env.lamports(&x), rent + CORE_ASSET_FEE, "the fee waits in the NFT's account");
        if swept {
            b.env.send(&[core_collect_ix(&x)], &stranger, &[]).expect("anyone can sweep the fee");
            assert_eq!(b.env.lamports(&x), rent, "exactly the rent is left");
        }
        b.close();
        let receipt = b.env.lamports(&receipt_pda(&x));
        let before = b.env.lamports(&buyer.pubkey());
        b.refund(&buyer, &x).expect("refund");
        let back = price(CANDLE_CENTS) + receipt + rent - b.env.svm.minimum_balance_for_rent_exemption(1);
        assert_eq!(b.env.lamports(&buyer.pubkey()) + 5_000 - before, back, "swept {swept}: the price, the receipt's rent, the NFT's rent without its 1-byte stub");
    }
}

#[test]
fn a_nearly_empty_wallet_can_always_take_its_refund() {
    let mut b = bench();
    let (buyer, friend) = (b.env.user(1), b.env.user(1));
    set_rent_per_byte_year(&mut b.env, 1_288);
    let x = b.offer(&buyer, MemorialOffering::Candle).unwrap();
    // What is left is this transaction's fee and the least a wallet may hold.
    let left = 5_000 + b.env.svm.minimum_balance_for_rent_exemption(0);
    let away = b.env.lamports(&buyer.pubkey()) - 5_000 - left;
    b.env.send(&[system_transfer(&buyer.pubkey(), &friend.pubkey(), away)], &buyer, &[]).unwrap();
    assert_eq!(b.env.lamports(&buyer.pubkey()), left);
    set_rent_per_byte_year(&mut b.env, 3 * 3_480); // the NFT's account now needs far more than the wallet holds
    b.close();
    let e0 = b.escrow();
    b.refund(&buyer, &x).expect("the refund pays for what the network needs");
    assert_eq!(e0 - b.escrow(), price(CANDLE_CENTS), "and still only the price leaves the escrow");
    assert!(b.env.lamports(&buyer.pubkey()) > left, "the buyer ends with more, not less");
    b.check_money(&[]);
}

/// The hardest realistic case: Core swept its fee, rent is back at 6,960 per byte, SOL costs $700, so a $1 candle is worth
/// less than the top-up (1,428,572 against 1,679,072 lamports), and the wallet holds only the least it may.
/// Above about $700 per SOL such a wallet needs a little more SOL first; nothing is lost.
#[test]
fn a_one_dollar_candle_pays_for_its_own_refund_even_when_sol_is_dear() {
    let mut b = bench();
    let (buyer, friend) = (b.env.user(1), b.env.user(1));
    let rate = 700_000_000; // $700
    set_rent_per_byte_year(&mut b.env, 1_288);
    let asset = Keypair::new();
    let o = Offer { memorial: b.m, kind: MemorialOffering::Candle, rate, expires: b.env.now() + 60, max: SOL };
    let ixs = offer_ixs(&b.env, &buyer.pubkey(), &asset.pubkey(), &o, &b.env.quote.insecure_clone());
    b.env.send(&ixs, &buyer, &[&asset]).expect("offer");
    let x = asset.pubkey();
    b.env.send(&[core_collect_ix(&x)], &friend, &[]).expect("anyone can sweep the fee");
    let left = 5_000 + b.env.svm.minimum_balance_for_rent_exemption(0);
    let away = b.env.lamports(&buyer.pubkey()) - 5_000 - left;
    b.env.send(&[system_transfer(&buyer.pubkey(), &friend.pubkey(), away)], &buyer, &[]).unwrap();
    set_rent_per_byte_year(&mut b.env, 3_480);
    let missing = b.env.svm.minimum_balance_for_rent_exemption(b.env.svm.get_account(&x).unwrap().data.len()) - b.env.lamports(&x);
    assert!(missing > math::usd_cents_to_lamports(CANDLE_CENTS, rate).unwrap(), "the price alone would not cover it");
    b.close();
    b.refund(&buyer, &x).expect("refund");
    b.check_money(&[]);
}

/// Anchor refuses an `init_if_needed` account that holds less than TODAY's rent, so after rent rises a returning visitor
/// is turned away, in prayer too. No money is locked: a plain transfer of the difference in front of the same
/// instruction opens the door. The app adds it (`buildRentTopUpIx`); this test is the proof that it is enough.
#[test]
fn after_rent_rises_a_plain_transfer_in_front_lets_a_returning_visitor_in() {
    let mut b = bench();
    let (u, a) = (b.env.user(5), b.admin.insecure_clone());
    set_rent_per_byte_year(&mut b.env, 1_288);
    let t = temple_with_relic(&mut b.env, 500);
    let light = light_ix(&u.pubkey(), &u.pubkey(), b.m);
    let pray = pray_ix(&u.pubkey(), t.space);
    b.env.send(&[light.clone(), pray.clone()], &u, &[]).expect("the first day");
    b.env.set_time(T0 + DAY);
    set_rent_per_byte_year(&mut b.env, 3_480);
    let goods = goods_ix(&a.pubkey(), good("Candle", 100), good("Incense", 300));
    // bench() made the goods at the older, higher rent: put them at what today's rent would have asked.
    let mut acc = b.env.svm.get_account(&goods_pda()).unwrap();
    acc.lamports = (acc.data.len() as u64 + 128) * 2 * 1_288;
    b.env.svm.set_account(goods_pda(), acc).unwrap();
    for (what, ix, account, who) in [
        ("candle", light, vigil_pda(&b.m, &u.pubkey()), &u),
        ("prayer", pray, pda(&[SEED_WORSHIPPER, t.space.as_ref(), u.pubkey().as_ref()]), &u),
        ("goods", goods, goods_pda(), &a),
    ] {
        let e = b.env.send(&[ix.clone()], who, &[]).expect_err(what);
        assert!(e.contains("Custom(2005)"), "{what}: ConstraintRentExempt, got {e}");
        let need = b.env.svm.minimum_balance_for_rent_exemption(b.env.svm.get_account(&account).unwrap().data.len());
        let gap = need - b.env.lamports(&account);
        let short = system_transfer(&who.pubkey(), &account, gap - 1);
        assert!(b.env.send(&[short, ix.clone()], who, &[]).is_err(), "{what}: one lamport short is refused");
        let top_up = system_transfer(&who.pubkey(), &account, gap);
        b.env.send(&[top_up, ix], who, &[]).unwrap_or_else(|e| panic!("{what}: {e}"));
    }
}

// ---- the keeper's share: a release books it, the keeper collects it ----

#[test]
fn a_keeper_and_a_share_come_together_or_not_at_all() {
    let mut b = bench();
    let (a, k) = (b.admin.insecure_clone(), b.env.user(1).pubkey());
    for (keeper, bps) in [(k, 0), (Pubkey::default(), 1), (k, 5_001), (k, u16::MAX)] {
        let ix = open_kept_ix(&a.pubkey(), Keypair::new().pubkey(), MemorialMode::Event, keeper, bps);
        refused(b.env.send(&[ix], &a, &[]), ShrineError::KeeperShareInvalid);
    }
    for bps in [1, KEEPER_BPS, 5_000] {
        let id = Keypair::new().pubkey();
        b.env.send(&[open_kept_ix(&a.pubkey(), id, MemorialMode::Event, k, bps)], &a, &[]).expect("open");
        let m: Memorial = b.env.state(&memorial_pda(&id));
        assert_eq!((m.keeper, m.keeper_bps, m.keeper_due), (k, bps, 0));
    }
    // No keeper is what empty bytes already say: an account that never heard of keepers reads the same.
    let data = b.env.svm.get_account(&b.m).unwrap().data;
    assert_eq!(&data[data.len() - 64..], &[0u8; 64]);
    assert_eq!((b.memorial().keeper, b.memorial().keeper_bps), (Pubkey::default(), 0));
}

#[test]
fn a_release_books_the_keepers_share_and_the_keeper_collects_it() {
    let (mut b, keeper) = bench_kept();
    let (buyer, t) = (b.env.user(9), b.env.treasury.pubkey());
    let (x, y) = (b.offer(&buyer, MemorialOffering::Candle).unwrap(), b.offer(&buyer, MemorialOffering::Incense).unwrap());
    refused(b.claim(&keeper), ShrineError::NothingToClaim); // sold, but still waiting
    b.env.set_time(T0 + 3 * DAY);
    let (t0, k0, e0) = (b.env.lamports(&t), b.env.lamports(&keeper.pubkey()), b.escrow());
    b.release(&buyer, &x, &buyer.pubkey()).expect("release");
    let (candle, incense) = (price(CANDLE_CENTS), price(INCENSE_CENTS));
    assert_eq!(b.env.lamports(&t) - t0, candle - keeper_part(candle), "the treasury gets the rest, the odd lamport too");
    assert_eq!((b.memorial().keeper_due, b.env.lamports(&keeper.pubkey())), (keeper_part(candle), k0), "booked, not sent");
    b.check_money(&[y]);
    b.claim(&keeper).expect("claim");
    assert_eq!(b.env.lamports(&keeper.pubkey()) - k0, keeper_part(candle));
    refused(b.claim(&keeper), ShrineError::NothingToClaim); // never twice
    b.release(&buyer, &y, &buyer.pubkey()).expect("the second release");
    b.claim(&keeper).expect("and a claim again");
    assert_eq!(b.env.lamports(&keeper.pubkey()) - k0, keeper_part(candle) + keeper_part(incense));
    assert_eq!(b.env.lamports(&t) - t0 + b.env.lamports(&keeper.pubkey()) - k0, candle + incense, "together exactly the two prices");
    assert_eq!(b.escrow(), e0 - candle - incense);
    b.check_money(&[]);
}

#[test]
fn only_the_keeper_collects_and_only_from_that_memorial() {
    let (mut b, keeper) = bench_kept();
    let (buyer, thief, a) = (b.env.user(9), b.env.user(1), b.admin.insecure_clone());
    let id = Keypair::new().pubkey(); // the same keeper keeps another memorial, which has sold nothing
    b.env.send(&[open_kept_ix(&a.pubkey(), id, MemorialMode::Event, keeper.pubkey(), KEEPER_BPS)], &a, &[]).unwrap();
    let other = memorial_pda(&id);
    let x = b.offer(&buyer, MemorialOffering::Candle).unwrap();
    b.env.set_time(T0 + 3 * DAY);
    b.release(&buyer, &x, &buyer.pubkey()).unwrap();
    refused(b.claim(&thief), ShrineError::Unauthorized);
    refused(b.env.send(&[claim_ix(&a.pubkey(), b.m)], &a, &[]), ShrineError::Unauthorized); // not even the admin
    let mut ix = claim_ix(&keeper.pubkey(), b.m);
    ix.accounts[2].pubkey = escrow_pda(&other);
    assert!(b.env.send(&[ix], &keeper, &[]).unwrap_err().contains("Custom(2006)"), "another escrow: ConstraintSeeds");
    refused(b.env.send(&[claim_ix(&keeper.pubkey(), other)], &keeper, &[]), ShrineError::NothingToClaim);
    let mut ix = claim_ix(&keeper.pubkey(), b.m);
    ix.accounts[0].is_signer = false;
    assert!(b.env.send(&[ix], &thief, &[]).is_err(), "the keeper must sign");
    b.check_money(&[]);
    b.claim(&keeper).expect("and the keeper can");
}

#[test]
fn a_memorial_without_a_keeper_pays_the_treasury_everything() {
    let mut b = bench();
    let (buyer, t) = (b.env.user(9), b.env.treasury.pubkey());
    let x = b.offer(&buyer, MemorialOffering::Candle).unwrap();
    b.env.set_time(T0 + 3 * DAY);
    let t0 = b.env.lamports(&t);
    b.release(&buyer, &x, &buyer.pubkey()).unwrap();
    assert_eq!((b.env.lamports(&t) - t0, b.memorial().keeper_due, b.escrow()), (price(CANDLE_CENTS), 0, MEMORIAL_ESCROW_BASE));
    refused(b.claim(&buyer), ShrineError::Unauthorized);
}

#[test]
fn closing_a_memorial_keeps_what_was_booked_and_books_nothing_new() {
    let (mut b, keeper) = bench_kept();
    let buyer = b.env.user(9);
    let (x, y) = (b.offer(&buyer, MemorialOffering::Candle).unwrap(), b.offer(&buyer, MemorialOffering::Incense).unwrap());
    b.env.set_time(T0 + 3 * DAY);
    b.release(&buyer, &x, &buyer.pubkey()).unwrap();
    b.close();
    refused(b.release(&buyer, &y, &buyer.pubkey()), ShrineError::MemorialIsVoided);
    // A refund while a share is waiting takes nothing from it.
    let e0 = b.escrow();
    b.refund(&buyer, &y).expect("what still waited goes back whole");
    assert_eq!((e0 - b.escrow(), b.memorial().keeper_due), (price(INCENSE_CENTS), keeper_part(price(CANDLE_CENTS))));
    b.check_money(&[]);
    let k0 = b.env.lamports(&keeper.pubkey());
    b.env.set_time(T0 + 90 * DAY);
    b.claim(&keeper).expect("booked before the closing: still the keeper's, whatever the reason");
    assert_eq!(b.env.lamports(&keeper.pubkey()) - k0, keeper_part(price(CANDLE_CENTS)));
    assert_eq!(b.escrow(), MEMORIAL_ESCROW_BASE);
}

#[test]
fn an_uncollected_share_is_never_spent_on_others() {
    let (mut b, keeper) = bench_kept();
    let buyer = b.env.user(9);
    let (x, y) = (b.offer(&buyer, MemorialOffering::Candle).unwrap(), b.offer(&buyer, MemorialOffering::Candle).unwrap());
    b.env.set_time(T0 + 3 * DAY);
    b.release(&buyer, &x, &buyer.pubkey()).unwrap();
    // By hand, as no instruction can: the escrow is one lamport short of everything it owes.
    let key = escrow_pda(&b.m);
    let mut acc = b.env.svm.get_account(&key).unwrap();
    acc.lamports -= 1;
    b.env.svm.set_account(key, acc).unwrap();
    refused(b.claim(&keeper), ShrineError::EscrowShort);
    refused(b.release(&buyer, &y, &buyer.pubkey()), ShrineError::EscrowShort);
    b.close();
    refused(b.refund(&buyer, &y), ShrineError::EscrowShort);
}
