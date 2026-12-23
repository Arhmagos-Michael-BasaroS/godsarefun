//! `shrine` integration tests in LiteSVM, against the REAL mpl-core program (dumped from devnet
//! into tests/fixtures, git-ignored) and the real ed25519 precompile.
//! Build first: cargo build-sbf (the .so is read from $CARGO_TARGET_DIR/deploy).
use {
    anchor_lang::{
        prelude::Pubkey, solana_program::instruction::Instruction, AccountDeserialize, InstructionData,
        ToAccountMetas,
    },
    anchor_spl::associated_token::{get_associated_token_address, spl_associated_token_account},
    litesvm::LiteSVM,
    shrine::{
        error::ShrineError,
        math::{self, waterfall, SpaceKindMath, WaterfallArgs},
        quote::quote_message,
        state::*,
        CURVE, DEFAULT_PARAMS, INSTRUCTIONS_SYSVAR_ID, MPL_CORE_ID, SEED_AUTHORITY, SEED_CONFIG, SEED_CREATOR,
        SEED_CURVE_VAULT, SEED_GRACE, SEED_ITEM, SEED_RESERVE_VAULT, SEED_SPACE, SEED_TITHE_VAULT, SEED_WORSHIPPER,
    },
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

const SOL: u64 = 1_000_000_000;
const RATE: u64 = 150_000_000; // SOL = $150.00 (micro-USD)
const T0: i64 = 1_796_000_000; // 2026-12-01

fn sys() -> Pubkey {
    anchor_lang::system_program::ID
}
fn tok() -> Pubkey {
    anchor_spl::token::ID
}
fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &shrine::ID).0
}
fn config_pda() -> Pubkey {
    pda(&[SEED_CONFIG])
}
fn authority_pda() -> Pubkey {
    pda(&[SEED_AUTHORITY])
}
fn space_pda(id: &Pubkey) -> Pubkey {
    pda(&[SEED_SPACE, id.as_ref()])
}
fn grace_pda(space: &Pubkey) -> Pubkey {
    pda(&[SEED_GRACE, space.as_ref()])
}
fn vault(seed: &[u8], space: &Pubkey) -> Pubkey {
    pda(&[seed, space.as_ref()])
}
fn item_pda(space: &Pubkey, id: u64) -> Pubkey {
    pda(&[SEED_ITEM, space.as_ref(), &id.to_le_bytes()])
}
fn creator_pda(w: &Pubkey) -> Pubkey {
    pda(&[SEED_CREATOR, w.as_ref()])
}
fn worshipper_pda(space: &Pubkey, w: &Pubkey) -> Pubkey {
    pda(&[SEED_WORSHIPPER, space.as_ref(), w.as_ref()])
}
const BPF_LOADER_UPGRADEABLE: Pubkey = anchor_lang::prelude::pubkey!("BPFLoaderUpgradeab1e11111111111111111111111");
fn program_data_pda() -> Pubkey {
    Pubkey::find_program_address(&[shrine::ID.as_ref()], &BPF_LOADER_UPGRADEABLE).0
}
/// LiteSVM deploys with the upgradeable loader but records no upgrade authority. Write one, as a
/// real `solana program deploy` would (bincode: tag u32 = 3 · slot u64 · Option<Pubkey>).
fn set_upgrade_authority(svm: &mut LiteSVM, authority: &Pubkey) {
    let key = program_data_pda();
    let mut acc = svm.get_account(&key).expect("ProgramData exists");
    assert_eq!(&acc.data[0..4], &[3, 0, 0, 0], "UpgradeableLoaderState::ProgramData");
    acc.data[12] = 1;
    acc.data[13..45].copy_from_slice(authority.as_ref());
    svm.set_account(key, acc).unwrap();
}
fn code(e: ShrineError) -> String {
    format!("Custom({})", u32::from(e))
}

struct Env {
    svm: LiteSVM,
    admin: Keypair,
    treasury: Keypair,
    quote: Keypair,
    collection: Pubkey,
}

impl Env {
    fn send(&mut self, ixs: &[Instruction], payer: &Keypair, extra: &[&Keypair]) -> Result<u64, String> {
        let mut signers: Vec<&Keypair> = vec![payer];
        signers.extend_from_slice(extra);
        let msg = Message::new_with_blockhash(ixs, Some(&payer.pubkey()), &self.svm.latest_blockhash());
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &signers).unwrap();
        let r = self
            .svm
            .send_transaction(tx)
            .map(|m| m.compute_units_consumed)
            .map_err(|e| format!("{:?} | {}", e.err, e.meta.logs.join(" / ")));
        self.svm.expire_blockhash();
        r
    }

    fn user(&mut self, sol: u64) -> Keypair {
        let k = Keypair::new();
        self.svm.airdrop(&k.pubkey(), sol * SOL).unwrap();
        k
    }

    fn state<T: AccountDeserialize>(&self, key: &Pubkey) -> T {
        let acc = self.svm.get_account(key).expect("account exists");
        T::try_deserialize(&mut acc.data.as_slice()).unwrap()
    }

    fn lamports(&self, key: &Pubkey) -> u64 {
        self.svm.get_account(key).map(|a| a.lamports).unwrap_or(0)
    }

    fn token_balance(&self, key: &Pubkey) -> u64 {
        match self.svm.get_account(key) {
            Some(a) if a.data.len() >= 72 => u64::from_le_bytes(a.data[64..72].try_into().unwrap()),
            _ => 0,
        }
    }

    fn mint_supply(&self, mint: &Pubkey) -> u64 {
        let a = self.svm.get_account(mint).unwrap();
        u64::from_le_bytes(a.data[36..44].try_into().unwrap())
    }

    fn set_time(&mut self, unix: i64) {
        let mut c: solana_clock::Clock = self.svm.get_sysvar();
        c.unix_timestamp = unix;
        self.svm.set_sysvar(&c);
    }

    fn now(&self) -> i64 {
        let c: solana_clock::Clock = self.svm.get_sysvar();
        c.unix_timestamp
    }
}

