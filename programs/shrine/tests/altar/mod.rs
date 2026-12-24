//! The circle (freeze v1.17): an offering or a prayer brings Grace in that space, and Grace buys pieces for one's own Altar.
use super::*;
use shrine::{SEED_ALTAR_PIECE, SEED_PULL, SEED_PURSE};

const URI: &str = "https://godsare.fun/relics/owl.json";

fn piece_pda(space: &Pubkey, id: u64) -> Pubkey { pda(&[SEED_ALTAR_PIECE, space.as_ref(), &id.to_le_bytes()]) }
fn purse_pda(space: &Pubkey, who: &Pubkey) -> Pubkey { pda(&[SEED_PURSE, space.as_ref(), who.as_ref()]) }
fn pull_pda(space: &Pubkey, maker: &Pubkey) -> Pubkey { pda(&[SEED_PULL, space.as_ref(), maker.as_ref()]) }

/// `shown` is the offering that the maker shows; `id` the number the new piece gets.
fn list_ix(maker: &Pubkey, space: Pubkey, shown: Pubkey, id: u64, cost: u64, limit: u32) -> Instruction {
    named_ix(maker, space, shown, id, cost, limit, "Marble Owl", URI)
}
#[allow(clippy::too_many_arguments)]
fn named_ix(maker: &Pubkey, space: Pubkey, shown: Pubkey, id: u64, cost: u64, limit: u32, name: &str, uri: &str) -> Instruction {
    Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::ListAltarPiece { cost, limit, name: name.into(), uri: uri.into() }.data(),
        shrine::accounts::ListAltarPiece {
            maker: *maker, space_state: space, offering: shown, piece: piece_pda(&space, id), pull: pull_pda(&space, maker), system_program: sys(),
        }
        .to_account_metas(None),
    )
}
fn take_accounts(env: &Env, who: &Pubkey, space: &Pubkey, id: u64, maker: &Pubkey, asset: &Pubkey) -> shrine::accounts::TakeForAltar {
    shrine::accounts::TakeForAltar {
        visitor: *who, config: config_pda(), worshipper: worshipper_pda(space, who), purse: purse_pda(space, who), piece: piece_pda(space, id),
        pull: pull_pda(space, maker), asset: *asset, collection: env.collection, authority: authority_pda(), system_program: sys(), mpl_core_program: MPL_CORE_ID,
    }
}
fn take_with(env: &mut Env, who: &Keypair, asset: &Keypair, accounts: shrine::accounts::TakeForAltar) -> Result<(), String> {
    let ix = Instruction::new_with_bytes(shrine::ID, &shrine::instruction::TakeForAltar {}.data(), accounts.to_account_metas(None));
    env.send(&[ix], who, &[asset]).map(|_| ())
}
fn take(env: &mut Env, who: &Keypair, space: &Pubkey, id: u64, maker: &Pubkey) -> Result<Pubkey, String> {
    let asset = Keypair::new();
    let a = take_accounts(env, &who.pubkey(), space, id, maker, &asset.pubkey());
    take_with(env, who, &asset, a).map(|_| asset.pubkey())
}
/// (paid, from prayers)
fn spent(env: &Env, space: &Pubkey, who: &Pubkey) -> (u64, u64) { let p: Purse = env.state(&purse_pda(space, who)); (p.spent_paid, p.spent_prayer) }
fn pulled(env: &Env, space: &Pubkey, maker: &Pubkey) -> (u64, u64) { let p: Pull = env.state(&pull_pda(space, maker)); (p.paid, p.prayed) }
fn switch(env: &mut Env, who: &Keypair, piece: Pubkey, active: bool) -> Result<u64, String> {
    let ix = Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::SetAltarPieceActive { active }.data(),
        shrine::accounts::SetAltarPieceActive { signer: who.pubkey(), config: config_pda(), piece }.to_account_metas(None),
    );
    env.send(&[ix], who, &[])
}
fn refused(r: Result<impl Sized, String>, e: ShrineError) {
    let want = code(e);
    match r { Ok(_) => panic!("expected {want}, but it succeeded"), Err(m) => assert!(m.contains(&want), "expected {want}, got {m}") }
}
/// Refused by one of Anchor's own checks: 2006 = not the address it should be, 3012 = there is no such account.
fn refused_by_anchor(r: Result<impl Sized, String>, code: u32) {
    match r { Ok(_) => panic!("expected {code}, but it succeeded"), Err(m) => assert!(m.contains(&format!("Custom({code})")), "expected {code}, got {m}") }
}
/// The maker of the Temple's one item (id 0, `cents`) lists a piece (id 1).
fn temple_with_piece(env: &mut Env, cents: u64, cost: u64, limit: u32) -> Temple {
    let t = temple_with_relic(env, cents);
    let maker = t.creator.insecure_clone();
    env.send(&[list_ix(&maker.pubkey(), t.space, item_pda(&t.space, 0), 1, cost, limit)], &maker, &[]).expect("list the piece");
    t
}
fn offer(env: &mut Env, who: &Keypair, t: &Temple) { purchase::gift_one(env, who, t); }
fn pray(env: &mut Env, who: &Keypair, space: &Pubkey, days: i64) {
    for _ in 0..days {
        env.set_time(env.now() + 86_400);
        env.send(&[pray_ix(&who.pubkey(), *space)], who, &[]).expect("pray");
    }
}
/// For the memorial tests: an ordinary NFT of ours in this wallet.
pub fn take_one(env: &mut Env, who: &Keypair) -> Pubkey {
    let t = temple_with_piece(env, 100, 10_000, 100);
    offer(env, who, &t);
    take(env, who, &t.space, 1, &t.creator.pubkey()).expect("take a piece")
}

