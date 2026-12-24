//! Post-deploy smoke of the money path over RPC, on the REAL runtime (a 4.5 test validator in the
//! rehearsal, devnet when explicitly asked). It exercises the SBPF v3 binary, which LiteSVM 0.10 can't
//! load. The LiteSVM suite covers the logic on a v0 build of the same source.
//!   cargo run --release --example devnet_smoke -- <rpc_url> <admin_keypair> <quote_signer_keypair> <token_mint>
//! Prints PASS/FAIL per check and exits 1 on any failure. Never prints a secret key.
//!
//! Since freeze v1.16 a purchase pays everyone in SOL: it asserts every party's lamports, that no coin is touched, the Gift / Offer
//! destinations, a purchase in a Token Shrine (We are its keeper), and `update_config`.
//! `sell` needs coins that somebody holds: name a space with SMOKE_SELL_SPACE and it sells 1% of the admin's coins there.
//! Since freeze v1.17 the circle: "Keep" is refused, an offering brings Grace, and Grace brings a piece for the Altar.
//! Since 20 Dec 2026 also a memorial: the free candle, the escrow, an early release refused, a refund, voiding.
use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::instruction::{AccountMeta, Instruction},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    anchor_spl::associated_token::{get_associated_token_address, spl_associated_token_account},
    shrine::{
        error::ShrineError,
        math,
        quote::quote_message,
        state::*,
        INSTRUCTIONS_SYSVAR_ID, MPL_CORE_ID, SEED_AUTHORITY, SEED_CONFIG, SEED_CREATOR, SEED_CURVE_VAULT, SEED_GRACE,
        SEED_ALTAR_PIECE, SEED_ITEM, SEED_PULL, SEED_PURSE, SEED_RESERVE_VAULT, SEED_SPACE, SEED_TITHE_VAULT, SEED_WORSHIPPER,
    },
    solana_commitment_config::CommitmentConfig,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_rpc_client::rpc_client::RpcClient,
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
    std::{process::exit, str::FromStr},
};

const RATE: u64 = 150_000_000; // a fixed $150/SOL quote for the smoke (signed by the real quote key)
const COMPUTE_BUDGET: Pubkey = anchor_lang::prelude::pubkey!("ComputeBudget111111111111111111111111111111");
const CLOCK_SYSVAR: Pubkey = anchor_lang::prelude::pubkey!("SysvarC1ock11111111111111111111111111111111");

fn fail(msg: &str) -> ! {
    println!("FAIL  {msg}");
    exit(1)
}
fn check(name: &str, ok: bool, detail: &str) {
    if !ok {
        fail(&format!("{name}  ({detail})"));
    }
    println!("PASS  {name}{}", if detail.is_empty() { String::new() } else { format!("  ({detail})") });
}
fn read_keypair(path: &str) -> Keypair {
    let text = std::fs::read_to_string(path).unwrap_or_else(|_| fail(&format!("cannot read {path}")));
    let bytes: Vec<u8> = text
        .trim()
        .trim_matches(|c| c == '[' || c == ']')
        .split(',')
        .map(|s| s.trim().parse::<u8>().unwrap_or_else(|_| fail("keypair file is not a JSON byte array")))
        .collect();
    Keypair::try_from(bytes.as_slice()).unwrap_or_else(|_| fail("bad keypair length"))
}
fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &shrine::ID).0
}
fn sys() -> Pubkey {
    anchor_lang::system_program::ID
}
fn tok() -> Pubkey {
    anchor_spl::token::ID
}
fn cu_limit(units: u32) -> Instruction {
    let mut data = vec![2u8];
    data.extend_from_slice(&units.to_le_bytes());
    Instruction::new_with_bytes(COMPUTE_BUDGET, &data, vec![])
}