fn init_config_ix(admin: &Pubkey, treasury: Pubkey, quote: Pubkey, curve: CurveConfig, params: Params) -> Instruction {
    Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::InitConfig { treasury, quote_signer: quote, curve, params }.data(),
        shrine::accounts::InitConfig {
            admin: *admin,
            config: config_pda(),
            authority: authority_pda(),
            program: shrine::ID,
            program_data: program_data_pda(),
            system_program: sys(),
        }
        .to_account_metas(None),
    )
}

fn setup_with(params: Params) -> Env {
    let mut svm = LiteSVM::new();
    svm.add_program(shrine::ID, include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/shrine.so"))).unwrap();
    svm.add_program(MPL_CORE_ID, include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/mpl_core.so")))
        .unwrap();
    let admin = Keypair::new();
    let treasury = Keypair::new();
    let quote = Keypair::new();
    svm.airdrop(&admin.pubkey(), 100 * SOL).unwrap();
    svm.airdrop(&treasury.pubkey(), SOL).unwrap();
    set_upgrade_authority(&mut svm, &admin.pubkey());
    let mut env = Env { svm, admin, treasury, quote, collection: Pubkey::default() };
    env.set_time(T0);
    let admin_pk = env.admin.pubkey();
    let ix = init_config_ix(&admin_pk, env.treasury.pubkey(), env.quote.pubkey(), CURVE, params);
    let admin = env.admin.insecure_clone();
    env.send(&[ix], &admin, &[]).expect("init_config");

    let collection = Keypair::new();
    let ix = Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::InitCollection {
            name: "godsarefun Relics".into(),
            uri: "https://godsare.fun/collection.json".into(),
        }
        .data(),
        shrine::accounts::InitCollection {
            admin: admin_pk,
            config: config_pda(),
            collection: collection.pubkey(),
            authority: authority_pda(),
            system_program: sys(),
            mpl_core_program: MPL_CORE_ID,
        }
        .to_account_metas(None),
    );
    env.send(&[ix], &admin, &[&collection]).expect("init_collection");
    env.collection = collection.pubkey();
    env
}

fn setup() -> Env {
    setup_with(DEFAULT_PARAMS)
}

fn grace_accounts(space: &Pubkey) -> (Pubkey, Pubkey, Pubkey, Pubkey) {
    (
        grace_pda(space),
        vault(SEED_CURVE_VAULT, space),
        vault(SEED_RESERVE_VAULT, space),
        vault(SEED_TITHE_VAULT, space),
    )
}

fn init_space_ix(admin: &Pubkey, id: Pubkey, kind: SpaceKind, symbol: &str, keeper: Pubkey) -> Instruction {
    let space = space_pda(&id);
    let (grace_mint, curve_vault, reserve_vault, tithe_vault) = grace_accounts(&space);
    Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::InitSpace { space_id: id, kind, symbol: symbol.into(), keeper }.data(),
        shrine::accounts::CreateSpace {
            admin: *admin,
            config: config_pda(),
            space_state: space,
            grace_mint,
            curve_vault,
            reserve_vault,
            tithe_vault,
            token_program: tok(),
            system_program: sys(),
        }
        .to_account_metas(None),
    )
}

fn open_shrine_ix(payer: &Pubkey, token_mint: Pubkey) -> Instruction {
    let space = space_pda(&token_mint);
    let (grace_mint, curve_vault, reserve_vault, tithe_vault) = grace_accounts(&space);
    Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::OpenShrine {}.data(),
        shrine::accounts::OpenShrine {
            payer: *payer,
            config: config_pda(),
            token_mint,
            space_state: space,
            grace_mint,
            curve_vault,
            reserve_vault,
            tithe_vault,
            token_program: tok(),
            system_program: sys(),
        }
        .to_account_metas(None),
    )
}

fn list_item_ix(creator: &Pubkey, space: Pubkey, next_id: u64, kind: ItemKind, usd_cents: u64, name: &str, uri: &str) -> Instruction {
    Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::ListItem { kind, usd_cents, name: name.into(), uri: uri.into() }.data(),
        shrine::accounts::ListItem {
            creator: *creator,
            space_state: space,
            item: item_pda(&space, next_id),
            creator_stats: creator_pda(creator),
            system_program: sys(),
        }
        .to_account_metas(None),
    )
}

fn quote_ix(signer: &Keypair, rate: u64, expires: i64) -> Instruction {
    let msg = quote_message(rate, expires);
    let sig = signer.sign_message(&msg);
    let sig: [u8; 64] = sig.as_ref().try_into().unwrap();
    solana_ed25519_program::new_ed25519_instruction_with_signature(&msg, &sig, &signer.pubkey().to_bytes())
}

struct BuyArgs {
    space: Pubkey,
    item_id: u64,
    keeper: Pubkey,
    creator: Pubkey,
    dest: Destination,
    rate: u64,
    expires: i64,
    max_lamports: u64,
}