#[test]
fn an_offering_brings_grace_and_grace_brings_a_piece_for_the_altar() {
    let mut env = setup();
    let t = temple_with_piece(&mut env, 100, 10_000, 100);
    let (who, maker) = (env.user(5), t.creator.pubkey());
    refused_by_anchor(take(&mut env, &who, &t.space, 1, &maker), 3012); // nothing offered here, so there is no record yet
    offer(&mut env, &who, &t);

    let others = [maker, t.keeper.pubkey(), env.treasury.pubkey(), env.admin.pubkey(), t.space];
    let had = |env: &Env| others.map(|k| env.lamports(&k));
    let (l0, w0, s0) = (had(&env), env.lamports(&who.pubkey()), env.svm.get_account(&t.space).unwrap().data);
    let record = env.svm.get_account(&worshipper_pda(&t.space, &who.pubkey())).unwrap().data;
    let asset = take(&mut env, &who, &t.space, 1, &maker).expect("exactly enough");

    let nft = env.svm.get_account(&asset).unwrap();
    assert_eq!(&nft.data[1..33], who.pubkey().to_bytes().as_slice(), "it is the visitor's");
    assert_eq!(&nft.data[34..66], env.collection.to_bytes().as_slice(), "in our collection");
    assert!(nft.data.windows(10).any(|w| w == b"Marble Owl") && nft.data.windows(URI.len()).any(|w| w == URI.as_bytes()));
    assert_eq!(had(&env), l0, "nobody is paid for it");
    let network = env.lamports(&asset) + env.lamports(&purse_pda(&t.space, &who.pubkey())) + 2 * 5_000;
    assert_eq!(w0 - env.lamports(&who.pubkey()), network, "the visitor pays only the network");
    assert_eq!(env.svm.get_account(&t.space).unwrap().data, s0, "the space is not touched");
    assert_eq!(env.svm.get_account(&worshipper_pda(&t.space, &who.pubkey())).unwrap().data, record, "nor what the visitor gave");

    let (purse, piece): (Purse, AltarPiece) = (env.state(&purse_pda(&t.space, &who.pubkey())), env.state(&piece_pda(&t.space, 1)));
    assert_eq!((purse.space, purse.wallet, purse.spent_paid, purse.spent_prayer), (t.space, who.pubkey(), 10_000, 0));
    assert_eq!((piece.taken, pulled(&env, &t.space, &maker)), (1, (10_000, 0)));

    // The same Grace never works twice, and more offerings bring more.
    refused(take(&mut env, &who, &t.space, 1, &maker), ShrineError::NotEnoughGrace);
    offer(&mut env, &who, &t);
    take(&mut env, &who, &t.space, 1, &maker).expect("a second one for the second offering");
    refused(take(&mut env, &who, &t.space, 1, &maker), ShrineError::NotEnoughGrace);
    assert_eq!(spent(&env, &t.space, &who.pubkey()), (20_000, 0));
    assert_eq!(pulled(&env, &t.space, &maker), (20_000, 0));
}

