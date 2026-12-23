//! The Worker-signed SOL/USD quote, verified by introspecting the Ed25519 precompile
//! instruction that must DIRECTLY precede `purchase` in the same transaction.
//!
//! The precompile has already checked the signature when our instruction runs. We check that it
//! checked the RIGHT thing: our quote signer's key, our exact message, and offsets that point
//! into that same instruction (u16::MAX), so nobody can point the check at other bytes.

use anchor_lang::prelude::*;
use solana_instructions_sysvar::{load_current_index_checked, load_instruction_at_checked};

use crate::constants::*;
use crate::error::ShrineError;

pub fn quote_message(sol_usd_micro: u64, expires_at: i64) -> [u8; QUOTE_MSG_LEN] {
    let mut m = [0u8; QUOTE_MSG_LEN];
    m[..20].copy_from_slice(QUOTE_DOMAIN);
    m[20..28].copy_from_slice(&sol_usd_micro.to_le_bytes());
    m[28..36].copy_from_slice(&expires_at.to_le_bytes());
    m
}

fn u16_at(d: &[u8], i: usize) -> Result<usize> {
    let b = d.get(i..i + 2).ok_or(error!(ShrineError::QuoteInvalid))?;
    Ok(u16::from_le_bytes([b[0], b[1]]) as usize)
}

pub fn verify_quote(
    ix_sysvar: &AccountInfo,
    quote_signer: &Pubkey,
    sol_usd_micro: u64,
    expires_at: i64,
    now: i64,
) -> Result<()> {
    require!(
        (MIN_SOL_USD_MICRO..=MAX_SOL_USD_MICRO).contains(&sol_usd_micro),
        ShrineError::QuoteRateOutOfRange
    );
    require!(expires_at >= now && expires_at <= now + MAX_QUOTE_TTL_S, ShrineError::QuoteExpired);

    let current = load_current_index_checked(ix_sysvar)? as usize;
    require!(current > 0, ShrineError::QuoteMissing);
    let ix = load_instruction_at_checked(current - 1, ix_sysvar)?;
    require!(ix.program_id.to_bytes() == ED25519_PROGRAM_ID.to_bytes(), ShrineError::QuoteMissing);
    require!(ix.accounts.is_empty(), ShrineError::QuoteInvalid);

    // Layout: [num_signatures u8][padding u8] then one Ed25519SignatureOffsets (7 × u16).
    let d = &ix.data;
    require!(d.len() >= 16 && d[0] == 1, ShrineError::QuoteInvalid);
    let sig_ix = u16_at(d, 4)?;
    let pk_off = u16_at(d, 6)?;
    let pk_ix = u16_at(d, 8)?;
    let msg_off = u16_at(d, 10)?;
    let msg_len = u16_at(d, 12)?;
    let msg_ix = u16_at(d, 14)?;
    let this_ix = u16::MAX as usize;
    require!(sig_ix == this_ix && pk_ix == this_ix && msg_ix == this_ix, ShrineError::QuoteInvalid);

    let pk = d.get(pk_off..pk_off + 32).ok_or(error!(ShrineError::QuoteInvalid))?;
    require!(pk == quote_signer.to_bytes().as_slice(), ShrineError::QuoteInvalid);
    require!(msg_len == QUOTE_MSG_LEN, ShrineError::QuoteInvalid);
    let msg = d.get(msg_off..msg_off + msg_len).ok_or(error!(ShrineError::QuoteInvalid))?;
    require!(msg == quote_message(sol_usd_micro, expires_at).as_slice(), ShrineError::QuoteInvalid);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hex(b: &[u8]) -> String {
        b.iter().map(|x| format!("{x:02x}")).collect()
    }

    /// The same vector the Worker's `/api/quote` test uses (computed independently with Python struct.pack).
    #[test]
    fn quote_message_matches_the_worker_vector() {
        assert_eq!(
            hex(&quote_message(69_340_000, 1_796_345_000)),
            "676f647361726566756e3a736f6c7573643a7631600b220400000000a80c126b00000000"
        );
    }

    /// Cross-language: Ed25519 is deterministic (RFC 8032), so the Worker's WebCrypto signature
    /// (seed [7;32], a TEST seed) must equal a Solana Keypair's signature over the same message.
    #[test]
    fn worker_webcrypto_signature_equals_a_solana_keypair_signature() {
        use solana_keypair::Keypair;
        use solana_signer::Signer;
        let kp = Keypair::new_from_array([7u8; 32]);
        let sig = kp.sign_message(&quote_message(69_340_000, 1_796_345_000));
        assert_eq!(
            hex(sig.as_ref()),
            "fbf327015bf95d5ac2ce1d55949a06c7b0fd0f83eb70cb22fb1456f6ab6d37726c6de478fa0da8bf6abf34b5202a7c2351e289614f89b2f2b0ddd5d9054e3f08"
        );
    }
}