/// [create the 3 recipient ATAs (idempotent)] + [the quote] + [buy].
fn buy_ixs(env: &Env, buyer: &Pubkey, asset: &Pubkey, a: &BuyArgs, quote_signer: &Keypair) -> Vec<Instruction> {
    let grace = grace_pda(&a.space);
    let treasury = env.treasury.pubkey();
    let mut ixs = vec![];
    let mut recipients = vec![];
    for owner in [a.keeper, a.creator, treasury] {
        if owner == Pubkey::default() {
            recipients.push(get_associated_token_address(&treasury, &grace)); // unused slot (no keeper)
            continue;
        }
        ixs.push(spl_associated_token_account::instruction::create_associated_token_account_idempotent(
            buyer, &owner, &grace, &tok(),
        ));
        recipients.push(get_associated_token_address(&owner, &grace));
    }
    ixs.push(quote_ix(quote_signer, a.rate, a.expires));
    let mut metas = shrine::accounts::Buy {
        buyer: *buyer,
        config: config_pda(),
        space_state: a.space,
        item: item_pda(&a.space, a.item_id),
        creator_stats: creator_pda(&a.creator),
        worshipper: worshipper_pda(&a.space, buyer),
        grace_mint: grace,
        curve_vault: vault(SEED_CURVE_VAULT, &a.space),
        tithe_vault: vault(SEED_TITHE_VAULT, &a.space),
        treasury,
        asset: *asset,
        collection: env.collection,
        authority: authority_pda(),
        instructions: INSTRUCTIONS_SYSVAR_ID,
        token_program: tok(),
        system_program: sys(),
        mpl_core_program: MPL_CORE_ID,
    }
    .to_account_metas(None);
    for r in recipients {
        metas.push(anchor_lang::solana_program::instruction::AccountMeta::new(r, false));
    }
    ixs.push(Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::Buy {
            item_id: a.item_id,
            destination: a.dest,
            sol_usd_micro: a.rate,
            quote_expires_at: a.expires,
            max_lamports: a.max_lamports,
        }
        .data(),
        metas,
    ));
    ixs
}

fn sell_ix(seller: &Pubkey, space: Pubkey, treasury: Pubkey, grace_in: u64, min_lamports: u64) -> Instruction {
    let grace = grace_pda(&space);
    Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::Sell { grace_in, min_lamports }.data(),
        shrine::accounts::Sell {
            seller: *seller,
            config: config_pda(),
            space_state: space,
            grace_mint: grace,
            curve_vault: vault(SEED_CURVE_VAULT, &space),
            seller_grace: get_associated_token_address(seller, &grace),
            treasury,
            token_program: tok(),
            system_program: sys(),
        }
        .to_account_metas(None),
    )
}

fn pray_ix(wallet: &Pubkey, space: Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::Pray {}.data(),
        shrine::accounts::Pray {
            wallet: *wallet,
            space_state: space,
            worshipper: worshipper_pda(&space, wallet),
            system_program: sys(),
        }
        .to_account_metas(None),
    )
}

/// A Temple with keeper K and one $5 relic listed by creator C.
struct Temple {
    space: Pubkey,
    keeper: Keypair,
    creator: Keypair,
}

fn temple_with_relic(env: &mut Env, usd_cents: u64) -> Temple {
    let keeper = env.user(2);
    let creator = env.user(2);
    let id = Keypair::new().pubkey();
    let admin = env.admin.insecure_clone();
    env.send(&[init_space_ix(&admin.pubkey(), id, SpaceKind::Temple, "SATO", keeper.pubkey())], &admin, &[])
        .expect("init_space");
    let space = space_pda(&id);
    env.send(
        &[list_item_ix(&creator.pubkey(), space, 0, ItemKind::Relic, usd_cents, "Candle of Satoshi", "https://godsare.fun/relics/candle.json")],
        &creator,
        &[],
    )
    .expect("list_item");
    Temple { space, keeper, creator }
}

fn default_buy(env: &Env, t: &Temple, dest: Destination) -> BuyArgs {
    BuyArgs {
        space: t.space,
        item_id: 0,
        keeper: t.keeper.pubkey(),
        creator: t.creator.pubkey(),
        dest,
        rate: RATE,
        expires: env.now() + 60,
        max_lamports: 10 * SOL,
    }
}

// ───────────────────────────────────────────── tests

#[test]
fn init_config_rejects_a_non_default_curve() {
    let mut svm = LiteSVM::new();
    svm.add_program(shrine::ID, include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/shrine.so"))).unwrap();
    let admin = Keypair::new();
    svm.airdrop(&admin.pubkey(), 10 * SOL).unwrap();
    set_upgrade_authority(&mut svm, &admin.pubkey());
    let mut env = Env { svm, admin: admin.insecure_clone(), treasury: Keypair::new(), quote: Keypair::new(), collection: Pubkey::default() };
    let mut cheap = CURVE;
    cheap.v_sol0 = 10_000_000; // 0.01 SOL: the first buyer would take 77% of the next buyer's SOL
    let (t, q) = (env.treasury.pubkey(), env.quote.pubkey());
    let err = env.send(&[init_config_ix(&admin.pubkey(), t, q, cheap, DEFAULT_PARAMS)], &admin, &[]).unwrap_err();
    assert!(err.contains(&code(ShrineError::NonDefaultCurve)), "{err}");
    let mut low_burn = DEFAULT_PARAMS;
    low_burn.burn_bps = 499;
    let err = env.send(&[init_config_ix(&admin.pubkey(), t, q, CURVE, low_burn)], &admin, &[]).unwrap_err();
    assert!(err.contains(&code(ShrineError::InvalidParams)), "{err}");
    env.send(&[init_config_ix(&admin.pubkey(), t, q, CURVE, DEFAULT_PARAMS)], &admin, &[]).expect("the default curve is accepted");
}

#[test]
fn only_the_upgrade_authority_can_init_config_no_front_running() {
    let mut svm = LiteSVM::new();
    svm.add_program(shrine::ID, include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/shrine.so"))).unwrap();
    let deployer = Keypair::new();
    let attacker = Keypair::new();
    for k in [&deployer, &attacker] {
        svm.airdrop(&k.pubkey(), 10 * SOL).unwrap();
    }
    set_upgrade_authority(&mut svm, &deployer.pubkey());
    let mut env = Env { svm, admin: deployer.insecure_clone(), treasury: Keypair::new(), quote: Keypair::new(), collection: Pubkey::default() };
    let (t, q) = (attacker.pubkey(), attacker.pubkey());
    // The attacker gets there first, with their own treasury and quote key: refused.
    let err = env.send(&[init_config_ix(&attacker.pubkey(), t, q, CURVE, DEFAULT_PARAMS)], &attacker, &[]).unwrap_err();
    assert!(err.contains(&code(ShrineError::Unauthorized)), "{err}");
    // Lying about which ProgramData belongs to the program: refused.
    let mut ix = init_config_ix(&attacker.pubkey(), t, q, CURVE, DEFAULT_PARAMS);
    let fake = Keypair::new().pubkey();
    for m in ix.accounts.iter_mut() {
        if m.pubkey == program_data_pda() {
            m.pubkey = fake;
        }
    }
    assert!(env.send(&[ix], &attacker, &[]).is_err());
    // The deployer (the upgrade authority) initializes.
    let (t, q) = (env.treasury.pubkey(), env.quote.pubkey());
    env.send(&[init_config_ix(&deployer.pubkey(), t, q, CURVE, DEFAULT_PARAMS)], &deployer, &[]).expect("the upgrade authority inits");
    let c: Config = env.state(&config_pda());
    assert_eq!(c.admin, deployer.pubkey());
}

#[test]
fn init_space_locks_the_fixed_supply() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 500);
    let s: SpaceState = env.state(&t.space);
    assert!(s.opened && s.kind == SpaceKind::Temple && s.keeper == t.keeper.pubkey());
    let grace = grace_pda(&t.space);
    assert_eq!(env.mint_supply(&grace), CURVE.supply_raw);
    assert_eq!(env.token_balance(&vault(SEED_CURVE_VAULT, &t.space)), CURVE.curve_tokens);
    assert_eq!(env.token_balance(&vault(SEED_RESERVE_VAULT, &t.space)), CURVE.reserve_tokens);
    let mint = env.svm.get_account(&grace).unwrap();
    assert_eq!(&mint.data[0..4], &[0, 0, 0, 0], "mint authority is None: the supply can never grow");
    assert_eq!(&mint.data[46..50], &[0, 0, 0, 0], "no freeze authority");
}