#[test]
fn a_prayer_counts_like_one_cent() {
    let mut env = setup();
    let t = temple_with_piece(&mut env, 100, 10_500, 100);
    let (who, maker) = (env.user(5), t.creator.pubkey());
    offer(&mut env, &who, &t);
    pray(&mut env, &who, &t.space, 4);
    refused(take(&mut env, &who, &t.space, 1, &maker), ShrineError::NotEnoughGrace); // 10,400
    pray(&mut env, &who, &t.space, 1);
    take(&mut env, &who, &t.space, 1, &maker).expect("one $1 candle and five prayers");
    assert_eq!(spent(&env, &t.space, &who.pubkey()), (10_000, 500));
}

/// Later, paid Grace may move the shares between artist and keeper. Prayers cost almost nothing, so they are used up first and
/// are counted apart from the first day: nobody could take the two apart afterwards.
#[test]
fn grace_from_prayers_goes_first_and_is_counted_apart() {
    let mut env = setup();
    let t = temple_with_piece(&mut env, 500, 10_000, 100);
    let (who, maker) = (env.user(9), t.creator.pubkey());
    offer(&mut env, &who, &t); // 50,000
    pray(&mut env, &who, &t.space, 3); // 300
    take(&mut env, &who, &t.space, 1, &maker).unwrap();
    assert_eq!((spent(&env, &t.space, &who.pubkey()), pulled(&env, &t.space, &maker)), ((9_700, 300), (9_700, 300)));
    take(&mut env, &who, &t.space, 1, &maker).unwrap(); // no prayer in between: all of it was paid for
    assert_eq!((spent(&env, &t.space, &who.pubkey()), pulled(&env, &t.space, &maker)), ((19_700, 300), (19_700, 300)));
    pray(&mut env, &who, &t.space, 1);
    take(&mut env, &who, &t.space, 1, &maker).unwrap();
    assert_eq!((spent(&env, &t.space, &who.pubkey()), pulled(&env, &t.space, &maker)), ((29_600, 400), (29_600, 400)));

    // Prayers alone are enough too, and they pull nothing that was paid for.
    let monk = env.user(1);
    pray(&mut env, &monk, &t.space, 99);
    refused(take(&mut env, &monk, &t.space, 1, &maker), ShrineError::NotEnoughGrace);
    pray(&mut env, &monk, &t.space, 1);
    take(&mut env, &monk, &t.space, 1, &maker).expect("a hundred prayers");
    assert_eq!((spent(&env, &t.space, &monk.pubkey()), pulled(&env, &t.space, &maker)), ((0, 10_000), (29_600, 10_400)));
}

