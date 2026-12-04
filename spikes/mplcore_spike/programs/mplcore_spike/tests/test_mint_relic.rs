//! Spike S0 runtime proof: our Anchor 1.x program mints a Metaplex Core asset via CPI,
//! executed against the REAL mpl-core program (dumped from devnet into tests/fixtures).
use {
    anchor_lang::{
        solana_program::{instruction::Instruction, system_program},
        InstructionData, ToAccountMetas,
    },
    litesvm::LiteSVM,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

fn setup() -> (LiteSVM, Keypair) {
    let mut svm = LiteSVM::new();
    svm.add_program(
        mplcore_spike::id(),
        include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/mplcore_spike.so")),
    )
    .unwrap();
    svm.add_program(
        mplcore_spike::MPL_CORE_ID,
        include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/fixtures/mpl_core.so")),
    )
    .unwrap();
    let payer = Keypair::new();
    svm.airdrop(&payer.pubkey(), 2_000_000_000).unwrap();
    (svm, payer)
}

fn mint_ix(payer: &Keypair, asset: &Keypair, owner: anchor_lang::prelude::Pubkey, name: &str) -> Instruction {
    Instruction::new_with_bytes(
        mplcore_spike::id(),
        &mplcore_spike::instruction::MintRelic {
            name: name.to_string(),
            uri: "https://godsare.fun/relics/candle-001.json".to_string(),
        }
        .data(),
        mplcore_spike::accounts::MintRelic {
            payer: payer.pubkey(),
            asset: asset.pubkey(),
            owner,
            system_program: system_program::ID,
            mpl_core_program: mplcore_spike::MPL_CORE_ID,
        }
        .to_account_metas(None),
    )
}

#[test]
fn mint_relic_via_mpl_core_cpi_keep_to_wallet() {
    let (mut svm, payer) = setup();
    let asset = Keypair::new();
    let keeper_wallet = Keypair::new(); // "Keep": the relic goes to this wallet
    let ix = mint_ix(&payer, &asset, keeper_wallet.pubkey(), "Candle of Satoshi");
    let msg = Message::new_with_blockhash(&[ix], Some(&payer.pubkey()), &svm.latest_blockhash());
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &[&payer, &asset]).unwrap();
    let res = svm.send_transaction(tx);
    match &res {
        Ok(meta) => println!("CU consumed: {} · logs: {:#?}", meta.compute_units_consumed, meta.logs),
        Err(e) => println!("TX FAILED: {:?}", e),
    }
    assert!(res.is_ok(), "the CPI mint must succeed");

    let acc = svm.get_account(&asset.pubkey()).expect("asset account must exist");
    assert_eq!(acc.owner.to_bytes(), mplcore_spike::MPL_CORE_ID.to_bytes(), "owned by the Core program");
    assert_eq!(acc.data[0], 1, "Core Key::AssetV1 = 1");
    assert_eq!(&acc.data[1..33], keeper_wallet.pubkey().to_bytes().as_slice(), "asset owner = the Keep wallet");
    println!("asset account: {} bytes, {} lamports rent", acc.data.len(), acc.lamports);
}

#[test]
fn mint_relic_rejects_empty_name() {
    let (mut svm, payer) = setup();
    let asset = Keypair::new();
    let ix = mint_ix(&payer, &asset, Keypair::new().pubkey(), "");
    let msg = Message::new_with_blockhash(&[ix], Some(&payer.pubkey()), &svm.latest_blockhash());
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &[&payer, &asset]).unwrap();
    assert!(svm.send_transaction(tx).is_err(), "an empty name must be rejected");
}