#[test]
fn buy_keep_mints_into_the_collection_and_splits_the_waterfall() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 500); // $5
    let buyer = env.user(5);
    let asset = Keypair::new();
    let a = default_buy(&env, &t, Destination::Keep);
    let treasury_sol_before = env.lamports(&env.treasury.pubkey());
    let ixs = buy_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &a, &env.quote.insecure_clone());
    let cu = env.send(&ixs, &buyer, &[&asset]).expect("buy");
    println!("buy CU: {cu}");

    // The Core asset: in the collection (S0-1), owned by the buyer (Keep).
    let acc = env.svm.get_account(&asset.pubkey()).expect("asset exists");
    assert_eq!(acc.owner.to_bytes(), MPL_CORE_ID.to_bytes());
    assert_eq!(acc.data[0], 1, "Key::AssetV1");
    assert_eq!(&acc.data[1..33], buyer.pubkey().to_bytes().as_slice(), "owner = the buyer");
    assert_eq!(acc.data[33], 2, "UpdateAuthority::Collection");
    assert_eq!(&acc.data[34..66], env.collection.to_bytes().as_slice(), "minted into the relics collection");

    // The money: value + 1% fee, the curve, the waterfall, the burn.
    let value = math::usd_cents_to_lamports(500, RATE).unwrap();
    let fee = math::fee_on(value, CURVE.fee_bps);
    assert_eq!(env.lamports(&env.treasury.pubkey()) - treasury_sol_before, fee);
    let grace_out = math::curve_buy_out(CURVE.v_sol0, CURVE.v_tok0, value).unwrap();
    let expect = waterfall(
        grace_out,
        &WaterfallArgs {
            kind: SpaceKindMath::Temple,
            burn_bps: 500,
            tithe_bps: 500,
            charity_bps: 0,
            keeper_bps: 500,
            has_keeper: true,
            stage_bps: 0,
            platform_item: false,
            creator_lifetime_cents: 0,
            usd_cents: 500,
        },
    );
    let grace = grace_pda(&t.space);
    assert_eq!(env.token_balance(&get_associated_token_address(&t.keeper.pubkey(), &grace)), expect.keeper);
    assert_eq!(env.token_balance(&get_associated_token_address(&t.creator.pubkey(), &grace)), expect.creator);
    assert_eq!(env.token_balance(&get_associated_token_address(&env.treasury.pubkey(), &grace)), expect.platform);
    assert_eq!(env.token_balance(&vault(SEED_TITHE_VAULT, &t.space)), expect.tithe);
    assert_eq!(env.mint_supply(&grace), CURVE.supply_raw - expect.burn, "the 5% burn left the supply");
    assert_eq!(env.token_balance(&vault(SEED_CURVE_VAULT, &t.space)), CURVE.curve_tokens - grace_out);

    // The state: curve, Temple Power, the worshipper, the creator band.
    let s: SpaceState = env.state(&t.space);
    assert_eq!((s.v_sol, s.v_tok, s.sol_reserve, s.tokens_sold), (CURVE.v_sol0 + value, CURVE.v_tok0 - grace_out, value, grace_out));
    assert_eq!(s.tp_cents, 500);
    let w: Worshipper = env.state(&worshipper_pda(&t.space, &buyer.pubkey()));
    assert_eq!(w.paid_cents_total, 500);
    let c: Creator = env.state(&creator_pda(&t.creator.pubkey()));
    assert_eq!(c.lifetime_cents, 500);
    let item: Item = env.state(&item_pda(&t.space, 0));
    assert_eq!(item.sold, 1);
}

fn set_item_active_ix(admin: &Pubkey, space: Pubkey, id: u64, active: bool) -> Instruction {
    Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::SetItemActive { active }.data(),
        shrine::accounts::SetItemActive { admin: *admin, config: config_pda(), item: item_pda(&space, id) }.to_account_metas(None),
    )
}