struct Ctx {
    rpc: RpcClient,
}
impl Ctx {
    fn send(&self, ixs: &[Instruction], signers: &[&Keypair], what: &str) -> String {
        let bh = self.rpc.get_latest_blockhash().unwrap_or_else(|e| fail(&format!("blockhash: {e}")));
        let msg = Message::new_with_blockhash(ixs, Some(&signers[0].pubkey()), &bh);
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap_or_else(|e| fail(&format!("sign: {e}")));
        match self.rpc.send_and_confirm_transaction(&tx) {
            Ok(sig) => sig.to_string(),
            Err(e) => fail(&format!("{what}: {e}")),
        }
    }
    fn expect_err(&self, ixs: &[Instruction], signers: &[&Keypair]) -> String {
        let bh = self.rpc.get_latest_blockhash().unwrap();
        let msg = Message::new_with_blockhash(ixs, Some(&signers[0].pubkey()), &bh);
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap();
        match self.rpc.send_and_confirm_transaction(&tx) {
            Ok(_) => fail("a transaction that must fail succeeded"),
            Err(e) => format!("{e:?}"),
        }
    }
    fn state<T: AccountDeserialize>(&self, key: &Pubkey) -> T {
        let acc = self.rpc.get_account(key).unwrap_or_else(|_| fail(&format!("missing account {key}")));
        T::try_deserialize(&mut acc.data.as_slice()).unwrap_or_else(|_| fail(&format!("cannot decode {key}")))
    }
    fn token_balance(&self, key: &Pubkey) -> u64 {
        self.rpc.get_account(key).map(|a| u64::from_le_bytes(a.data[64..72].try_into().unwrap())).unwrap_or(0)
    }
    fn supply(&self, mint: &Pubkey) -> u64 {
        let a = self.rpc.get_account(mint).unwrap_or_else(|_| fail("mint missing"));
        u64::from_le_bytes(a.data[36..44].try_into().unwrap())
    }
    fn now(&self) -> i64 {
        let c = self.rpc.get_account(&CLOCK_SYSVAR).unwrap_or_else(|_| fail("clock sysvar"));
        i64::from_le_bytes(c.data[32..40].try_into().unwrap())
    }
    fn fund(&self, from: &Keypair, to: &Pubkey, lamports: u64) {
        let ix = anchor_lang::solana_program::system_instruction::transfer(&from.pubkey(), to, lamports);
        self.send(&[ix], &[from], "fund");
    }
}

struct Spaces {
    config_key: Pubkey,
    config: Config,
}

fn list_item_ix(creator: &Pubkey, space: Pubkey, item_id: u64, kind: ItemKind, usd_cents: u64, name: &str) -> Instruction {
    Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::ListItem {
            kind,
            usd_cents,
            name: name.into(),
            uri: "https://godsare.fun/relics/smoke.json".into(),
        }
        .data(),
        shrine::accounts::ListItem {
            creator: *creator,
            space_state: space,
            item: pda(&[SEED_ITEM, space.as_ref(), &item_id.to_le_bytes()]),
            creator_stats: pda(&[SEED_CREATOR, creator.as_ref()]),
            system_program: sys(),
        }
        .to_account_metas(None),
    )
}

/// [CU budget] + [the Ed25519 quote] + [purchase].
#[allow(clippy::too_many_arguments)]
fn purchase_ixs(
    s: &Spaces, quote: &Keypair, buyer: &Pubkey, asset: &Pubkey, space: Pubkey, item_id: u64, artist: Pubkey, keeper: Option<Pubkey>,
    dest: Destination, expires: i64, max_lamports: u64,
) -> Vec<Instruction> {
    let msg = quote_message(RATE, expires);
    let sig: [u8; 64] = quote.sign_message(&msg).as_ref().try_into().unwrap();
    vec![
        cu_limit(200_000),
        solana_ed25519_program::new_ed25519_instruction_with_signature(&msg, &sig, &quote.pubkey().to_bytes()),
        Instruction::new_with_bytes(
            shrine::ID,
            &shrine::instruction::Purchase { item_id, destination: dest, sol_usd_micro: RATE, quote_expires_at: expires, max_lamports }.data(),
            shrine::accounts::Purchase {
                buyer: *buyer, config: s.config_key, space_state: space, item: pda(&[SEED_ITEM, space.as_ref(), &item_id.to_le_bytes()]),
                worshipper: pda(&[SEED_WORSHIPPER, space.as_ref(), buyer.as_ref()]), artist, keeper, treasury: s.config.treasury,
                asset: *asset,
                collection: s.config.collection, authority: pda(&[SEED_AUTHORITY]), instructions: INSTRUCTIONS_SYSVAR_ID,
                system_program: sys(), mpl_core_program: MPL_CORE_ID,
            }
            .to_account_metas(None),
        ),
    ]
}

