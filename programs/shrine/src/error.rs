use anchor_lang::prelude::*;

use crate::math::MathError;

#[error_code]
pub enum ShrineError {
    #[msg("Only the one whitelisted curve config is allowed in G1")]
    NonDefaultCurve,
    #[msg("Invalid parameters")]
    InvalidParams,
    #[msg("Not authorized")]
    Unauthorized,
    #[msg("The symbol must be 1-10 characters")]
    InvalidSymbol,
    #[msg("The name must be 1-32 characters and not only whitespace")]
    InvalidName,
    #[msg("The URI must be 1-200 characters with an https://, ar:// or ipfs:// scheme")]
    InvalidUri,
    #[msg("The USD price must be between 1 cent and $1,000,000")]
    InvalidPrice,
    #[msg("Not a token mint owned by SPL Token or Token-2022")]
    NotATokenMint,
    #[msg("The space is not open")]
    SpaceNotOpen,
    #[msg("The item is not for sale")]
    ItemInactive,
    #[msg("An offering is offered into the space and a relic is gifted to it; nothing is bought for the Altar with SOL")]
    InvalidDestination,
    #[msg("A signed SOL/USD quote must directly precede this instruction")]
    QuoteMissing,
    #[msg("The SOL/USD quote is malformed or signed by the wrong key")]
    QuoteInvalid,
    #[msg("The SOL/USD quote has expired or is valid for too long")]
    QuoteExpired,
    #[msg("The SOL/USD rate is out of range")]
    QuoteRateOutOfRange,
    #[msg("Slippage limit exceeded")]
    SlippageExceeded,
    // Not raised any more (freeze v1.16: a purchase has nothing to do with the coin); it keeps its place, so no other code moves.
    #[msg("The curve is complete")]
    CurveComplete,
    #[msg("The curve only buys back what it sold")]
    SellExceedsSold,
    #[msg("The amount is too small")]
    ZeroOutput,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Already prayed here today")]
    AlreadyPrayedToday,
    #[msg("A recipient token account doesn't match the expected owner and mint")]
    WrongRecipient,
    #[msg("The curve doesn't hold enough SOL")]
    InsufficientCurveSol,
    #[msg("The relics collection is not set")]
    CollectionNotSet,
    #[msg("The relics collection is already set")]
    CollectionAlreadySet,
    #[msg("This kind of memorial can't be opened yet")]
    MemorialModeNotReady,
    #[msg("This memorial was closed; offerings still in escrow can be refunded at any time")]
    MemorialIsVoided,
    #[msg("Offerings are not on sale at this memorial")]
    MemorialSalesClosed,
    #[msg("You already lit a candle here today")]
    AlreadyLitToday,
    #[msg("An offering is final; it goes back only when this memorial is closed")]
    RefundOnlyWhenClosed,
    #[msg("This payment is still waiting: 3 days from the sale, and the memorial's first week")]
    ReleaseTooEarly,
    #[msg("The escrow holds less than it owes")]
    EscrowShort,
    #[msg("A keeper needs a share of at most half, and a share needs a keeper")]
    KeeperShareInvalid,
    #[msg("Nothing to collect yet")]
    NothingToClaim,
    #[msg("A wallet that shares in this sale can't receive its part yet")]
    WalletCannotReceive,
    #[msg("You don't have enough Grace in this space yet")]
    NotEnoughGrace,
    #[msg("The last one of these has been taken")]
    AllTaken,
    #[msg("You can list a piece for the Altar only where You also have an offering on sale")]
    NoOfferingHere,
    #[msg("A piece for the Altar costs at least 10,000 Grace")]
    AltarCostTooLow,
    #[msg("Say how many there will be: 1 to 10,000")]
    AltarLimitInvalid,
}

impl From<MathError> for ShrineError {
    fn from(e: MathError) -> Self {
        match e {
            MathError::Overflow => ShrineError::MathOverflow,
            MathError::ZeroOutput => ShrineError::ZeroOutput,
            MathError::SellExceedsSold => ShrineError::SellExceedsSold,
        }
    }
}

/// `math_result.map_err(math_err)?` in handlers.
pub fn math_err(e: MathError) -> anchor_lang::error::Error {
    ShrineError::from(e).into()
}
