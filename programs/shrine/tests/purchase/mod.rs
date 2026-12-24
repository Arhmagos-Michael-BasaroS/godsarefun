//! `purchase`: one rule for every space. The artist and the keeper get the same, We get 5%, all in SOL inside the purchase.
use super::*;
use anchor_lang::AccountSerialize;
use shrine::math::{split_price, Split};

struct Sale { space: Pubkey, item_id: u64, artist: Pubkey, keeper: Option<Pubkey>, dest: Destination, max: u64, rate: u64 }
fn purchase_ixs(env: &Env, buyer: &Pubkey, asset: &Pubkey, s: &Sale, signer: &Keypair) -> Vec<Instruction> {
    vec![
        quote_ix(signer, s.rate, env.now() + 60),
        Instruction::new_with_bytes(
            shrine::ID,
            &shrine::instruction::Purchase { item_id: s.item_id, destination: s.dest, sol_usd_micro: s.rate, quote_expires_at: env.now() + 60, max_lamports: s.max }.data(),
            shrine::accounts::Purchase {
                buyer: *buyer, config: config_pda(), space_state: s.space, item: item_pda(&s.space, s.item_id), worshipper: worshipper_pda(&s.space, buyer),
                artist: s.artist, keeper: s.keeper, treasury: env.treasury.pubkey(), asset: *asset, collection: env.collection,
                authority: authority_pda(), instructions: INSTRUCTIONS_SYSVAR_ID, system_program: sys(), mpl_core_program: MPL_CORE_ID,
            }
            .to_account_metas(None),
        ),
    ]
}
fn go(env: &mut Env, buyer: &Keypair, s: &Sale) -> Result<Pubkey, String> {
    let asset = Keypair::new();
    let ixs = purchase_ixs(env, &buyer.pubkey(), &asset.pubkey(), s, &env.quote.insecure_clone());
    env.send(&ixs, buyer, &[&asset]).map(|_| asset.pubkey())
}
fn price(cents: u64) -> u64 { math::usd_cents_to_lamports(cents, RATE).unwrap() }
/// For the other suites: the Temple's one relic, or another item of its keeper, given to the space.
pub fn gift_one(env: &mut Env, buyer: &Keypair, t: &Temple) -> Pubkey { go(env, buyer, &sale(t)).expect("purchase") }
pub fn gift(env: &mut Env, buyer: &Keypair, t: &Temple, item_id: u64, artist: Pubkey) -> Pubkey { go(env, buyer, &Sale { item_id, artist, ..sale(t) }).expect("purchase") }
fn sale(t: &Temple) -> Sale {
    Sale { space: t.space, item_id: 0, artist: t.creator.pubkey(), keeper: Some(t.keeper.pubkey()), dest: Destination::Gift, max: 10 * SOL, rate: RATE }
}
fn refused(r: Result<impl Sized, String>, e: ShrineError) {
    let want = code(e);
    match r { Ok(_) => panic!("expected {want}, but it succeeded"), Err(m) => assert!(m.contains(&want), "expected {want}, got {m}") }
}
/// Change a space by hand, as no instruction can (an old curve, a sold-out coin).
fn edit_space(env: &mut Env, space: &Pubkey, f: impl FnOnce(&mut SpaceState)) {
    let (mut s, mut acc) = (env.state::<SpaceState>(space), env.svm.get_account(space).unwrap());
    f(&mut s);
    let mut data = vec![];
    s.try_serialize(&mut data).unwrap();
    acc.data[..data.len()].copy_from_slice(&data);
    env.svm.set_account(*space, acc).unwrap();
}
/// The first curve, stored in every space opened before v1.16.
fn old_curve(s: &mut SpaceState) {
    (s.curve.v_sol0, s.curve.v_tok0) = (30_000_000_000, 1_100_000_000_000_000);
    (s.v_sol, s.v_tok) = (s.curve.v_sol0, s.curve.v_tok0);
}
/// Coins in a wallet, as the old `buy` left them: `sol` went into the curve and what came out sits in the wallet's account.
/// (No instruction hands out coins any more.)
fn hold_coins(env: &mut Env, space: &Pubkey, who: &Pubkey, sol: u64) -> u64 {
    let (payer, grace) = (env.user(1), grace_pda(space));
    let ata = spl_associated_token_account::instruction::create_associated_token_account_idempotent(&payer.pubkey(), who, &grace, &tok());
    env.send(&[ata], &payer, &[]).expect("the wallet's coin account");
    let s: SpaceState = env.state(space);
    let out = math::curve_buy_out(s.v_sol, s.v_tok, sol).unwrap();
    edit_space(env, space, |s| {
        (s.v_sol, s.sol_reserve) = (s.v_sol + sol, s.sol_reserve + sol);
        (s.v_tok, s.tokens_sold) = (s.v_tok - out, s.tokens_sold + out);
    });
    env.svm.airdrop(space, sol).unwrap();
    for (key, plus, minus) in [(get_associated_token_address(who, &grace), out, 0), (vault(SEED_CURVE_VAULT, space), 0, out)] {
        let mut acc = env.svm.get_account(&key).unwrap();
        let has = u64::from_le_bytes(acc.data[64..72].try_into().unwrap());
        acc.data[64..72].copy_from_slice(&(has + plus - minus).to_le_bytes());
        env.svm.set_account(key, acc).unwrap();
    }
    out
}
fn empty(env: &mut Env, who: &Keypair) {
    let friend = env.user(1).pubkey();
    let all = env.lamports(&who.pubkey()) - 5_000;
    env.send(&[anchor_lang::solana_program::system_instruction::transfer(&who.pubkey(), &friend, all)], who, &[]).expect("empty the wallet");
    assert_eq!(env.lamports(&who.pubkey()), 0);
}
/// Everything about a space's coin, which a purchase must leave exactly as it was.
fn coin(env: &Env, space: &Pubkey) -> [u64; 9] {
    let s: SpaceState = env.state(space);
    let held = [SEED_CURVE_VAULT, SEED_TITHE_VAULT, SEED_RESERVE_VAULT].map(|seed| env.token_balance(&vault(seed, space)));
    [env.lamports(space), s.v_sol, s.v_tok, s.sol_reserve, s.tokens_sold, held[0], held[1], held[2], env.mint_supply(&grace_pda(space))]
}
/// A Temple whose keeper also lists the one item.
fn own_temple(env: &mut Env, cents: u64) -> (Temple, Keypair) {
    let (who, id, admin) = (env.user(2), Keypair::new().pubkey(), env.admin.insecure_clone());
    env.send(&[init_space_ix(&admin.pubkey(), id, SpaceKind::Temple, "OWN", who.pubkey())], &admin, &[]).expect("init_space");
    let t = Temple { space: space_pda(&id), keeper: who.insecure_clone(), creator: who.insecure_clone() };
    env.send(&[list_item_ix(&who.pubkey(), t.space, 0, ItemKind::Relic, cents, "Own Relic", "https://godsare.fun/relics/own.json")], &who, &[]).expect("list");
    (t, who)
}
/// A Temple that has no keeper on-chain, with one item by an artist.
fn unkept_temple(env: &mut Env, cents: u64) -> (Pubkey, Keypair) {
    let (artist, id, admin) = (env.user(2), Keypair::new().pubkey(), env.admin.insecure_clone());
    env.send(&[init_space_ix(&admin.pubkey(), id, SpaceKind::Temple, "OURS", Pubkey::default())], &admin, &[]).expect("init_space");
    let space = space_pda(&id);
    env.send(&[list_item_ix(&artist.pubkey(), space, 0, ItemKind::Relic, cents, "Fan Relic", "https://godsare.fun/relics/fan.json")], &artist, &[]).expect("list");
    (space, artist)
}
/// A Token Shrine (no keeper) with one item by an artist.
fn shrine_with_relic(env: &mut Env, cents: u64) -> (Pubkey, Keypair) {
    let (artist, mint) = (env.user(2), fake_spl_mint(env));
    env.send(&[open_shrine_ix(&artist.pubkey(), mint)], &artist, &[]).expect("open_shrine");
    let space = space_pda(&mint);
    env.send(&[list_item_ix(&artist.pubkey(), space, 0, ItemKind::Relic, cents, "Fan Relic", "https://godsare.fun/relics/fan.json")], &artist, &[]).expect("list");
    (space, artist)
}

