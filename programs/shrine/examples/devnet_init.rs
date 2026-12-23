//! Devnet bootstrap for `shrine`: init_config + init_collection, then VERIFY everything.
//! Run by `programs/scripts/deploy-devnet.sh` after the program deploy (never by hand on mainnet):
//!   cargo run --release --example devnet_init -- <rpc_url> <admin_keypair.json> <quote_signer_pubkey> <treasury_pubkey>
//! Idempotent: an existing config is verified, not overwritten. Prints PASS/FAIL per check and
//! exits 1 on any failure. Never prints a secret key.
use {
    anchor_lang::{prelude::Pubkey, solana_program::instruction::Instruction, AccountDeserialize, InstructionData, ToAccountMetas},
    shrine::{state::Config, CURVE, DEFAULT_PARAMS, MPL_CORE_ID, SEED_AUTHORITY, SEED_CONFIG},
    solana_commitment_config::CommitmentConfig,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_rpc_client::rpc_client::RpcClient,
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
    std::{process::exit, str::FromStr},
};

const BPF_LOADER_UPGRADEABLE: Pubkey = anchor_lang::prelude::pubkey!("BPFLoaderUpgradeab1e11111111111111111111111");
const COLLECTION_NAME: &str = "godsarefun Relics";
const COLLECTION_URI: &str = "https://godsare.fun/relics/collection.json";

fn fail(msg: &str) -> ! {
    println!("FAIL  {msg}");
    exit(1)
}

fn check(name: &str, ok: bool, detail: &str) {
    if ok {
        println!("PASS  {name}{}", if detail.is_empty() { String::new() } else { format!("  ({detail})") });
    } else {
        fail(&format!("{name}  ({detail})"));
    }
}

fn read_keypair(path: &str) -> Keypair {
    let text = std::fs::read_to_string(path).unwrap_or_else(|_| fail(&format!("cannot read keypair file {path}")));
    let bytes: Vec<u8> = text
        .trim()
        .trim_start_matches('[')
        .trim_end_matches(']')
        .split(',')
        .map(|s| s.trim().parse::<u8>().unwrap_or_else(|_| fail("keypair file is not a JSON byte array")))
        .collect();
    Keypair::try_from(bytes.as_slice()).unwrap_or_else(|_| fail("keypair file has the wrong length"))
}