/// The takedown: an item can be taken off sale (stolen art, a claimed name) and put back. It touches nothing else.
#[test]
fn the_admin_takes_an_item_off_sale_and_puts_it_back() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 500);
    let (buyer, admin) = (env.user(9), env.admin.insecure_clone());
    let list = list_item_ix(&t.creator.pubkey(), t.space, 1, ItemKind::Relic, 700, "The Other Relic", "https://godsare.fun/relics/other.json");
    env.send(&[list], &t.creator, &[]).expect("a second item");
    let buy = |env: &mut Env, item_id: u64| {
        let (asset, a) = (Keypair::new(), a_with(&default_buy(env, &t, Destination::Keep), |a| a.item_id = item_id));
        let ixs = buy_ixs(env, &buyer.pubkey(), &asset.pubkey(), &a, &env.quote.insecure_clone());
        env.send(&ixs, &buyer, &[&asset]).map(|_| asset.pubkey())
    };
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
    assert_eq!(&env.svm.get_account(&kept).unwrap().data[1..33], buyer.pubkey().to_bytes().as_slice(), "what was sold stays the buyer's");
    buy(&mut env, 1).expect("the other item is untouched");
    env.send(&[set_item_active_ix(&admin.pubkey(), t.space, 0, true)], &admin, &[]).expect("back on sale");
    buy(&mut env, 0).expect("and it sells again");
}

/// Shares belong to roles, not to people (Arhmagos, 22 Dec): an artist who also keeps the space earns both shares, into
/// the same token account, and someone else's purchase counts in full.
#[test]
fn an_artist_who_is_also_the_keeper_earns_both_shares() {
    let mut env = setup();
    let (artist, buyer, admin) = (env.user(2), env.user(5), env.admin.insecure_clone());
    let id = Keypair::new().pubkey();
    env.send(&[init_space_ix(&admin.pubkey(), id, SpaceKind::Temple, "BOTH", artist.pubkey())], &admin, &[]).expect("init_space");
    let t = Temple { space: space_pda(&id), keeper: artist.insecure_clone(), creator: artist.insecure_clone() };
    env.send(&[list_item_ix(&artist.pubkey(), t.space, 0, ItemKind::Relic, 500, "Own Candle", "https://godsare.fun/relics/candle.json")], &artist, &[])
        .expect("list_item");
    let (asset, a) = (Keypair::new(), default_buy(&env, &t, Destination::Keep));
    let ixs = buy_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &a, &env.quote.insecure_clone());
    env.send(&ixs, &buyer, &[&asset]).expect("buy");

    let grace_out = math::curve_buy_out(CURVE.v_sol0, CURVE.v_tok0, math::usd_cents_to_lamports(500, RATE).unwrap()).unwrap();
    let expect = waterfall(
        grace_out,
        &WaterfallArgs {
            kind: SpaceKindMath::Temple,
            burn_bps: 500,
            tithe_bps: 500,
            charity_bps: 0,
            keeper_bps: 500,
            has_keeper: true,
            stage_bps: 0,
            platform_item: false,
            creator_lifetime_cents: 0,
            usd_cents: 500,
        },
    );
    let grace = grace_pda(&t.space);
    assert!(expect.keeper > 0 && expect.creator > 0);
    assert_eq!(env.token_balance(&get_associated_token_address(&artist.pubkey(), &grace)), expect.keeper + expect.creator);
    assert_eq!(env.token_balance(&get_associated_token_address(&env.treasury.pubkey(), &grace)), expect.platform);
    assert_eq!(env.token_balance(&vault(SEED_TITHE_VAULT, &t.space)), expect.tithe);
    assert_eq!(env.mint_supply(&grace), CURVE.supply_raw - expect.burn);
    assert_eq!(env.state::<SpaceState>(&t.space).tp_cents, 500, "a real sale: it counts for Temple Power");
    assert_eq!(env.state::<Creator>(&creator_pda(&artist.pubkey())).lifetime_cents, 500, "and for the artist's band");
}

#[test]
fn gift_goes_to_the_space_and_relics_cannot_be_offered() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 500);
    let buyer = env.user(5);
    // Gift → the asset's owner is the SPACE, derived on-chain (S0-2).
    let asset = Keypair::new();
    let a = default_buy(&env, &t, Destination::Gift);
    let ixs = buy_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &a, &env.quote.insecure_clone());
    env.send(&ixs, &buyer, &[&asset]).expect("gift");
    let acc = env.svm.get_account(&asset.pubkey()).unwrap();
    assert_eq!(&acc.data[1..33], t.space.to_bytes().as_slice(), "owner = the space PDA");
    // Offer is for offerings only.
    let asset = Keypair::new();
    let a = default_buy(&env, &t, Destination::Offer);
    let ixs = buy_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &a, &env.quote.insecure_clone());
    let err = env.send(&ixs, &buyer, &[&asset]).unwrap_err();
    assert!(err.contains(&code(ShrineError::InvalidDestination)), "{err}");
}