#[test]
fn everyone_is_paid_in_sol_inside_the_purchase() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 500);
    let (buyer, house) = (env.user(5), env.treasury.pubkey());
    let (p, coin0) = (price(500), coin(&env, &t.space));
    let split = split_price(p, 2);
    assert_eq!(split, Split { each: 15_833_334, us: 1_666_666 }, "33,333,334 lamports: 47.50 / 47.50 / 5");
    let had = |env: &Env| [t.creator.pubkey(), t.keeper.pubkey(), house].map(|k| env.lamports(&k));
    let w0 = had(&env);
    let asset = go(&mut env, &buyer, &sale(&t)).expect("purchase");
    let w1 = had(&env);
    assert_eq!([w1[0] - w0[0], w1[1] - w0[1], w1[2] - w0[2]], [split.each, split.each, split.us]);
    assert_eq!(2 * split.each + split.us, p, "all of it, and nothing else");
    assert_eq!(coin(&env, &t.space), coin0, "the Temple's coin is not touched");

    let acc = env.svm.get_account(&asset).unwrap();
    assert_eq!(&acc.data[1..33], t.space.to_bytes().as_slice(), "the NFT stands in the Temple");
    assert_eq!(&acc.data[34..66], env.collection.to_bytes().as_slice(), "in the relics collection");
    // The visitor's record keeps counting: later Grace is given from it.
    let (s, w): (SpaceState, Worshipper) = (env.state(&t.space), env.state(&worshipper_pda(&t.space, &buyer.pubkey())));
    assert_eq!((s.tp_cents, s.paid_cents_total, w.paid_cents_total, env.state::<Item>(&item_pda(&t.space, 0)).sold), (500, 500, 500, 1));
    go(&mut env, &buyer, &sale(&t)).expect("a second one");
    assert_eq!(env.state::<Worshipper>(&worshipper_pda(&t.space, &buyer.pubkey())).paid_cents_total, 1_000);
}