#[test]
fn grace_counts_only_where_it_was_given_and_only_for_who_gave() {
    let mut env = setup();
    let (a, b) = (temple_with_piece(&mut env, 500, 10_000, 100), temple_with_piece(&mut env, 500, 10_000, 100));
    let (who, other) = (env.user(9), env.user(9));
    offer(&mut env, &who, &a); // 50,000 in A
    pray(&mut env, &who, &b.space, 1); // 100 in B
    pray(&mut env, &other, &a.space, 1);
    refused(take(&mut env, &who, &b.space, 1, &b.creator.pubkey()), ShrineError::NotEnoughGrace);
    refused(take(&mut env, &other, &a.space, 1, &a.creator.pubkey()), ShrineError::NotEnoughGrace);

    // Every way to show somebody else's record, purse or piece.
    let (w, o) = (who.pubkey(), other.pubkey());
    let asset = Keypair::new();
    let honest_b = take_accounts(&env, &w, &b.space, 1, &b.creator.pubkey(), &asset.pubkey());
    let wrong = |f: &dyn Fn(&mut shrine::accounts::TakeForAltar)| { let mut x = take_accounts(&env, &w, &b.space, 1, &b.creator.pubkey(), &asset.pubkey()); f(&mut x); x };
    let cases = [
        wrong(&|x| x.worshipper = worshipper_pda(&a.space, &w)), // the visitor's own record, from A
        wrong(&|x| { x.worshipper = worshipper_pda(&a.space, &w); x.purse = purse_pda(&a.space, &w) }),
        wrong(&|x| x.purse = purse_pda(&b.space, &o)),
        wrong(&|x| x.pull = pull_pda(&a.space, &a.creator.pubkey())),
    ];
    for x in cases {
        refused_by_anchor(take_with(&mut env, &who, &asset, x), 2006);
    }
    // A stranger's record in A, where the stranger's own is short.
    let mut x = take_accounts(&env, &o, &a.space, 1, &a.creator.pubkey(), &asset.pubkey());
    x.worshipper = worshipper_pda(&a.space, &w);
    refused_by_anchor(take_with(&mut env, &other, &asset, x), 2006);
    // The way back works: where it was given, it counts.
    take(&mut env, &who, &a.space, 1, &a.creator.pubkey()).expect("in A");
    refused(take_with(&mut env, &who, &asset, honest_b), ShrineError::NotEnoughGrace);
}

#[test]
fn nobody_takes_a_piece_with_another_persons_signature_missing() {
    let mut env = setup();
    let t = temple_with_piece(&mut env, 500, 10_000, 100);
    let (who, thief, asset) = (env.user(9), env.user(9), Keypair::new());
    offer(&mut env, &who, &t);
    let accounts = take_accounts(&env, &who.pubkey(), &t.space, 1, &t.creator.pubkey(), &asset.pubkey());
    let mut ix = Instruction::new_with_bytes(shrine::ID, &shrine::instruction::TakeForAltar {}.data(), accounts.to_account_metas(None));
    ix.accounts[0].is_signer = false;
    refused_by_anchor(env.send(&[ix], &thief, &[&asset]), 3010); // the visitor hasn't signed
}

#[test]
fn every_piece_ends() {
    let mut env = setup();
    let t = temple_with_piece(&mut env, 500, 10_000, 2);
    let (who, maker) = (env.user(9), t.creator.insecure_clone());
    env.send(&[list_ix(&maker.pubkey(), t.space, item_pda(&t.space, 0), 2, 10_000, 100)], &maker, &[]).expect("a second piece");
    offer(&mut env, &who, &t); // 50,000
    for _ in 0..2 { take(&mut env, &who, &t.space, 1, &maker.pubkey()).expect("within the limit"); }
    refused(take(&mut env, &who, &t.space, 1, &maker.pubkey()), ShrineError::AllTaken);
    assert_eq!(env.state::<AltarPiece>(&piece_pda(&t.space, 1)).taken, 2);
    for _ in 0..3 { take(&mut env, &who, &t.space, 2, &maker.pubkey()).expect("the other piece goes on"); }
    assert_eq!(spent(&env, &t.space, &who.pubkey()), (50_000, 0), "a refused one costs nothing");
}