#[test]
fn the_quote_must_be_ours_fresh_and_untampered() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 500);
    let buyer = env.user(5);
    let quote = env.quote.insecure_clone();
    let now = env.now();

    // A quote signed by someone else.
    let asset = Keypair::new();
    let a = default_buy(&env, &t, Destination::Keep);
    let ixs = buy_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &a, &Keypair::new());
    assert!(env.send(&ixs, &buyer, &[&asset]).unwrap_err().contains(&code(ShrineError::QuoteInvalid)));

    // A real quote for $150, but the buy claims $1,500/SOL (pays 10× less SOL).
    let mut ixs = buy_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &a, &quote);
    let n = ixs.len();
    ixs[n - 1] = {
        let mut ix = ixs[n - 1].clone();
        let mut forged = a_with(&a, |b| b.rate = RATE * 10);
        forged.expires = a.expires;
        ix.data = shrine::instruction::Buy {
            item_id: 0,
            destination: Destination::Keep,
            sol_usd_micro: forged.rate,
            quote_expires_at: forged.expires,
            max_lamports: forged.max_lamports,
        }
        .data();
        ix
    };
    assert!(env.send(&ixs, &buyer, &[&asset]).unwrap_err().contains(&code(ShrineError::QuoteInvalid)));

    // Expired, and valid for too long (> 5 min).
    for expires in [now - 1, now + 301] {
        let b = a_with(&a, |b| b.expires = expires);
        let ixs = buy_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &b, &quote);
        assert!(env.send(&ixs, &buyer, &[&asset]).unwrap_err().contains(&code(ShrineError::QuoteExpired)));
    }

    // No ed25519 instruction in front of the buy.
    let mut ixs = buy_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &a, &quote);
    let n = ixs.len();
    ixs.remove(n - 2);
    assert!(env.send(&ixs, &buyer, &[&asset]).unwrap_err().contains(&code(ShrineError::QuoteMissing)));

    // A rate outside $1..$100,000.
    let b = a_with(&a, |b| b.rate = 999_999);
    let ixs = buy_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &b, &quote);
    assert!(env.send(&ixs, &buyer, &[&asset]).unwrap_err().contains(&code(ShrineError::QuoteRateOutOfRange)));

    // And the honest quote still works.
    let ixs = buy_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &a, &quote);
    env.send(&ixs, &buyer, &[&asset]).expect("the honest quote buys");
}

fn a_with(a: &BuyArgs, f: impl FnOnce(&mut BuyArgs)) -> BuyArgs {
    let mut b = BuyArgs { space: a.space, item_id: a.item_id, keeper: a.keeper, creator: a.creator, dest: a.dest, rate: a.rate, expires: a.expires, max_lamports: a.max_lamports };
    f(&mut b);
    b
}

#[test]
fn slippage_and_wrong_recipients_are_refused() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 500);
    let buyer = env.user(5);
    let quote = env.quote.insecure_clone();
    let value = math::usd_cents_to_lamports(500, RATE).unwrap();
    let total = value + math::fee_on(value, CURVE.fee_bps);

    let asset = Keypair::new();
    let a = a_with(&default_buy(&env, &t, Destination::Keep), |b| b.max_lamports = total - 1);
    let ixs = buy_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &a, &quote);
    assert!(env.send(&ixs, &buyer, &[&asset]).unwrap_err().contains(&code(ShrineError::SlippageExceeded)));

    // The creator slot pointed at the buyer's own token account.
    let a = a_with(&default_buy(&env, &t, Destination::Keep), |b| b.max_lamports = total);
    let mut ixs = buy_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &a, &quote);
    let grace = grace_pda(&t.space);
    ixs.insert(0, spl_associated_token_account::instruction::create_associated_token_account_idempotent(
        &buyer.pubkey(), &buyer.pubkey(), &grace, &tok(),
    ));
    let n = ixs.len();
    let m = ixs[n - 1].accounts.len();
    ixs[n - 1].accounts[m - 2].pubkey = get_associated_token_address(&buyer.pubkey(), &grace);
    assert!(env.send(&ixs, &buyer, &[&asset]).unwrap_err().contains(&code(ShrineError::WrongRecipient)));

    // Exactly the total is fine.
    let ixs = buy_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &a, &quote);
    env.send(&ixs, &buyer, &[&asset]).expect("max_lamports = total is enough");
}

#[test]
fn f2_self_purchases_earn_no_power() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 500);
    let quote = env.quote.insecure_clone();
    for who in [t.creator.insecure_clone(), t.keeper.insecure_clone()] {
        let asset = Keypair::new();
        let a = default_buy(&env, &t, Destination::Keep);
        let ixs = buy_ixs(&env, &who.pubkey(), &asset.pubkey(), &a, &quote);
        env.send(&ixs, &who, &[&asset]).expect("a self-purchase still buys the item");
        let w: Worshipper = env.state(&worshipper_pda(&t.space, &who.pubkey()));
        assert_eq!(w.paid_cents_total, 0, "no Blessing base");
    }
    let s: SpaceState = env.state(&t.space);
    assert_eq!((s.tp_cents, s.paid_cents_total), (0, 0), "no Temple Power from self-purchases");
    let c: Creator = env.state(&creator_pda(&t.creator.pubkey()));
    assert_eq!(c.lifetime_cents, 0, "no creator-band progress");
    let item: Item = env.state(&item_pda(&t.space, 0));
    assert_eq!(item.sold, 2);
}

#[test]
fn sell_returns_sol_minus_the_fee_within_slippage() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 10_000); // $100
    let buyer = env.user(5);
    let asset = Keypair::new();
    let a = default_buy(&env, &t, Destination::Keep);
    let ixs = buy_ixs(&env, &buyer.pubkey(), &asset.pubkey(), &a, &env.quote.insecure_clone());
    env.send(&ixs, &buyer, &[&asset]).expect("buy");

    let keeper = t.keeper.insecure_clone();
    let grace = grace_pda(&t.space);
    let held = env.token_balance(&get_associated_token_address(&keeper.pubkey(), &grace));
    assert!(held > 0);
    let s: SpaceState = env.state(&t.space);
    let gross = math::curve_sell_out(s.v_sol, s.v_tok, CURVE.v_tok0, held).unwrap();
    let net = gross - math::fee_on(gross, CURVE.fee_bps);

    let err = env.send(&[sell_ix(&keeper.pubkey(), t.space, env.treasury.pubkey(), held, net + 1)], &keeper, &[]).unwrap_err();
    assert!(err.contains(&code(ShrineError::SlippageExceeded)), "{err}");
    let before = env.lamports(&keeper.pubkey());
    env.send(&[sell_ix(&keeper.pubkey(), t.space, env.treasury.pubkey(), held, net)], &keeper, &[]).expect("sell");
    assert_eq!(env.lamports(&keeper.pubkey()) + 5_000, before + net, "net SOL received (minus the tx fee)");
    let after: SpaceState = env.state(&t.space);
    assert_eq!(after.sol_reserve, s.sol_reserve - gross);
    assert_eq!(after.v_tok, s.v_tok + held);
    assert!(after.v_tok <= CURVE.v_tok0, "F1 holds");
}