/// Nothing is bought for the Altar with SOL any more (freeze v1.17): a purchase always goes into the space.
#[test]
fn nothing_can_be_bought_for_the_altar() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 500);
    let maker = t.creator.insecure_clone();
    env.send(&[list_item_ix(&maker.pubkey(), t.space, 1, ItemKind::Offering, 100, "Candle", "https://godsare.fun/relics/c.json")], &maker, &[]).unwrap();
    let (buyer, w0) = (env.user(5), env.lamports(&maker.pubkey()));
    // Offerings are offered and relics are gifted; each other way is refused, and nobody is paid.
    for (item_id, dest) in [(0, Destination::Keep), (1, Destination::Keep), (0, Destination::Offer), (1, Destination::Gift)] {
        refused(go(&mut env, &buyer, &Sale { item_id, dest, ..sale(&t) }), ShrineError::InvalidDestination);
    }
    assert_eq!(env.lamports(&maker.pubkey()), w0);
    for (item_id, dest) in [(0, Destination::Gift), (1, Destination::Offer)] {
        let asset = go(&mut env, &buyer, &Sale { item_id, dest, ..sale(&t) }).expect("into the space");
        assert_eq!(&env.svm.get_account(&asset).unwrap().data[1..33], t.space.to_bytes().as_slice());
    }
}

#[test]
fn the_price_is_the_whole_price() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 500);
    let (buyer, p) = (env.user(5), price(500));
    refused(go(&mut env, &buyer, &Sale { max: p - 1, ..sale(&t) }), ShrineError::SlippageExceeded);
    go(&mut env, &buyer, &Sale { max: p, ..sale(&t) }).expect("no fee on top");
    let b0 = env.lamports(&buyer.pubkey());
    let asset = go(&mut env, &buyer, &sale(&t)).expect("the second time, without the visitor's own record");
    let network = env.lamports(&asset) + 3 * 5_000; // the NFT's account; the buyer's, the NFT's and the quote's signatures
    assert_eq!(b0 - env.lamports(&buyer.pubkey()), p + network, "to the lamport");
}

#[test]
fn where_nobody_else_is_the_keeper_we_are_and_that_part_is_ours() {
    let mut env = setup();
    let (buyer, p, house) = (env.user(5), price(500), env.treasury.pubkey());
    let split = split_price(p, 2);
    for (space, artist) in [shrine_with_relic(&mut env, 500), unkept_temple(&mut env, 500)] {
        assert_eq!(env.state::<SpaceState>(&space).keeper, Pubkey::default());
        let (a0, h0, coin0) = (env.lamports(&artist.pubkey()), env.lamports(&house), coin(&env, &space));
        let s = Sale { space, item_id: 0, artist: artist.pubkey(), keeper: None, dest: Destination::Gift, max: p, rate: RATE };
        let asset = go(&mut env, &buyer, &s).expect("purchase");
        assert_eq!(env.lamports(&artist.pubkey()) - a0, split.each, "the same part as in every other space");
        assert_eq!(env.lamports(&house) - h0, split.each + split.us);
        assert_eq!(coin(&env, &space), coin0, "the coin is not touched");
        let st: SpaceState = env.state(&space);
        assert_eq!((st.tp_cents, st.paid_cents_total), (500, 500), "the sale counts all the same");
        assert_eq!(&env.svm.get_account(&asset).unwrap().data[1..33], space.to_bytes().as_slice(), "a gift belongs to the space");
        // Nobody can name themselves as the keeper, and not even We may be named: the space says there is none.
        for who in [buyer.pubkey(), house] {
            refused(go(&mut env, &buyer, &Sale { keeper: Some(who), ..s }), ShrineError::WrongRecipient);
        }
    }
}