#[test]
fn a_maker_lists_only_where_the_same_maker_sells_something() {
    let mut env = setup();
    let (t, elsewhere) = (temple_with_relic(&mut env, 500), temple_with_relic(&mut env, 500));
    let (maker, other, admin) = (t.creator.insecure_clone(), env.user(5), env.admin.insecure_clone());
    let own = item_pda(&t.space, 0);
    // Somebody without an offering here shows another maker's.
    refused(env.send(&[list_ix(&other.pubkey(), t.space, own, 1, 10_000, 100)], &other, &[]), ShrineError::NoOfferingHere);
    // Not even the keeper, and not We.
    let keeper = t.keeper.insecure_clone();
    for who in [&keeper, &admin] {
        refused(env.send(&[list_ix(&who.pubkey(), t.space, own, 1, 10_000, 100)], who, &[]), ShrineError::NoOfferingHere);
    }
    // The maker's own offering, but in another space.
    env.send(&[list_item_ix(&maker.pubkey(), elsewhere.space, 1, ItemKind::Offering, 100, "Elsewhere", URI)], &maker, &[]).expect("an offering elsewhere");
    refused(env.send(&[list_ix(&maker.pubkey(), t.space, item_pda(&elsewhere.space, 1), 1, 10_000, 100)], &maker, &[]), ShrineError::NoOfferingHere);
    env.send(&[list_ix(&maker.pubkey(), elsewhere.space, item_pda(&elsewhere.space, 1), 2, 10_000, 100)], &maker, &[]).expect("there it is right");
    // An offering that is off sale.
    let off = |active| Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::SetItemActive { active }.data(),
        shrine::accounts::SetItemActive { admin: admin.pubkey(), config: config_pda(), item: own }.to_account_metas(None),
    );
    env.send(&[off(false)], &admin, &[]).unwrap();
    refused(env.send(&[list_ix(&maker.pubkey(), t.space, own, 1, 10_000, 100)], &maker, &[]), ShrineError::NoOfferingHere);
    env.send(&[off(true)], &admin, &[]).unwrap();

    refused(env.send(&[list_ix(&maker.pubkey(), t.space, own, 1, 9_999, 100)], &maker, &[]), ShrineError::AltarCostTooLow);
    for limit in [0, 10_001] { refused(env.send(&[list_ix(&maker.pubkey(), t.space, own, 1, 10_000, limit)], &maker, &[]), ShrineError::AltarLimitInvalid); }
    refused(env.send(&[named_ix(&maker.pubkey(), t.space, own, 1, 10_000, 100, " ", URI)], &maker, &[]), ShrineError::InvalidName);
    refused(env.send(&[named_ix(&maker.pubkey(), t.space, own, 1, 10_000, 100, "Owl", "http://x.y")], &maker, &[]), ShrineError::InvalidUri);
    env.send(&[list_ix(&maker.pubkey(), t.space, own, 1, 10_000, 7)], &maker, &[]).expect("now everything is right");
    let p: AltarPiece = env.state(&piece_pda(&t.space, 1));
    assert_eq!((p.space, p.id, p.creator, p.cost, p.limit, p.taken, p.tier), (t.space, 1, maker.pubkey(), 10_000, 7, 0, 0));
    assert_eq!((p.active, p.blocked, p.name.as_str(), p.uri.as_str()), (true, false, "Marble Owl", URI));
}

/// Offerings and pieces share the space's one counter, so a number belongs to exactly one of them.
#[test]
fn offerings_and_pieces_share_one_row_of_numbers() {
    let mut env = setup();
    let t = temple_with_piece(&mut env, 500, 10_000, 100);
    let maker = t.creator.insecure_clone();
    assert_eq!(env.state::<SpaceState>(&t.space).next_item_id, 2);
    env.send(&[list_item_ix(&maker.pubkey(), t.space, 2, ItemKind::Offering, 100, "Candle", URI)], &maker, &[]).expect("the next offering");
    env.send(&[list_ix(&maker.pubkey(), t.space, item_pda(&t.space, 2), 3, 20_000, 100)], &maker, &[]).expect("the next piece");
    assert_eq!(env.state::<SpaceState>(&t.space).next_item_id, 4);
    assert!(env.svm.get_account(&item_pda(&t.space, 1)).is_none() && env.svm.get_account(&piece_pda(&t.space, 2)).is_none());
    // A piece can't be bought as if it were an offering, and an offering can't be taken with Grace.
    let who = env.user(9);
    offer(&mut env, &who, &t);
    let asset = Keypair::new();
    let mut a = take_accounts(&env, &who.pubkey(), &t.space, 1, &maker.pubkey(), &asset.pubkey());
    a.piece = item_pda(&t.space, 0);
    refused_by_anchor(take_with(&mut env, &who, &asset, a), 3002);
}

#[test]
fn a_second_listing_does_not_reset_the_counter_of_the_maker() {
    let mut env = setup();
    let t = temple_with_piece(&mut env, 500, 10_000, 100);
    let (who, maker) = (env.user(9), t.creator.insecure_clone());
    offer(&mut env, &who, &t);
    take(&mut env, &who, &t.space, 1, &maker.pubkey()).unwrap();
    env.send(&[list_ix(&maker.pubkey(), t.space, item_pda(&t.space, 0), 2, 30_000, 100)], &maker, &[]).unwrap();
    take(&mut env, &who, &t.space, 2, &maker.pubkey()).unwrap();
    let pull: Pull = env.state(&pull_pda(&t.space, &maker.pubkey()));
    assert_eq!((pull.space, pull.creator, pull.paid, pull.prayed), (t.space, maker.pubkey(), 40_000, 0));
}