#[test]
fn pray_once_a_day_with_the_daily_cap() {
    let mut params = DEFAULT_PARAMS;
    params.daily_effort_cap = 2 * params.effort_per_prayer; // two full prayers per space per day
    let mut env = setup_with(params);
    let t = temple_with_relic(&mut env, 500);
    let users: Vec<Keypair> = (0..3).map(|_| env.user(1)).collect();
    for u in &users {
        env.send(&[pray_ix(&u.pubkey(), t.space)], u, &[]).expect("pray");
    }
    let efforts: Vec<u64> = users.iter().map(|u| env.state::<Worshipper>(&worshipper_pda(&t.space, &u.pubkey())).unvested_effort).collect();
    assert_eq!(efforts, vec![params.effort_per_prayer, params.effort_per_prayer, 0], "the third prayer: lantern + Astral, no Effort");
    let w: Worshipper = env.state(&worshipper_pda(&t.space, &users[2].pubkey()));
    assert_eq!((w.astral_milli, w.prayers), (params.astral_per_prayer_milli, 1));
    let s: SpaceState = env.state(&t.space);
    assert_eq!((s.prayers_total, s.reserve_committed, s.tp_cents), (3, 2 * params.effort_per_prayer, 3 * params.prayer_power_cents));

    // Twice the same day: refused. The next UTC day: allowed again, and the daily budget resets.
    let err = env.send(&[pray_ix(&users[0].pubkey(), t.space)], &users[0], &[]).unwrap_err();
    assert!(err.contains(&code(ShrineError::AlreadyPrayedToday)), "{err}");
    env.set_time(T0 + 86_400);
    env.send(&[pray_ix(&users[2].pubkey(), t.space)], &users[2], &[]).expect("pray the next day");
    let w: Worshipper = env.state(&worshipper_pda(&t.space, &users[2].pubkey()));
    assert_eq!(w.unvested_effort, params.effort_per_prayer);

    // The keeper's own prayer adds no Temple Power.
    let keeper = t.keeper.insecure_clone();
    let tp_before = env.state::<SpaceState>(&t.space).tp_cents;
    env.send(&[pray_ix(&keeper.pubkey(), t.space)], &keeper, &[]).expect("keeper prays");
    assert_eq!(env.state::<SpaceState>(&t.space).tp_cents, tp_before);
}

fn fake_spl_mint(env: &mut Env) -> Pubkey {
    let mint = Keypair::new().pubkey();
    let mut data = vec![0u8; 82];
    data[44] = 6; // decimals
    data[45] = 1; // is_initialized
    env.svm
        .set_account(
            mint,
            solana_account::Account { lamports: 1_461_600, data, owner: tok(), executable: false, rent_epoch: 0 },
        )
        .unwrap();
    mint
}

#[test]
fn open_shrine_is_idempotent_checks_the_mint_and_burns_the_keeper_share() {
    let mut env = setup();
    let visitor = env.user(5);
    let token_mint = fake_spl_mint(&mut env);

    // Not a token mint: refused.
    let not_mint = env.user(1).pubkey();
    let err = env.send(&[open_shrine_ix(&visitor.pubkey(), not_mint)], &visitor, &[]).unwrap_err();
    assert!(err.contains(&code(ShrineError::NotATokenMint)), "{err}");

    // Opened by the first visitor, then a no-op (prepended to a later pray in one tx).
    env.send(&[open_shrine_ix(&visitor.pubkey(), token_mint)], &visitor, &[]).expect("open");
    let space = space_pda(&token_mint);
    env.send(&[open_shrine_ix(&visitor.pubkey(), token_mint), pray_ix(&visitor.pubkey(), space)], &visitor, &[])
        .expect("open again (no-op) + pray");
    let s: SpaceState = env.state(&space);
    assert!(s.opened && s.kind == SpaceKind::Shrine && s.keeper == Pubkey::default() && s.space_id == token_mint);
    assert_eq!(env.mint_supply(&grace_pda(&space)), CURVE.supply_raw, "minted once");

    // A platform offering at the Token Shrine: no keeper → the keeper share burns (v1.11 vector).
    let admin = env.admin.insecure_clone();
    env.send(
        &[list_item_ix(&admin.pubkey(), space, 0, ItemKind::Offering, 1_000, "Candle", "https://godsare.fun/o/candle.json")],
        &admin,
        &[],
    )
    .expect("list");
    let asset = Keypair::new();
    let a = BuyArgs {
        space,
        item_id: 0,
        keeper: Pubkey::default(),
        creator: admin.pubkey(),
        dest: Destination::Offer,
        rate: RATE,
        expires: env.now() + 60,
        max_lamports: 10 * SOL,
    };
    let ixs = buy_ixs(&env, &visitor.pubkey(), &asset.pubkey(), &a, &env.quote.insecure_clone());
    env.send(&ixs, &visitor, &[&asset]).expect("offer at the Token Shrine");
    let value = math::usd_cents_to_lamports(1_000, RATE).unwrap();
    let g = math::curve_buy_out(CURVE.v_sol0, CURVE.v_tok0, value).unwrap();
    let burned = CURVE.supply_raw - env.mint_supply(&grace_pda(&space));
    // Each step floors in order (St1: "floor each share; the platform takes the remainder").
    let expect = waterfall(
        g,
        &WaterfallArgs {
            kind: SpaceKindMath::Shrine,
            burn_bps: 500,
            tithe_bps: 500,
            charity_bps: 0,
            keeper_bps: 500,
            has_keeper: false,
            stage_bps: 0,
            platform_item: true,
            creator_lifetime_cents: 0,
            usd_cents: 1_000,
        },
    );
    assert_eq!(burned, expect.burn, "5% burn + 5% Shrine tithe-burn + the keeper share (no keeper) burn");
    assert_eq!((expect.keeper, expect.tithe, expect.creator), (0, 0, 0));
    assert_eq!(
        env.token_balance(&get_associated_token_address(&env.treasury.pubkey(), &grace_pda(&space))),
        expect.platform,
        "a platform offering: the rest to the treasury"
    );
    let acc = env.svm.get_account(&asset.pubkey()).unwrap();
    assert_eq!(&acc.data[1..33], space.to_bytes().as_slice(), "the offering went into the Shrine");
}