#[test]
fn one_person_in_two_roles_gets_both_parts_and_our_own_items_pay_us() {
    let mut env = setup();
    let (t, who) = own_temple(&mut env, 500);
    let (buyer, admin, house, split) = (env.user(9), env.admin.insecure_clone(), env.treasury.pubkey(), split_price(price(500), 2));
    let w0 = env.lamports(&who.pubkey());
    go(&mut env, &buyer, &sale(&t)).expect("purchase");
    assert_eq!(env.lamports(&who.pubkey()) - w0, 2 * split.each);
    // Our own item in someone's Temple: We are the artist.
    env.send(&[list_item_ix(&admin.pubkey(), t.space, 1, ItemKind::Relic, 500, "Our Relic", "https://godsare.fun/relics/our.json")], &admin, &[]).unwrap();
    let (w0, h0, a0) = (env.lamports(&who.pubkey()), env.lamports(&house), env.lamports(&admin.pubkey()));
    go(&mut env, &buyer, &Sale { item_id: 1, artist: admin.pubkey(), ..sale(&t) }).expect("purchase of our item");
    assert_eq!(env.lamports(&who.pubkey()) - w0, split.each, "the keeper's part");
    assert_eq!(env.lamports(&house) - h0, split.us + split.each);
    if admin.pubkey() != house { assert_eq!(env.lamports(&admin.pubkey()), a0, "the treasury, not the admin's wallet"); }
}

#[test]
fn a_missing_or_wrong_wallet_refuses_the_purchase() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 500);
    let (buyer, other) = (env.user(5), env.user(1).pubkey());
    let (l0, b0) = (env.lamports(&t.space), env.lamports(&buyer.pubkey()));
    for s in [
        Sale { keeper: None, ..sale(&t) },
        Sale { keeper: Some(other), ..sale(&t) },
        Sale { keeper: Some(buyer.pubkey()), ..sale(&t) },
        Sale { artist: other, ..sale(&t) },
        Sale { artist: buyer.pubkey(), ..sale(&t) },
    ] {
        refused(go(&mut env, &buyer, &s), ShrineError::WrongRecipient);
    }
    let (asset, quote) = (Keypair::new(), env.quote.insecure_clone());
    let mut ixs = purchase_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &sale(&t), &quote);
    ixs[1].accounts[7].pubkey = buyer.pubkey();
    refused(env.send(&ixs, &buyer, &[&asset]), ShrineError::WrongRecipient); // our own part
    assert_eq!(env.lamports(&t.space), l0, "nothing went into the space instead");
    assert!(b0 - env.lamports(&buyer.pubkey()) <= 8 * 15_000, "only the network's fees");
}

#[test]
fn a_part_that_a_wallet_cannot_hold_refuses_the_purchase_and_nobody_is_paid() {
    let mut env = setup();
    let (buyer, p, floor) = (env.user(5), price(20), env.svm.minimum_balance_for_rent_exemption(0));
    let split = split_price(p, 2);
    assert!(split.each < floor && 2 * split.each >= floor, "the test needs a part between half the minimum and the minimum");
    // The artist's wallet or the keeper's, in a Temple; the artist's in a Shrine.
    let (t, k) = (temple_with_relic(&mut env, 20), temple_with_relic(&mut env, 20));
    let (shrine, artist) = shrine_with_relic(&mut env, 20);
    let house = env.treasury.pubkey();
    for (s, who) in [
        (sale(&t), &t.creator),
        (sale(&k), &k.keeper),
        (Sale { space: shrine, item_id: 0, artist: artist.pubkey(), keeper: None, dest: Destination::Gift, max: SOL, rate: RATE }, &artist),
    ] {
        empty(&mut env, who);
        let all = [Some(s.artist), s.keeper, Some(house), Some(s.space)].into_iter().flatten().collect::<Vec<_>>();
        let had = |env: &Env| all.iter().map(|x| env.lamports(x)).collect::<Vec<_>>();
        let (w0, b0) = (had(&env), env.lamports(&buyer.pubkey()));
        refused(go(&mut env, &buyer, &s), ShrineError::WalletCannotReceive);
        assert_eq!(had(&env), w0, "all or nobody");
        assert!(b0 - env.lamports(&buyer.pubkey()) <= 15_000, "the buyer keeps the money");
        // As soon as the wallet holds enough to receive it, the sale works.
        env.svm.airdrop(&who.pubkey(), floor - split.each).unwrap();
        go(&mut env, &buyer, &s).expect("exactly the minimum");
        assert_eq!(env.lamports(&who.pubkey()), floor);
    }
    // One person in both roles: the two parts are enough together, though not one by one.
    let (own, who) = own_temple(&mut env, 20);
    empty(&mut env, &who);
    go(&mut env, &buyer, &sale(&own)).expect("purchase");
    assert_eq!(env.lamports(&who.pubkey()), 2 * split.each, "the sum per wallet decides");
}