#[test]
fn the_maker_switches_a_piece_off_and_on_and_what_we_take_down_stays_down() {
    let mut env = setup();
    let t = temple_with_piece(&mut env, 500, 10_000, 100);
    let (who, maker, admin, stranger) = (env.user(9), t.creator.insecure_clone(), env.admin.insecure_clone(), env.user(1));
    let (piece, keeper) = (piece_pda(&t.space, 1), t.keeper.insecure_clone());
    offer(&mut env, &who, &t);
    for x in [&stranger, &keeper] { refused(switch(&mut env, x, piece, false), ShrineError::Unauthorized); }

    switch(&mut env, &maker, piece, false).expect("off");
    refused(take(&mut env, &who, &t.space, 1, &maker.pubkey()), ShrineError::ItemInactive);
    switch(&mut env, &admin, piece, true).expect("We don't bring back what the maker took off");
    refused(take(&mut env, &who, &t.space, 1, &maker.pubkey()), ShrineError::ItemInactive);
    switch(&mut env, &maker, piece, true).expect("on");
    take(&mut env, &who, &t.space, 1, &maker.pubkey()).expect("on sale again");

    switch(&mut env, &admin, piece, false).expect("a takedown");
    switch(&mut env, &maker, piece, true).expect("the maker may press it");
    refused(take(&mut env, &who, &t.space, 1, &maker.pubkey()), ShrineError::ItemInactive);
    switch(&mut env, &admin, piece, true).expect("the takedown is over");
    take(&mut env, &who, &t.space, 1, &maker.pubkey()).expect("on sale again");
}

/// Our own pieces: We are the maker and the one who takes down, with one switch.
#[test]
fn our_own_piece_goes_off_and_on_with_one_press() {
    let mut env = setup();
    let (t, admin, who) = (temple_with_relic(&mut env, 500), env.admin.insecure_clone(), env.user(9));
    env.send(&[list_item_ix(&admin.pubkey(), t.space, 1, ItemKind::Offering, 100, "Ours", URI)], &admin, &[]).unwrap();
    env.send(&[list_ix(&admin.pubkey(), t.space, item_pda(&t.space, 1), 2, 10_000, 100)], &admin, &[]).expect("Our piece");
    offer(&mut env, &who, &t);
    switch(&mut env, &admin, piece_pda(&t.space, 2), false).unwrap();
    refused(take(&mut env, &who, &t.space, 2, &admin.pubkey()), ShrineError::ItemInactive);
    switch(&mut env, &admin, piece_pda(&t.space, 2), true).unwrap();
    take(&mut env, &who, &t.space, 2, &admin.pubkey()).expect("on sale again");
}

/// Taking one's own piece says nothing about how wanted it is, and buying one's own offering brings no Grace.
#[test]
fn a_makers_own_taking_does_not_count_as_wanted() {
    let mut env = setup();
    let t = temple_with_piece(&mut env, 500, 10_000, 100);
    let maker = t.creator.insecure_clone();
    offer(&mut env, &maker, &t); // the maker's own work: no Grace
    refused(take(&mut env, &maker, &t.space, 1, &maker.pubkey()), ShrineError::NotEnoughGrace);
    let keeper = t.keeper.insecure_clone();
    env.send(&[list_item_ix(&keeper.pubkey(), t.space, 2, ItemKind::Relic, 100, "The keeper's", URI)], &keeper, &[]).unwrap();
    purchase::gift(&mut env, &maker, &t, 2, keeper.pubkey());
    take(&mut env, &maker, &t.space, 1, &maker.pubkey()).expect("with Grace from someone else's offering");
    assert_eq!(pulled(&env, &t.space, &maker.pubkey()), (0, 0));
    assert_eq!(spent(&env, &t.space, &maker.pubkey()), (10_000, 0), "it costs the same all the same");
}