fn asset_owner_and_collection(ctx: &Ctx, asset: &Pubkey) -> (Pubkey, bool) {
    let acc = ctx.rpc.get_account(asset).unwrap_or_else(|_| fail("asset missing"));
    let owner = Pubkey::new_from_array(acc.data[1..33].try_into().unwrap());
    (owner, acc.owner.to_bytes() == MPL_CORE_ID.to_bytes() && acc.data[33] == 2)
}

/// 11. A memorial (freeze v1.15) on the real runtime: everything except waiting. It ends voided, so a smoke
/// never leaves an open memorial behind.
fn memorial_smoke(ctx: &Ctx, config_key: &Pubkey, config: &Config, admin: &Keypair, quote: &Keypair, buyer: &Keypair) {
    let has = |e: &str, want: ShrineError| e.contains(&format!("{:#x}", u32::from(want))) || e.contains(&u32::from(want).to_string());
    let goods_key = pda(&[shrine::SEED_MEMORIAL_CONFIG]);
    let goods_acc = ctx.rpc.get_account_with_commitment(&goods_key, CommitmentConfig::confirmed()).unwrap_or_else(|e| fail(&format!("goods: {e}")));
    if goods_acc.value.is_none() {
        // The real goods, as in the Temples. A smoke never changes goods that exist.
        let good = |name: &str, usd_cents: u64, file: &str| MemorialGood { usd_cents, name: name.into(), uri: format!("https://godsare.fun/relics/memorial/{{id}}/{file}.json") };
        let ix = Instruction::new_with_bytes(
            shrine::ID,
            &shrine::instruction::SetMemorialGoods { candle: good("Vigil Wax Candle", 100, "vigil-candle"), incense: good("Cedar & Lotus Incense", 300, "lotus-incense") }.data(),
            shrine::accounts::SetMemorialGoods { admin: admin.pubkey(), config: *config_key, memorial_config: goods_key, system_program: sys() }.to_account_metas(None),
        );
        ctx.send(&[ix], &[admin], "set_memorial_goods");
    }
    let goods: MemorialConfig = ctx.state(&goods_key);
    let id = Keypair::new().pubkey();
    let memorial = pda(&[shrine::SEED_MEMORIAL, id.as_ref()]);
    let escrow = pda(&[shrine::SEED_MEMORIAL_ESCROW, memorial.as_ref()]);
    let ix = Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::OpenMemorial { memorial_id: id, mode: MemorialMode::Event, record_hash: [0; 32], keeper: buyer.pubkey(), keeper_bps: 4_750 }.data(),
        shrine::accounts::OpenMemorial { admin: admin.pubkey(), config: *config_key, memorial, escrow, system_program: sys() }.to_account_metas(None),
    );
    ctx.send(&[ix], &[admin], "open_memorial");
    let held = || ctx.rpc.get_balance(&escrow).unwrap_or_else(|e| fail(&format!("escrow: {e}")));
    check("memorial open, on sale, its own base in the escrow", ctx.state::<Memorial>(&memorial).sales_open && held() == shrine::MEMORIAL_ESCROW_BASE, &memorial.to_string());

    let light = Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::LightCandle {}.data(),
        shrine::accounts::LightCandle {
            payer: buyer.pubkey(), wallet: buyer.pubkey(), memorial, vigil: pda(&[shrine::SEED_VIGIL, memorial.as_ref(), buyer.pubkey().as_ref()]), system_program: sys(),
        }
        .to_account_metas(None),
    );
    ctx.send(&[light.clone()], &[buyer], "light_candle");
    let e = ctx.expect_err(&[light], &[buyer]);
    check("the free candle: once a day", ctx.state::<Memorial>(&memorial).candles_free == 1 && has(&e, ShrineError::AlreadyLitToday), "");

    let offer = |asset: &Pubkey| {
        let expires = ctx.now() + 120;
        let msg = quote_message(RATE, expires);
        let sig: [u8; 64] = quote.sign_message(&msg).as_ref().try_into().unwrap();
        vec![
            cu_limit(200_000),
            solana_ed25519_program::new_ed25519_instruction_with_signature(&msg, &sig, &quote.pubkey().to_bytes()),
            Instruction::new_with_bytes(
                shrine::ID,
                &shrine::instruction::OfferAtMemorial { kind: MemorialOffering::Candle, sol_usd_micro: RATE, quote_expires_at: expires, max_lamports: u64::MAX }.data(),
                shrine::accounts::OfferAtMemorial {
                    buyer: buyer.pubkey(), config: *config_key, memorial_config: goods_key, memorial, escrow,
                    receipt: pda(&[shrine::SEED_MEMORIAL_RECEIPT, asset.as_ref()]), asset: *asset, collection: config.collection,
                    authority: pda(&[SEED_AUTHORITY]), instructions: INSTRUCTIONS_SYSVAR_ID, system_program: sys(), mpl_core_program: MPL_CORE_ID,
                }
                .to_account_metas(None),
            ),
        ]
    };
    let asset = Keypair::new();
    ctx.send(&offer(&asset.pubkey()), &[buyer, &asset], "offer_at_memorial");
    let price = math::usd_cents_to_lamports(goods.candle.usd_cents, RATE).unwrap();
    let (owner, in_collection) = asset_owner_and_collection(ctx, &asset.pubkey());
    let receipt = pda(&[shrine::SEED_MEMORIAL_RECEIPT, asset.pubkey().as_ref()]);
    let r: MemorialReceipt = ctx.state(&receipt);
    check(
        "offering: the exact price in escrow, the NFT owned by the giver, 7 days on a new memorial's receipt",
        held() == shrine::MEMORIAL_ESCROW_BASE + price && in_collection && owner == buyer.pubkey() && r.lamports == price && r.release_from == ctx.state::<Memorial>(&memorial).opened_at + 7 * 86_400,
        &format!("{price} lamports"),
    );

    let release = Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::ReleaseOffering {}.data(),
        shrine::accounts::ReleaseOffering { config: *config_key, memorial, escrow, receipt, buyer: buyer.pubkey(), treasury: config.treasury }.to_account_metas(None),
    );
    let e = ctx.expect_err(&[release], &[admin]);
    check("no release before its time, not even by the admin", has(&e, ShrineError::ReleaseTooEarly), "");
    let claim = Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::ClaimKeeperShare {}.data(),
        shrine::accounts::ClaimKeeperShare { keeper: buyer.pubkey(), memorial, escrow }.to_account_metas(None),
    );
    let e = ctx.expect_err(&[claim], &[buyer]);
    check("nothing for the keeper before a release", has(&e, ShrineError::NothingToClaim), "");

    let refund = Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::RefundOffering {}.data(),
        shrine::accounts::RefundOffering {
            buyer: buyer.pubkey(), config: *config_key, memorial, escrow, receipt, asset: asset.pubkey(), collection: config.collection, system_program: sys(), mpl_core_program: MPL_CORE_ID,
        }
        .to_account_metas(None),
    );
    let e = ctx.expect_err(&[refund.clone()], &[buyer]);
    check("a sale is final while the memorial is open", has(&e, ShrineError::RefundOnlyWhenClosed), "");

    let ix = Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::VoidMemorial { reason: VoidReason::Other }.data(),
        shrine::accounts::ManageMemorial { admin: admin.pubkey(), config: *config_key, memorial }.to_account_metas(None),
    );
    ctx.send(&[ix], &[admin], "void_memorial");
    let late = Keypair::new();
    let e = ctx.expect_err(&offer(&late.pubkey()), &[buyer, &late]);
    check("voided: no more offerings", has(&e, ShrineError::MemorialIsVoided), "");

    let before = ctx.rpc.get_balance(&buyer.pubkey()).unwrap();
    ctx.send(&[refund], &[buyer], "refund_offering");
    let back = ctx.rpc.get_balance(&buyer.pubkey()).unwrap() - before;
    let left = ctx.rpc.get_account(&asset.pubkey()).map(|a| a.data.len()).unwrap_or(0);
    let m: Memorial = ctx.state(&memorial);
    check("refund after the closing: the exact price left the escrow for the buyer, the NFT is burned", held() == shrine::MEMORIAL_ESCROW_BASE && back >= price && left <= 1 && m.held_lamports == 0 && m.offerings_held == 0, &format!("{back} lamports back"));

    // Why release_offering never insists on paying the receipt's rent to the buyer: LiteSVM doesn't enforce this rule.
    let tiny = anchor_lang::solana_program::system_instruction::transfer(&buyer.pubkey(), &Keypair::new().pubkey(), 1_000);
    let e = ctx.expect_err(&[tiny], &[buyer]);
    check("the network refuses to leave an empty wallet under its rent minimum", e.contains("InsufficientFundsForRent"), "");
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    if a.len() != 5 {
        fail("usage: devnet_smoke <rpc_url> <admin_keypair> <quote_signer_keypair> <token_mint>");
    }
    let localnet_ok = std::env::var("SHRINE_ALLOW_LOCALNET").as_deref() == Ok("1") && a[1] == "http://127.0.0.1:8899";
    if !a[1].contains("devnet") && !localnet_ok {
        fail(&format!("refusing a non-devnet RPC URL: {}", a[1]));
    }
    let ctx = Ctx { rpc: RpcClient::new_with_commitment(a[1].clone(), CommitmentConfig::confirmed()) };
    let admin = read_keypair(&a[2]);
    let quote = read_keypair(&a[3]);
    let token_mint = Pubkey::from_str(&a[4]).unwrap_or_else(|_| fail("bad token mint"));

    let config_key = pda(&[SEED_CONFIG]);
    let config: Config = ctx.state(&config_key);
    check("config readable; quote key matches", config.quote_signer == quote.pubkey(), &config.quote_signer.to_string());
    let s = Spaces { config_key, config: config.clone() };
    let treasury = config.treasury;

    // Actors: a creator and a buyer, funded by the admin (small amounts; devnet-safe).
    let creator = Keypair::new();
    let buyer = Keypair::new();
    ctx.fund(&admin, &creator.pubkey(), 50_000_000);
    ctx.fund(&admin, &buyer.pubkey(), 300_000_000);

    // 1. A Temple (admin-only), keeper = the admin.
    let space_id = Keypair::new().pubkey();
    let space = pda(&[SEED_SPACE, space_id.as_ref()]);
    let grace = pda(&[SEED_GRACE, space.as_ref()]);
    let vault = |seed: &[u8]| pda(&[seed, space.as_ref()]);
    let ix = Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::InitSpace { space_id, kind: SpaceKind::Temple, symbol: "SMOKE".into(), keeper: admin.pubkey() }.data(),
        shrine::accounts::CreateSpace {
            admin: admin.pubkey(),
            config: config_key,
            space_state: space,
            grace_mint: grace,
            curve_vault: vault(SEED_CURVE_VAULT),
            reserve_vault: vault(SEED_RESERVE_VAULT),
            tithe_vault: vault(SEED_TITHE_VAULT),
            token_program: tok(),
            system_program: sys(),
        }
        .to_account_metas(None),
    );
    ctx.send(&[ix], &[&admin], "init_space");
    // The space's own curve decides everything below; the copy in Config is from the first init and not used.
    let curve = ctx.state::<SpaceState>(&space).curve;
    check("Temple opened on today's curve, supply locked into curve + reserve", curve == shrine::CURVE && ctx.token_balance(&vault(SEED_CURVE_VAULT)) == curve.curve_tokens, &space.to_string());

    // 2. A $1 relic listed by the creator.
    ctx.send(&[list_item_ix(&creator.pubkey(), space, 0, ItemKind::Relic, 100, "Smoke Candle")], &[&creator], "list_item");
    check("relic listed", ctx.state::<Item>(&pda(&[SEED_ITEM, space.as_ref(), &0u64.to_le_bytes()])).usd_cents == 100, "");

    // 3. A purchase (Gift): every party's lamports, the NFT in the collection, and the coin left alone.
    let value = math::usd_cents_to_lamports(100, RATE).unwrap();
    let sol = |k: &Pubkey| ctx.rpc.get_balance(k).unwrap();
    let (asset, expires, split) = (Keypair::new(), ctx.now() + 120, math::split_price(value, 2));
    let (c0, a0, t0) = (sol(&creator.pubkey()), sol(&admin.pubkey()), sol(&treasury));
    let ixs = purchase_ixs(&s, &quote, &buyer.pubkey(), &asset.pubkey(), space, 0, creator.pubkey(), Some(admin.pubkey()), Destination::Gift, expires, value);
    let sig = ctx.send(&ixs, &[&buyer, &asset], "purchase");
    let (owner, in_collection) = asset_owner_and_collection(&ctx, &asset.pubkey());
    check("Gift: the relic is in the collection, owned by the Temple PDA", in_collection && owner == space, &sig);
    let one_wallet = treasury == admin.pubkey(); // the keeper of this Temple is the admin
    let st: SpaceState = ctx.state(&space);
    check(
        "the artist, the keeper and We are paid in SOL at once, to the lamport",
        sol(&creator.pubkey()) - c0 == split.each
            && sol(&admin.pubkey()) - a0 == split.each + if one_wallet { split.us } else { 0 }
            && (one_wallet || sol(&treasury) - t0 == split.us),
        &format!("{value} lamports: artist {} keeper {} We {}", split.each, split.each, split.us),
    );
    check(
        "the Temple's coin is not touched",
        st.sol_reserve == 0 && st.tokens_sold == 0 && ctx.token_balance(&vault(SEED_TITHE_VAULT)) == 0 && ctx.supply(&grace) == curve.supply_raw,
        "",
    );
    check("Temple Power updated", st.tp_cents == 100 && st.paid_cents_total == 100, "");

    // 4. A forged quote is refused on the real runtime too.
    let asset2 = Keypair::new();
    let mut forged = purchase_ixs(&s, &quote, &buyer.pubkey(), &asset2.pubkey(), space, 0, creator.pubkey(), Some(admin.pubkey()), Destination::Gift, expires, value);
    let n = forged.len();
    forged[n - 1].data = shrine::instruction::Purchase { item_id: 0, destination: Destination::Gift, sol_usd_micro: RATE * 10, quote_expires_at: expires, max_lamports: value }.data();
    let err = ctx.expect_err(&forged, &[&buyer, &asset2]);
    check("a forged SOL/USD rate is refused (QuoteInvalid 6012)", err.contains("0x177c") || err.contains("6012"), "");

    // 5. Nothing is bought for the Altar with SOL (freeze v1.17).
    let asset3 = Keypair::new();
    let ixs = purchase_ixs(&s, &quote, &buyer.pubkey(), &asset3.pubkey(), space, 0, creator.pubkey(), Some(admin.pubkey()), Destination::Keep, ctx.now() + 120, value);
    let err = ctx.expect_err(&ixs, &[&buyer, &asset3]);
    check("Keep is refused (InvalidDestination 6010)", err.contains("0x177a") || err.contains("6010"), "");

    // 5b. The circle: the $1 above brought 10,000 Grace, which is exactly one piece of the same maker.
    let (piece, pull) = (pda(&[SEED_ALTAR_PIECE, space.as_ref(), &1u64.to_le_bytes()]), pda(&[SEED_PULL, space.as_ref(), creator.pubkey().as_ref()]));
    let purse = pda(&[SEED_PURSE, space.as_ref(), buyer.pubkey().as_ref()]);
    let list = Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::ListAltarPiece { cost: shrine::MIN_ALTAR_COST, limit: 5, name: "Smoke Owl".into(), uri: "https://godsare.fun/relics/smoke.json".into() }.data(),
        shrine::accounts::ListAltarPiece {
            maker: creator.pubkey(), space_state: space, offering: pda(&[SEED_ITEM, space.as_ref(), &0u64.to_le_bytes()]), piece, pull, system_program: sys(),
        }
        .to_account_metas(None),
    );
    ctx.send(&[list], &[&creator], "list_altar_piece");
    let take = |asset: &Pubkey| Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::TakeForAltar {}.data(),
        shrine::accounts::TakeForAltar {
            visitor: buyer.pubkey(), config: config_key, worshipper: pda(&[SEED_WORSHIPPER, space.as_ref(), buyer.pubkey().as_ref()]), purse, piece, pull,
            asset: *asset, collection: config.collection, authority: pda(&[SEED_AUTHORITY]), system_program: sys(), mpl_core_program: MPL_CORE_ID,
        }
        .to_account_metas(None),
    );
    let asset4 = Keypair::new();
    let (c0, a0, t0) = (sol(&creator.pubkey()), sol(&admin.pubkey()), sol(&treasury));
    let sig = ctx.send(&[take(&asset4.pubkey())], &[&buyer, &asset4], "take_for_altar");
    let (owner, in_collection) = asset_owner_and_collection(&ctx, &asset4.pubkey());
    check("the piece is in the collection, owned by the visitor", in_collection && owner == buyer.pubkey(), &sig);
    check("nobody was paid for it", (sol(&creator.pubkey()), sol(&admin.pubkey()), sol(&treasury)) == (c0, a0, t0), "");
    let (p, w, g) = (ctx.state::<Purse>(&purse), ctx.state::<Pull>(&pull), ctx.state::<AltarPiece>(&piece));
    check("10,000 Grace spent, and the maker's piece counts as wanted", (p.spent_paid, p.spent_prayer, w.paid, w.prayed, g.taken) == (10_000, 0, 10_000, 0, 1), "");
    let asset5 = Keypair::new();
    let err = ctx.expect_err(&[take(&asset5.pubkey())], &[&buyer, &asset5]);
    check("the same Grace doesn't work twice (NotEnoughGrace 6035)", err.contains("0x1793") || err.contains("6035"), "");

    // 6. Pray.
    let wk = pda(&[SEED_WORSHIPPER, space.as_ref(), buyer.pubkey().as_ref()]);
    let ix = Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::Pray {}.data(),
        shrine::accounts::Pray { wallet: buyer.pubkey(), space_state: space, worshipper: wk, system_program: sys() }.to_account_metas(None),
    );
    ctx.send(&[ix], &[&buyer], "pray");
    let ws: Worshipper = ctx.state(&wk);
    check("pray: Effort promised + Astral", ws.unvested_effort == config.params.effort_per_prayer && ws.astral_milli == config.params.astral_per_prayer_milli, "");

    // 7. Sell. Nothing hands out coins, so only coins from before v1.16 can be sold.
    match std::env::var("SMOKE_SELL_SPACE").ok().map(|k| Pubkey::from_str(&k).unwrap_or_else(|_| fail("SMOKE_SELL_SPACE is not an address"))) {
        None => println!("NOTE  sell not tried: SMOKE_SELL_SPACE names no space where the admin holds coins"),
        Some(space) => {
            let mint = pda(&[SEED_GRACE, space.as_ref()]);
            let (mine, st) = (get_associated_token_address(&admin.pubkey(), &mint), ctx.state::<SpaceState>(&space));
            let part = ctx.token_balance(&mine) / 100;
            let gross = math::curve_sell_out(st.v_sol, st.v_tok, st.curve.v_tok0, part).unwrap_or_else(|e| fail(&format!("sell: {e:?}")));
            let net = gross - math::fee_on(gross, st.curve.fee_bps);
            let (a0, l0) = (ctx.rpc.get_balance(&admin.pubkey()).unwrap(), ctx.rpc.get_balance(&space).unwrap());
            let ix = Instruction::new_with_bytes(
                shrine::ID,
                &shrine::instruction::Sell { grace_in: part, min_lamports: net }.data(),
                shrine::accounts::Sell {
                    seller: admin.pubkey(), space_state: space, grace_mint: mint, curve_vault: pda(&[SEED_CURVE_VAULT, space.as_ref()]),
                    seller_grace: mine, token_program: tok(), system_program: sys(),
                }
                .to_account_metas(None),
            );
            ctx.send(&[ix], &[&admin], "sell");
            let left: SpaceState = ctx.state(&space);
            check(
                "sell paid SOL back, and the 1% stays in the curve",
                ctx.rpc.get_balance(&admin.pubkey()).unwrap() + 5_000 == a0 + net && l0 - ctx.rpc.get_balance(&space).unwrap() == net
                    && st.v_sol - left.v_sol == net && st.sol_reserve - left.sol_reserve == net,
                &format!("net {net} lamports"),
            );
        }
    }

    // 8. A Token Shrine: opens on first use (idempotent) + pray in one tx.
    let tspace = pda(&[SEED_SPACE, token_mint.as_ref()]);
    let tgrace = pda(&[SEED_GRACE, tspace.as_ref()]);
    let open = Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::OpenShrine {}.data(),
        shrine::accounts::OpenShrine {
            payer: buyer.pubkey(),
            config: config_key,
            token_mint,
            space_state: tspace,
            grace_mint: tgrace,
            curve_vault: pda(&[SEED_CURVE_VAULT, tspace.as_ref()]),
            reserve_vault: pda(&[SEED_RESERVE_VAULT, tspace.as_ref()]),
            tithe_vault: pda(&[SEED_TITHE_VAULT, tspace.as_ref()]),
            token_program: tok(),
            system_program: sys(),
        }
        .to_account_metas(None),
    );
    let pray_t = Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::Pray {}.data(),
        shrine::accounts::Pray {
            wallet: buyer.pubkey(),
            space_state: tspace,
            worshipper: pda(&[SEED_WORSHIPPER, tspace.as_ref(), buyer.pubkey().as_ref()]),
            system_program: sys(),
        }
        .to_account_metas(None),
    );
    ctx.send(&[open.clone()], &[&buyer], "open_shrine");
    ctx.send(&[open, pray_t], &[&buyer], "open_shrine (no-op) + pray");
    let ts: SpaceState = ctx.state(&tspace);
    check("Token Shrine open (idempotent), no keeper, prayed", ts.opened && ts.kind == SpaceKind::Shrine && ts.keeper == Pubkey::default() && ts.prayers_total >= 1, &tspace.to_string());

    // 9. A purchase in a Token Shrine (Offer). It is Our own offering and We look after the Shrine: the whole price is Ours.
    let item_id = ts.next_item_id;
    ctx.send(&[list_item_ix(&admin.pubkey(), tspace, item_id, ItemKind::Offering, 100, "Smoke Incense")], &[&admin], "list_item (Token Shrine)");
    let (supply, before, l0, t0) = (ctx.supply(&tgrace), ctx.state::<SpaceState>(&tspace), sol(&tspace), sol(&treasury));
    let asset4 = Keypair::new();
    let ixs = purchase_ixs(&s, &quote, &buyer.pubkey(), &asset4.pubkey(), tspace, item_id, admin.pubkey(), None, Destination::Offer, ctx.now() + 120, value);
    ctx.send(&ixs, &[&buyer, &asset4], "purchase (Offer at the Token Shrine)");
    let (owner, in_collection) = asset_owner_and_collection(&ctx, &asset4.pubkey());
    check("Offer: the offering is in the collection, owned by the Token Shrine PDA", in_collection && owner == tspace, "");
    let after: SpaceState = ctx.state(&tspace);
    check(
        "a Token Shrine's coin is not touched, the whole price is paid out",
        sol(&treasury) - t0 == value && sol(&tspace) == l0 && ctx.supply(&tgrace) == supply
            && (after.tokens_sold, after.sol_reserve, after.v_sol) == (before.tokens_sold, before.sol_reserve, before.v_sol) && after.tp_cents == before.tp_cents + 100,
        &format!("{value} lamports"),
    );

    // 10. update_config (G3 §6.3-2): an admin no-op rewrite, verified.
    let ix = Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::UpdateConfig { treasury: config.treasury, quote_signer: config.quote_signer, params: config.params }.data(),
        shrine::accounts::UpdateConfig { admin: admin.pubkey(), config: config_key }.to_account_metas(None),
    );
    ctx.send(&[ix], &[&admin], "update_config");
    let c2: Config = ctx.state(&config_key);
    check(
        "update_config (no-op) keeps the config intact",
        c2.treasury == config.treasury && c2.quote_signer == config.quote_signer && c2.params == config.params && c2.curve == config.curve && c2.collection == config.collection,
        "",
    );
    memorial_smoke(&ctx, &config_key, &config, &admin, &quote, &buyer);
    println!("DONE  smoke passed on {}", a[1]);
}