/// Stilgariel's six cases (one_rule_vectors.json): a $1 item at $57.72 per SOL, and what each wallet receives.
#[test]
fn every_wallet_receives_exactly_its_parts() {
    enum Kept { Someone, NotNamed, Us, TheArtist }
    for (ours, kept, [artist, keeper, treasury], case) in [
        (false, Kept::Someone, [8229384, 8229384, 866250], "artist, keeper and We are three wallets"),
        (false, Kept::NotNamed, [8229384, 0, 9095634], "no keeper set: the keeper's part goes to the treasury"),
        (false, Kept::Us, [8229384, 0, 9095634], "the keeper is Our wallet"),
        (false, Kept::TheArtist, [16458768, 0, 866250], "the artist is the keeper: one transfer"),
        (true, Kept::Someone, [0, 8229384, 9095634], "Our item, someone else keeps the space"),
        (true, Kept::Us, [0, 0, 17325018], "Our item in Our space: one transfer"),
    ] {
        let mut env = setup();
        let (admin, someone, house, buyer) = (env.admin.insecure_clone(), env.user(2), env.treasury.pubkey(), env.user(9));
        let maker = if ours { admin.insecure_clone() } else { env.user(2) };
        let named = match kept { Kept::Someone => someone.pubkey(), Kept::NotNamed => Pubkey::default(), Kept::Us => house, Kept::TheArtist => maker.pubkey() };
        let id = Keypair::new().pubkey();
        env.send(&[init_space_ix(&admin.pubkey(), id, SpaceKind::Temple, "CASE", named)], &admin, &[]).expect("init_space");
        let space = space_pda(&id);
        env.send(&[list_item_ix(&maker.pubkey(), space, 0, ItemKind::Relic, 100, "Case", "https://godsare.fun/relics/case.json")], &maker, &[]).expect("list");
        let had = |env: &Env| [maker.pubkey(), someone.pubkey(), house, admin.pubkey()].map(|k| env.lamports(&k));
        let w0 = had(&env);
        let s = Sale { space, item_id: 0, artist: maker.pubkey(), keeper: Some(named).filter(|k| *k != Pubkey::default()), dest: Destination::Gift, max: 17325018, rate: 57_720_000 };
        go(&mut env, &buyer, &s).unwrap_or_else(|e| panic!("{case}: {e}"));
        let w1 = had(&env);
        assert_eq!([w1[0] - w0[0], w1[1] - w0[1], w1[2] - w0[2]], [artist, keeper, treasury], "{case}");
        assert_eq!(w1[3] - w0[3], if admin.pubkey() == house { treasury } else { 0 }, "{case}: Our part goes to the treasury, never to the admin's wallet");
    }
}

#[test]
fn whatever_state_an_old_coin_is_in_a_purchase_ignores_it() {
    let mut env = setup();
    let (buyer, split) = (env.user(9), split_price(price(500), 2));
    // As the spaces of 11 to 14 December stand on devnet: the first curve, untouched or sold out but for 24 units.
    let sold_out = |s: &mut SpaceState| {
        old_curve(s);
        (s.v_sol, s.v_tok, s.sol_reserve, s.tokens_sold) = (110_000_000_000, 300_000_000_000_024, 80_000_000_000, 799_999_999_999_976);
    };
    for f in [old_curve as fn(&mut SpaceState), sold_out] {
        let t = temple_with_relic(&mut env, 500);
        edit_space(&mut env, &t.space, f);
        let (coin0, a0) = (coin(&env, &t.space), env.lamports(&t.creator.pubkey()));
        go(&mut env, &buyer, &sale(&t)).expect("purchase");
        assert_eq!(env.lamports(&t.creator.pubkey()) - a0, split.each);
        assert_eq!(coin(&env, &t.space), coin0);
    }
}