fn send(rpc: &RpcClient, ixs: &[Instruction], signers: &[&Keypair]) -> String {
    let bh = rpc.get_latest_blockhash().unwrap_or_else(|e| fail(&format!("blockhash: {e}")));
    let msg = Message::new_with_blockhash(ixs, Some(&signers[0].pubkey()), &bh);
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap_or_else(|e| fail(&format!("sign: {e}")));
    match rpc.send_and_confirm_transaction(&tx) {
        Ok(sig) => sig.to_string(),
        Err(e) => fail(&format!("transaction failed: {e}")),
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() != 5 {
        fail("usage: devnet_init <rpc_url> <admin_keypair.json> <quote_signer_pubkey> <treasury_pubkey>");
    }
    let url = &args[1];
    // Hard guard: devnet only. The one exception is the local rehearsal validator, and only when
    // the deploy script's --localnet mode sets SHRINE_ALLOW_LOCALNET=1.
    let localnet_ok = std::env::var("SHRINE_ALLOW_LOCALNET").as_deref() == Ok("1") && url == "http://127.0.0.1:8899";
    if !url.contains("devnet") && !localnet_ok {
        fail(&format!("refusing a non-devnet RPC URL: {url}"));
    }
    let admin = read_keypair(&args[2]);
    let quote_signer = Pubkey::from_str(&args[3]).unwrap_or_else(|_| fail("bad quote signer pubkey"));
    let treasury = Pubkey::from_str(&args[4]).unwrap_or_else(|_| fail("bad treasury pubkey"));
    let rpc = RpcClient::new_with_commitment(url.to_string(), CommitmentConfig::confirmed());

    // 1. The program is deployed, executable, and its upgrade authority is the admin.
    let program = rpc.get_account(&shrine::ID).unwrap_or_else(|_| fail("the program account is not on devnet"));
    check("program deployed and executable", program.executable, &shrine::ID.to_string());
    let program_data_key = Pubkey::find_program_address(&[shrine::ID.as_ref()], &BPF_LOADER_UPGRADEABLE).0;
    let pd = rpc.get_account(&program_data_key).unwrap_or_else(|_| fail("ProgramData not found"));
    let authority_ok = pd.data.len() > 45 && pd.data[0..4] == [3, 0, 0, 0] && pd.data[12] == 1 && pd.data[13..45] == admin.pubkey().to_bytes();
    check("upgrade authority = the admin", authority_ok, &admin.pubkey().to_string());

    // 2. init_config (or verify the existing one).
    let config_key = Pubkey::find_program_address(&[SEED_CONFIG], &shrine::ID).0;
    let authority_pda = Pubkey::find_program_address(&[SEED_AUTHORITY], &shrine::ID).0;
    if rpc.get_account(&config_key).is_err() {
        // A rehearsal first bootstraps the program that is live today, which only knows the first curve, as on devnet.
        let first = localnet_ok && std::env::var("SHRINE_FIRST_CURVE").as_deref() == Ok("1");
        let curve = if first { shrine::state::CurveConfig { v_sol0: 30_000_000_000, v_tok0: 1_100_000_000_000_000, ..CURVE } } else { CURVE };
        let ix = Instruction::new_with_bytes(
            shrine::ID,
            &shrine::instruction::InitConfig { treasury, quote_signer, curve, params: DEFAULT_PARAMS }.data(),
            shrine::accounts::InitConfig {
                admin: admin.pubkey(),
                config: config_key,
                authority: authority_pda,
                program: shrine::ID,
                program_data: program_data_key,
                system_program: anchor_lang::system_program::ID,
            }
            .to_account_metas(None),
        );
        let sig = send(&rpc, &[ix], &[&admin]);
        println!("SENT  init_config  {sig}");
    } else {
        println!("INFO  config already exists: verifying it");
    }

    // 3. init_collection if the config has none yet.
    let read_config = |rpc: &RpcClient| -> Config {
        let acc = rpc.get_account(&config_key).unwrap_or_else(|_| fail("config account missing"));
        Config::try_deserialize(&mut acc.data.as_slice()).unwrap_or_else(|_| fail("config does not deserialize"))
    };
    if read_config(&rpc).collection == Pubkey::default() {
        let collection = Keypair::new(); // signs only its own creation; the PDA is its authority afterwards
        let ix = Instruction::new_with_bytes(
            shrine::ID,
            &shrine::instruction::InitCollection { name: COLLECTION_NAME.into(), uri: COLLECTION_URI.into() }.data(),
            shrine::accounts::InitCollection {
                admin: admin.pubkey(),
                config: config_key,
                collection: collection.pubkey(),
                authority: authority_pda,
                system_program: anchor_lang::system_program::ID,
                mpl_core_program: MPL_CORE_ID,
            }
            .to_account_metas(None),
        );
        let sig = send(&rpc, &[ix], &[&admin, &collection]);
        println!("SENT  init_collection  {sig}");
    }

    // 4. Verify the config and the collection on-chain.
    let c = read_config(&rpc);
    check("config.admin", c.admin == admin.pubkey(), &c.admin.to_string());
    check("config.treasury", c.treasury == treasury, &c.treasury.to_string());
    check("config.quote_signer", c.quote_signer == quote_signer, &c.quote_signer.to_string());
    // Stored at the first init and never changed; no space uses it since freeze v1.16 (new spaces take CURVE itself).
    println!("  NOTE  config.curve {}", if c.curve == CURVE { "= CURVE" } else { "is the first one, from before v1.16" });
    check("config.params = St1 defaults", c.params == DEFAULT_PARAMS, "");
    check("config.collection set", c.collection != Pubkey::default(), &c.collection.to_string());
    let col = rpc.get_account(&c.collection).unwrap_or_else(|_| fail("collection account missing"));
    check("collection owned by mpl-core", col.owner.to_bytes() == MPL_CORE_ID.to_bytes(), "");
    check("collection is a CollectionV1 (key 5)", col.data.first() == Some(&5), "");
    check(
        "collection update authority = the shrine authority PDA",
        col.data.len() >= 33 && col.data[1..33] == authority_pda.to_bytes(),
        &authority_pda.to_string(),
    );
    println!("DONE  devnet bootstrap verified");
}