/// The words beside the button promise it: a maker's or a keeper's own purchases bring no Grace.
#[test]
fn an_offering_from_ones_own_shelf_or_in_ones_own_temple_brings_no_grace() {
    let mut env = setup();
    let t = temple_with_piece(&mut env, 500, 10_000, 100);
    let maker = t.creator.pubkey();
    for who in [t.creator.insecure_clone(), t.keeper.insecure_clone()] {
        offer(&mut env, &who, &t); // $5
        assert_eq!(env.state::<Worshipper>(&worshipper_pda(&t.space, &who.pubkey())).paid_cents_total, 0);
        pray(&mut env, &who, &t.space, 99); // 9,900: one prayer short, so a single cent of the $5 would be enough
        refused(take(&mut env, &who, &t.space, 1, &maker), ShrineError::NotEnoughGrace);
        pray(&mut env, &who, &t.space, 1);
        take(&mut env, &who, &t.space, 1, &maker).expect("their prayers count as everybody's do");
    }
}

/// `set_item_active` is for offerings, `set_altar_piece_active` for pieces: neither works on the other.
#[test]
fn the_two_switches_do_not_mix() {
    let mut env = setup();
    let t = temple_with_piece(&mut env, 500, 10_000, 100);
    let admin = env.admin.insecure_clone();
    refused_by_anchor(switch(&mut env, &admin, item_pda(&t.space, 0), false), 3002);
    let ix = Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::SetItemActive { active: false }.data(),
        shrine::accounts::SetItemActive { admin: admin.pubkey(), config: config_pda(), item: piece_pda(&t.space, 1) }.to_account_metas(None),
    );
    refused_by_anchor(env.send(&[ix], &admin, &[]), 3002);
}

/// The reviewer's attacks (Thoth, 24 Dec 2026).
mod thoth {
    use super::*;

    /// 400 random steps of five visitors, two makers and two Temples. After each step the books must agree.
    #[test]
    fn a_long_random_life_never_makes_or_loses_grace() {
        let mut env = setup();
        let temples = [temple_with_piece(&mut env, 100, 10_000, 9), temple_with_piece(&mut env, 700, 13_300, 6)];
        let mut ids = vec![vec![1u64], vec![1u64]];
        for (i, t) in temples.iter().enumerate() {
            let maker = t.creator.insecure_clone();
            env.send(&[list_ix(&maker.pubkey(), t.space, item_pda(&t.space, 0), 2, 10_100, 40)], &maker, &[]).expect("second piece");
            ids[i].push(2);
        }
        let who: Vec<Keypair> = (0..5).map(|_| env.user(50)).collect();
        let mut seed: u64 = 0x2412_2026;
        let mut next = |n: u64| { seed ^= seed << 13; seed ^= seed >> 7; seed ^= seed << 17; seed % n };
        let (mut taken_ok, mut refused_n) = (0u32, 0u32);
        let start = [0, 1].map(|i| env.lamports(&temples[i].creator.pubkey()));
        for _ in 0..400 {
            let (v, i) = (next(5) as usize, next(2) as usize);
            let (t, maker) = (&temples[i], temples[i].creator.pubkey());
            match next(5) {
                0 => offer(&mut env, &who[v], t),
                1 => pray(&mut env, &who[v], &t.space, 1),
                _ => {
                    let id = ids[i][next(2) as usize];
                    let paid_before = env.lamports(&maker);
                    match take(&mut env, &who[v], &t.space, id, &maker) { Ok(_) => taken_ok += 1, Err(_) => refused_n += 1 }
                    assert_eq!(env.lamports(&maker), paid_before, "a piece never pays its maker");
                }
            }
            for (k, t) in temples.iter().enumerate() {
                let (mut paid, mut prayed) = (0u64, 0u64);
                for w in &who {
                    let Some(acc) = env.svm.get_account(&worshipper_pda(&t.space, &w.pubkey())) else { continue };
                    if acc.data.is_empty() { continue }
                    let rec: shrine::Worshipper = env.state(&worshipper_pda(&t.space, &w.pubkey()));
                    if env.svm.get_account(&purse_pda(&t.space, &w.pubkey())).map_or(true, |a| a.data.is_empty()) { continue }
                    let (p, q) = spent(&env, &t.space, &w.pubkey());
                    assert!(p <= rec.paid_cents_total * 100 && q <= rec.prayers * 100, "nobody spends more than they were given");
                    paid += p; prayed += q;
                }
                assert_eq!(pulled(&env, &t.space, &t.creator.pubkey()), (paid, prayed), "what was spent = what the maker's pieces drew");
                let cost: u64 = ids[k].iter().map(|id| { let a: AltarPiece = env.state(&piece_pda(&t.space, *id)); assert!(a.taken <= a.limit); a.cost * a.taken as u64 }).sum();
                assert_eq!(cost, paid + prayed, "every piece was paid in full, once");
            }
        }
        println!("THOTH life: {taken_ok} taken, {refused_n} refused");
        assert!(taken_ok > 40 && refused_n > 20);
        assert!([0, 1].iter().all(|i| env.lamports(&temples[*i].creator.pubkey()) >= start[*i]), "makers earn from offerings alone");
    }