#[test]
fn a_new_space_never_copies_the_first_curve_from_the_config() {
    let mut env = setup();
    // Devnet's Config still stores the first curve and nothing can change it.
    let (mut c, mut acc) = (env.state::<Config>(&config_pda()), env.svm.get_account(&config_pda()).unwrap());
    (c.curve.v_sol0, c.curve.v_tok0) = (30_000_000_000, 1_100_000_000_000_000);
    let mut data = vec![];
    c.try_serialize(&mut data).unwrap();
    acc.data[..data.len()].copy_from_slice(&data);
    env.svm.set_account(config_pda(), acc).unwrap();
    let (space, _) = shrine_with_relic(&mut env, 500);
    let temple = temple_with_relic(&mut env, 500).space;
    for new in [space, temple] {
        let s: SpaceState = env.state(&new);
        assert!(s.curve == CURVE && (s.v_sol, s.v_tok) == (CURVE.v_sol0, CURVE.v_tok0));
    }
}

#[test]
fn the_artist_and_the_keeper_earn_no_power_with_their_own_purchases() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 500);
    for who in [&t.creator, &t.keeper] {
        go(&mut env, who, &sale(&t)).expect("it still buys");
        let (s, w): (SpaceState, Worshipper) = (env.state(&t.space), env.state(&worshipper_pda(&t.space, &who.pubkey())));
        assert_eq!((s.tp_cents, s.paid_cents_total, w.paid_cents_total), (0, 0, 0));
    }
    assert_eq!(env.state::<Item>(&item_pda(&t.space, 0)).sold, 2);
    // Our own item in someone else's Temple: the artist's part goes to the treasury, so for that wallet it is an own purchase too.
    let (us, admin) = (env.treasury.insecure_clone(), env.admin.insecure_clone());
    env.svm.airdrop(&us.pubkey(), SOL).unwrap();
    env.send(&[list_item_ix(&admin.pubkey(), t.space, 1, ItemKind::Relic, 500, "Our Relic", "https://godsare.fun/relics/our.json")], &admin, &[]).unwrap();
    for who in [&us, &admin] {
        go(&mut env, who, &Sale { item_id: 1, artist: admin.pubkey(), ..sale(&t) }).expect("it still buys");
        let (s, w): (SpaceState, Worshipper) = (env.state(&t.space), env.state(&worshipper_pda(&t.space, &who.pubkey())));
        assert_eq!((s.tp_cents, s.paid_cents_total, w.paid_cents_total), (0, 0, 0));
    }
    // Where We are the keeper, the same holds for Our own wallet.
    let (space, artist) = shrine_with_relic(&mut env, 500);
    go(&mut env, &us, &Sale { space, item_id: 0, artist: artist.pubkey(), keeper: None, dest: Destination::Gift, max: SOL, rate: RATE }).expect("it still buys");
    let (s, w): (SpaceState, Worshipper) = (env.state(&space), env.state(&worshipper_pda(&space, &us.pubkey())));
    assert_eq!((s.tp_cents, s.paid_cents_total, w.paid_cents_total), (0, 0, 0));
}

#[test]
fn it_needs_our_quote_an_active_item_and_a_valid_place() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 500);
    let (buyer, admin, forger, asset) = (env.user(5), env.admin.insecure_clone(), Keypair::new(), Keypair::new());
    let forged = purchase_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &sale(&t), &forger);
    refused(env.send(&forged, &buyer, &[&asset]), ShrineError::QuoteInvalid);
    let mut ixs = purchase_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &sale(&t), &env.quote.insecure_clone());
    refused(env.send(&ixs.split_off(1), &buyer, &[&asset]), ShrineError::QuoteMissing);
    refused(go(&mut env, &buyer, &Sale { dest: Destination::Offer, ..sale(&t) }), ShrineError::InvalidDestination);
    env.send(&[set_item_active_ix(&admin.pubkey(), t.space, 0, false)], &admin, &[]).unwrap();
    refused(go(&mut env, &buyer, &sale(&t)), ShrineError::ItemInactive);
}

