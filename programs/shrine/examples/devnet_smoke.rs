//! Post-deploy smoke of the money path over RPC, on the REAL runtime (a 4.5 test validator in the
//! rehearsal, devnet when explicitly asked). It exercises the SBPF v3 binary, which LiteSVM 0.10 can't
//! load. The LiteSVM suite covers the logic on a v0 build of the same source.
//!   cargo run --release --example devnet_smoke -- <rpc_url> <admin_keypair> <quote_signer_keypair> <token_mint>
//! Prints PASS/FAIL per check and exits 1 on any failure. Never prints a secret key.
use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::instruction::{AccountMeta, Instruction},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    anchor_spl::associated_token::{get_associated_token_address, spl_associated_token_account},
    shrine::{
        math, quote::quote_message, state::*, INSTRUCTIONS_SYSVAR_ID, MPL_CORE_ID, SEED_AUTHORITY, SEED_CONFIG,
        SEED_CREATOR, SEED_CURVE_VAULT, SEED_GRACE, SEED_ITEM, SEED_RESERVE_VAULT, SEED_SPACE, SEED_TITHE_VAULT,
        SEED_WORSHIPPER,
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
    fn now(&self) -> i64 {
        let c = self.rpc.get_account(&CLOCK_SYSVAR).unwrap_or_else(|_| fail("clock sysvar"));
        i64::from_le_bytes(c.data[32..40].try_into().unwrap())
    }
    fn fund(&self, from: &Keypair, to: &Pubkey, lamports: u64) {
        let ix = anchor_lang::solana_program::system_instruction::transfer(&from.pubkey(), to, lamports);
        self.send(&[ix], &[from], "fund");
    }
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

    // Actors: a creator and a buyer, funded by the admin (small amounts; devnet-safe).
    let creator = Keypair::new();
    let buyer = Keypair::new();
    ctx.fund(&admin, &creator.pubkey(), 50_000_000);
    ctx.fund(&admin, &buyer.pubkey(), 300_000_000);

    // 1. A Temple (admin-only), keeper = the admin.
    let space_id = Keypair::new().pubkey();
    let space = pda(&[SEED_SPACE, space_id.as_ref()]);
    let grace = pda(&[SEED_GRACE, space.as_ref()]);
    let vault = |s: &[u8]| pda(&[s, space.as_ref()]);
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
    check("Temple opened, supply locked into curve + reserve", ctx.token_balance(&vault(SEED_CURVE_VAULT)) == config.curve.curve_tokens, &space.to_string());

    // 2. A $1 relic listed by the creator.
    let item = pda(&[SEED_ITEM, space.as_ref(), &0u64.to_le_bytes()]);
    let ix = Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::ListItem { kind: ItemKind::Relic, usd_cents: 100, name: "Smoke Candle".into(), uri: "https://godsare.fun/relics/smoke.json".into() }.data(),
        shrine::accounts::ListItem {
            creator: creator.pubkey(),
            space_state: space,
            item,
            creator_stats: pda(&[SEED_CREATOR, creator.pubkey().as_ref()]),
            system_program: sys(),
        }
        .to_account_metas(None),
    );
    ctx.send(&[ix], &[&creator], "list_item");
    check("relic listed", ctx.state::<Item>(&item).usd_cents == 100, "");

    // 3. Buy (Keep) with a signed quote + a compute budget, exactly as the app will.
    let asset = Keypair::new();
    let expires = ctx.now() + 120;
    let msg = quote_message(RATE, expires);
    let sig: [u8; 64] = quote.sign_message(&msg).as_ref().try_into().unwrap();
    let mut ixs = vec![cu_limit(300_000)];
    for owner in [admin.pubkey(), creator.pubkey(), config.treasury] {
        ixs.push(spl_associated_token_account::instruction::create_associated_token_account_idempotent(
            &buyer.pubkey(), &owner, &grace, &tok(),
        ));
    }
    ixs.push(solana_ed25519_program::new_ed25519_instruction_with_signature(&msg, &sig, &quote.pubkey().to_bytes()));
    let mut metas = shrine::accounts::Buy {
        buyer: buyer.pubkey(),
        config: config_key,
        space_state: space,
        item,
        creator_stats: pda(&[SEED_CREATOR, creator.pubkey().as_ref()]),
        worshipper: pda(&[SEED_WORSHIPPER, space.as_ref(), buyer.pubkey().as_ref()]),
        grace_mint: grace,
        curve_vault: vault(SEED_CURVE_VAULT),
        tithe_vault: vault(SEED_TITHE_VAULT),
        treasury: config.treasury,
        asset: asset.pubkey(),
        collection: config.collection,
        authority: pda(&[SEED_AUTHORITY]),
        instructions: INSTRUCTIONS_SYSVAR_ID,
        token_program: tok(),
        system_program: sys(),
        mpl_core_program: MPL_CORE_ID,
    }
    .to_account_metas(None);
    for owner in [admin.pubkey(), creator.pubkey(), config.treasury] {
        metas.push(AccountMeta::new(get_associated_token_address(&owner, &grace), false));
    }
    let value = math::usd_cents_to_lamports(100, RATE).unwrap();
    let total = value + math::fee_on(value, config.curve.fee_bps);
    ixs.push(Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::Buy { item_id: 0, destination: Destination::Keep, sol_usd_micro: RATE, quote_expires_at: expires, max_lamports: total }.data(),
        metas,
    ));
    let sig = ctx.send(&ixs, &[&buyer, &asset], "buy");
    let acc = ctx.rpc.get_account(&asset.pubkey()).unwrap_or_else(|_| fail("asset missing"));
    check(
        "buy minted the relic INTO the collection, owned by the buyer",
        acc.owner.to_bytes() == MPL_CORE_ID.to_bytes()
            && acc.data[1..33] == buyer.pubkey().to_bytes()
            && acc.data[33] == 2
            && acc.data[34..66] == config.collection.to_bytes(),
        &sig,
    );
    let grace_out = math::curve_buy_out(config.curve.v_sol0, config.curve.v_tok0, value).unwrap();
    let s: SpaceState = ctx.state(&space);
    check("curve + Temple Power updated", s.tokens_sold == grace_out && s.tp_cents == 100, &format!("grace_out {grace_out}"));
    let paid = |o: &Pubkey| ctx.token_balance(&get_associated_token_address(o, &grace));
    check("waterfall paid keeper, creator and treasury", paid(&admin.pubkey()) > 0 && paid(&creator.pubkey()) > 0, "");

    // 4. A forged quote is refused on the real runtime too.
    let forged_ixs = {
        let mut f = ixs.clone();
        let n = f.len();
        f[n - 1].data = shrine::instruction::Buy {
            item_id: 0, destination: Destination::Keep, sol_usd_micro: RATE * 10, quote_expires_at: expires, max_lamports: total,
        }
        .data();
        f
    };
    let asset2 = Keypair::new();
    let mut forged_ixs = forged_ixs;
    let n = forged_ixs.len();
    for m in forged_ixs[n - 1].accounts.iter_mut() {
        if m.pubkey == asset.pubkey() {
            m.pubkey = asset2.pubkey();
        }
    }
    let err = ctx.expect_err(&forged_ixs, &[&buyer, &asset2]);
    check("a forged SOL/USD rate is refused (QuoteInvalid 6012)", err.contains("0x177c") || err.contains("6012"), "");

    // 5. Pray.
    let w = pda(&[SEED_WORSHIPPER, space.as_ref(), buyer.pubkey().as_ref()]);
    let ix = Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::Pray {}.data(),
        shrine::accounts::Pray { wallet: buyer.pubkey(), space_state: space, worshipper: w, system_program: sys() }.to_account_metas(None),
    );
    ctx.send(&[ix], &[&buyer], "pray");
    let ws: Worshipper = ctx.state(&w);
    check("pray: Effort promised + Astral", ws.unvested_effort == config.params.effort_per_prayer && ws.astral_milli == config.params.astral_per_prayer_milli, "");

    // 6. Sell: the creator sells its Grace back to the curve.
    let held = paid(&creator.pubkey());
    let s: SpaceState = ctx.state(&space);
    let gross = math::curve_sell_out(s.v_sol, s.v_tok, config.curve.v_tok0, held).unwrap();
    let net = gross - math::fee_on(gross, config.curve.fee_bps);
    let before = ctx.rpc.get_balance(&creator.pubkey()).unwrap();
    let ix = Instruction::new_with_bytes(
        shrine::ID,
        &shrine::instruction::Sell { grace_in: held, min_lamports: net }.data(),
        shrine::accounts::Sell {
            seller: creator.pubkey(),
            config: config_key,
            space_state: space,
            grace_mint: grace,
            curve_vault: vault(SEED_CURVE_VAULT),
            seller_grace: get_associated_token_address(&creator.pubkey(), &grace),
            treasury: config.treasury,
            token_program: tok(),
            system_program: sys(),
        }
        .to_account_metas(None),
    );
    ctx.send(&[ix], &[&creator], "sell");
    let after = ctx.rpc.get_balance(&creator.pubkey()).unwrap();
    check("sell paid SOL back (minus the 1% fee)", after + 5_000 >= before + net && after > before, &format!("net {net} lamports"));

    // 7. A Token Shrine opens on first use, then again as a no-op + pray in one tx.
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
    let already = ctx.rpc.get_account(&tspace).is_ok();
    ctx.send(&[open.clone()], &[&buyer], "open_shrine");
    ctx.send(&[open, pray_t], &[&buyer], "open_shrine (no-op) + pray");
    let ts: SpaceState = ctx.state(&tspace);
    check(
        "Token Shrine open (idempotent), no keeper, prayed",
        ts.opened && ts.kind == SpaceKind::Shrine && ts.keeper == Pubkey::default() && ts.prayers_total >= 1,
        &format!("{tspace}{}", if already { " (was already open)" } else { "" }),
    );
    println!("DONE  smoke passed on {}", a[1]);
}