    /// Two takes in one transaction with Grace for one: nothing happens at all. An offering and a take together: both.
    #[test]
    fn one_transaction_cannot_spend_the_same_grace_twice() {
        let mut env = setup();
        let t = temple_with_piece(&mut env, 100, 10_000, 100);
        let (who, maker) = (env.user(9), t.creator.pubkey());
        offer(&mut env, &who, &t);
        let two: Vec<Keypair> = vec![Keypair::new(), Keypair::new()];
        let ixs: Vec<Instruction> = two.iter().map(|a| Instruction::new_with_bytes(shrine::ID, &shrine::instruction::TakeForAltar {}.data(),
            take_accounts(&env, &who.pubkey(), &t.space, 1, &maker, &a.pubkey()).to_account_metas(None))).collect();
        refused(env.send(&ixs, &who, &[&two[0], &two[1]]), ShrineError::NotEnoughGrace);
        assert!(env.svm.get_account(&two[0].pubkey()).map_or(true, |a| a.data.is_empty()), "the first take is undone too");
        let left: AltarPiece = env.state(&piece_pda(&t.space, 1));
        assert_eq!(left.taken, 0);
        offer(&mut env, &who, &t);
        env.send(&ixs, &who, &[&two[0], &two[1]]).expect("Grace for two");
        assert_eq!(spent(&env, &t.space, &who.pubkey()), (20_000, 0));
    }

    /// An account of another kind in the place of the right one.
    #[test]
    fn accounts_of_another_kind_are_refused() {
        let mut env = setup();
        let t = temple_with_piece(&mut env, 100, 10_000, 100);
        let (who, maker) = (env.user(9), t.creator.pubkey());
        offer(&mut env, &who, &t);
        let asset = Keypair::new();
        let good = |env: &Env| take_accounts(env, &who.pubkey(), &t.space, 1, &maker, &asset.pubkey());
        for (what, change) in [
            ("the maker's counter as the purse", Box::new(|a: &mut shrine::accounts::TakeForAltar| a.purse = pull_pda(&t.space, &maker)) as Box<dyn Fn(&mut shrine::accounts::TakeForAltar)>),
            ("an offering as the piece", Box::new(|a| a.piece = item_pda(&t.space, 0))),
            ("the visitor's record as the counter", Box::new(|a| a.pull = worshipper_pda(&t.space, &who.pubkey()))),
            ("the purse as the record", Box::new(|a| a.worshipper = purse_pda(&t.space, &who.pubkey()))),
            ("the space as the config", Box::new(|a| a.config = t.space)),
            ("a foreign collection", Box::new(|a| a.collection = t.space)),
        ] {
            let mut a = good(&env);
            change(&mut a);
            assert!(take_with(&mut env, &who, &asset, a).is_err(), "{what} was accepted");
        }
        // A piece is not an offering: it can't be shown as "something on sale".
        let m = t.creator.insecure_clone();
        assert!(env.send(&[list_ix(&maker, t.space, piece_pda(&t.space, 1), 2, 10_000, 5)], &m, &[]).is_err());
        let a = good(&env);
        take_with(&mut env, &who, &asset, a).expect("the right accounts");
    }
}