#[test]
fn it_fits_one_transaction_with_a_rent_top_up_in_front() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 500);
    let (buyer, asset) = (env.user(5), Keypair::new());
    // The record exists already, as for every visitor who needs a top-up. (LiteSVM 0.10 can't create an address that holds
    // lamports; devnet and mainnet can: simulated on 22 Dec 2026.)
    go(&mut env, &buyer, &sale(&t)).expect("a first purchase");
    let mut ixs = vec![anchor_lang::solana_program::system_instruction::transfer(&buyer.pubkey(), &worshipper_pda(&t.space, &buyer.pubkey()), 1_000_000)];
    ixs.extend(purchase_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &sale(&t), &env.quote.insecure_clone()));
    let msg = Message::new_with_blockhash(&ixs, Some(&buyer.pubkey()), &env.svm.latest_blockhash());
    let size = 1 + 2 * 64 + VersionedMessage::Legacy(msg).serialize().len();
    let cu = env.send(&ixs, &buyer, &[&asset]).expect("purchase");
    println!("purchase: {size} bytes, {cu} CU");
    assert!(size + 5 + 32 + 3 <= 1_232, "with the compute-budget instruction it is {size} + 40 bytes");
    assert!(cu < 200_000);
}

#[test]
fn selling_grace_leaves_the_fee_in_the_curve() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 5_000);
    let (house, payer) = (env.treasury.pubkey(), env.user(1));
    let held = hold_coins(&mut env, &t.space, &t.keeper.pubkey(), SOL);
    let (before, l0, h0, k0) = (env.state::<SpaceState>(&t.space), env.lamports(&t.space), env.lamports(&house), env.lamports(&t.keeper.pubkey()));
    let gross = math::curve_sell_out(before.v_sol, before.v_tok, before.curve.v_tok0, held).unwrap();
    let net = gross - math::fee_on(gross, 100);
    assert!(net < gross);
    // Someone else pays the network's fee, so the keeper's wallet moves by the sale alone.
    refused(env.send(&[sell_ix(&t.keeper.pubkey(), t.space, held, net + 1)], &payer, &[&t.keeper]), ShrineError::SlippageExceeded);
    env.send(&[sell_ix(&t.keeper.pubkey(), t.space, held, net)], &payer, &[&t.keeper]).expect("sell");
    let s: SpaceState = env.state(&t.space);
    assert_eq!(env.lamports(&t.keeper.pubkey()) - k0, net);
    assert_eq!(env.lamports(&house), h0, "not our income");
    assert_eq!((before.v_sol - s.v_sol, before.sol_reserve - s.sol_reserve, l0 - env.lamports(&t.space)), (net, net, net), "the fee stays behind the coin");
    assert_eq!((s.v_tok - before.v_tok, before.tokens_sold - s.tokens_sold), (held, held));
}

/// The test coins that people hold in the spaces opened before v1.16 keep their way out, down to the last one, also after new
/// purchases (Stilgariel's sequence on the first curve).
#[test]
fn the_coins_of_an_old_space_can_all_be_sold() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 500);
    let (payer, buyer, mint) = (env.user(1), env.user(9), grace_pda(&t.space));
    edit_space(&mut env, &t.space, old_curve);
    let held = hold_coins(&mut env, &t.space, &t.keeper.pubkey(), 5 * SOL);
    for (grace, net, after) in [
        (52380952380952, 1823684211, [33176315789, 995238095238095, 3176315789, 104761904761905]),
        (52380952380952, 1642227632, [31534088157, 1047619047619047, 1534088157, 52380952380953]),
        (52380952380953, 1486607013, [30047481144, 1100000000000000, 47481144, 0]),
    ] {
        go(&mut env, &buyer, &sale(&t)).expect("a purchase in between changes nothing");
        let k0 = env.lamports(&t.keeper.pubkey());
        env.send(&[sell_ix(&t.keeper.pubkey(), t.space, grace, net)], &payer, &[&t.keeper]).expect("sell");
        let s: SpaceState = env.state(&t.space);
        assert_eq!((env.lamports(&t.keeper.pubkey()) - k0, [s.v_sol, s.v_tok, s.sol_reserve, s.tokens_sold]), (net, after));
    }
    assert_eq!((held, env.token_balance(&get_associated_token_address(&t.keeper.pubkey(), &mint))), (157142857142857, 0), "nothing is stuck");
}