#[test]
fn admin_only_spaces_and_listing_rules() {
    let mut env = setup();
    let stranger = env.user(2);
    let err = env
        .send(&[init_space_ix(&stranger.pubkey(), Keypair::new().pubkey(), SpaceKind::Temple, "X", stranger.pubkey())], &stranger, &[])
        .unwrap_err();
    assert!(err.contains("ConstraintHasOne") || err.contains(&code(ShrineError::Unauthorized)), "{err}");

    let t = temple_with_relic(&mut env, 500);
    let c = t.creator.insecure_clone();
    for (usd, name, uri, e) in [
        (0, "Candle", "https://x.y/a.json", ShrineError::InvalidPrice),
        (100, "   ", "https://x.y/a.json", ShrineError::InvalidName),
        (100, "Candle", "javascript:alert(1)", ShrineError::InvalidUri),
        (100, "Candle", "http://x.y/a.json", ShrineError::InvalidUri),
    ] {
        let err = env.send(&[list_item_ix(&c.pubkey(), t.space, 1, ItemKind::Relic, usd, name, uri)], &c, &[]).unwrap_err();
        assert!(err.contains(&code(e)), "{name}/{uri}: {err}");
    }
}

const TOKEN_2022: Pubkey = anchor_lang::prelude::pubkey!("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");

fn set_raw_account(env: &mut Env, data: Vec<u8>, owner: Pubkey) -> Pubkey {
    let key = Keypair::new().pubkey();
    env.svm
        .set_account(key, solana_account::Account { lamports: 10_000_000, data, owner, executable: false, rent_epoch: 0 })
        .unwrap();
    key
}

#[test]
fn p1_1_a_token_2022_multisig_is_not_a_mint() {
    let mut env = setup();
    let visitor = env.user(5);
    // A 355-byte Token-2022 Multisig whose signer bytes happen to put 1 at offsets 45 and 165.
    let mut data = vec![0u8; 355];
    data[0] = 2; // m
    data[1] = 3; // n
    data[2] = 1; // is_initialized
    data[45] = 1;
    data[165] = 1;
    let fake = set_raw_account(&mut env, data, TOKEN_2022);
    let err = env.send(&[open_shrine_ix(&visitor.pubkey(), fake)], &visitor, &[]).unwrap_err();
    assert!(err.contains(&code(ShrineError::NotATokenMint)), "{err}");
}

#[test]
fn p1_3_a_token_2022_extended_mint_is_accepted() {
    let mut env = setup();
    let visitor = env.user(5);
    // Base Mint (82) + padding to 165 + AccountType::Mint (1) at 165 + one TLV extension (68 bytes) = 234.
    let mut data = vec![0u8; 234];
    data[44] = 6; // decimals
    data[45] = 1; // is_initialized
    data[165] = 1; // AccountType::Mint
    data[166] = 3; // a TLV type (MintCloseAuthority), little-endian u16
    data[168] = 32; // TLV length 32 (u16 LE) + a 32-byte value
    let mint = set_raw_account(&mut env, data, TOKEN_2022);
    env.send(&[open_shrine_ix(&visitor.pubkey(), mint)], &visitor, &[]).expect("a Token-2022 extended mint opens a Shrine");
    assert!(env.state::<SpaceState>(&space_pda(&mint)).opened);
}

#[test]
fn p1_3_a_pre_funded_grace_mint_pda_cannot_block_the_shrine() {
    let mut env = setup();
    let visitor = env.user(5);
    let griefer = env.user(1);
    let token_mint = fake_spl_mint(&mut env);
    let grace = grace_pda(&space_pda(&token_mint));
    // The griefer sends lamports to the future Grace-mint address first (create_account would fail on it).
    let ix = anchor_lang::solana_program::system_instruction::transfer(&griefer.pubkey(), &grace, 1_000_000);
    env.send(&[ix], &griefer, &[]).expect("pre-fund");
    env.send(&[open_shrine_ix(&visitor.pubkey(), token_mint)], &visitor, &[]).expect("open_shrine still succeeds (allocate + assign path)");
    assert_eq!(env.mint_supply(&grace), CURVE.supply_raw);
}

#[test]
fn p1_4_list_item_refuses_control_characters() {
    let mut env = setup();
    let t = temple_with_relic(&mut env, 500);
    let c = t.creator.insecure_clone();
    for (name, uri, e) in [
        ("Candle\u{0}", "https://x.y/a.json", ShrineError::InvalidName),
        ("Candle", "https://x.y/\u{1b}a.json", ShrineError::InvalidUri),
    ] {
        let err = env.send(&[list_item_ix(&c.pubkey(), t.space, 1, ItemKind::Relic, 100, name, uri)], &c, &[]).unwrap_err();
        assert!(err.contains(&code(e)), "{name:?}/{uri:?}: {err}");
    }
}

mod memorial;