/// The takedown: an item can be taken off sale (stolen art, a claimed name) and put back. It touches nothing else.
#[test]
fn the_admin_takes_an_item_off_sale_and_puts_it_back() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 500);
    let (buyer, admin) = (env.user(9), env.admin.insecure_clone());
    let list = list_item_ix(&t.creator.pubkey(), t.space, 1, ItemKind::Relic, 700, "The Other Relic", "https://godsare.fun/relics/other.json");
    env.send(&[list], &t.creator, &[]).expect("a second item");
    let buy = |env: &mut Env, item_id: u64| go(env, &buyer, &Sale { item_id, ..sale(&t) });
    let kept = buy(&mut env, 0).expect("on sale");
    // Not the artist, not the keeper, not a stranger.
    for who in [&t.creator, &t.keeper, &buyer] {
        let e = env.send(&[set_item_active_ix(&who.pubkey(), t.space, 0, false)], who, &[]).unwrap_err();
        assert!(e.contains(&code(ShrineError::Unauthorized)), "{e}");
    }
    let before: Item = env.state(&item_pda(&t.space, 0));
    env.send(&[set_item_active_ix(&admin.pubkey(), t.space, 0, false)], &admin, &[]).expect("takedown");
    let off: Item = env.state(&item_pda(&t.space, 0));
    assert!(!off.active);
    assert_eq!((off.usd_cents, off.creator, off.sold, &off.name, &off.uri), (before.usd_cents, before.creator, before.sold, &before.name, &before.uri));
    let e = buy(&mut env, 0).unwrap_err();
    assert!(e.contains(&code(ShrineError::ItemInactive)), "{e}");
    assert_eq!(&env.svm.get_account(&kept).unwrap().data[1..33], t.space.to_bytes().as_slice(), "what was sold stays where it stands");
    buy(&mut env, 1).expect("the other item is untouched");
    env.send(&[set_item_active_ix(&admin.pubkey(), t.space, 0, true)], &admin, &[]).expect("back on sale");
    buy(&mut env, 0).expect("and it sells again");
}

#[test]
fn the_quote_must_be_ours_fresh_and_untampered() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 500);
    let (buyer, asset, quote, now) = (env.user(5), Keypair::new(), env.quote.insecure_clone(), env.now());
    let honest = purchase_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &sale(&t), &quote);
    // What the Worker signed, and what the purchase claims it signed.
    let mut with = |signed: (u64, i64), claimed: (u64, i64)| {
        let mut ixs = honest.clone();
        ixs[0] = quote_ix(&quote, signed.0, signed.1);
        ixs[1].data = shrine::instruction::Purchase { item_id: 0, destination: Destination::Gift, sol_usd_micro: claimed.0, quote_expires_at: claimed.1, max_lamports: 10 * SOL }.data();
        env.send(&ixs, &buyer, &[&asset])
    };
    let ok = now + 60;
    refused(with((RATE, ok), (RATE * 10, ok)), ShrineError::QuoteInvalid); // ten times less SOL
    refused(with((RATE, ok), (RATE, ok + 60)), ShrineError::QuoteInvalid); // a longer life
    for expires in [now - 1, now + 301] {
        refused(with((RATE, expires), (RATE, expires)), ShrineError::QuoteExpired);
    }
    refused(with((999_999, ok), (999_999, ok)), ShrineError::QuoteRateOutOfRange);
    with((RATE, ok), (RATE, ok)).expect("the honest quote buys");
}

#[test]
fn our_offering_at_a_token_shrine_goes_into_the_shrine_and_pays_us() {
    let mut env = setup();
    let (visitor, admin, mint, house) = (env.user(5), env.admin.insecure_clone(), fake_spl_mint(&mut env), env.treasury.pubkey());
    env.send(&[open_shrine_ix(&visitor.pubkey(), mint)], &visitor, &[]).expect("open_shrine");
    let space = space_pda(&mint);
    env.send(&[list_item_ix(&admin.pubkey(), space, 0, ItemKind::Offering, 1_000, "Vigil Candle", "https://godsare.fun/relics/c.json")], &admin, &[]).unwrap();
    let h0 = env.lamports(&house);
    let s = Sale { space, item_id: 0, artist: admin.pubkey(), keeper: None, dest: Destination::Offer, max: SOL, rate: RATE };
    let asset = go(&mut env, &visitor, &s).expect("offer");
    assert_eq!(env.lamports(&house) - h0, price(1_000), "We are the platform and the artist: the whole price");
    assert_eq!(&env.svm.get_account(&asset).unwrap().data[1..33], space.to_bytes().as_slice(), "the offering went into the Shrine");
}
