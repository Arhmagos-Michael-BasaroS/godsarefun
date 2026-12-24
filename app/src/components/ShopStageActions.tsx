import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { DEVNET_LIVE_SPACES, devnetExplorerUrl } from '../config/shrine';
import { coinOf, offeringNotice, ownWorkLine } from '../lib/altarShelf';
import type { ShopItem } from '../lib/magicShop';
import {
  buildPurchaseTx,
  buildRentTopUpIx,
  deriveWorshipperPda,
  formatShrineError,
  sendAndConfirm,
  type ShrineDestination,
} from '../lib/shrineClient';
import { fetchSignedSolUsdQuote } from '../lib/workerApi';

/** What a visitor can do with the on-chain item on the stage: place it in a Temple or Shrine that carries it. */
export function ShopStageActions({
  item,
  preferredSpaceId,
  onOpenWalletModal,
  onPurchaseSuccess,
}: {
  item: ShopItem;
  /** Where the visitor comes from: the space whose Grace they are short of. */
  preferredSpaceId?: string | null;
  onOpenWalletModal: () => void;
  onPurchaseSuccess: () => void;
}) {
  const { connection } = useConnection();
  const { connected, publicKey, sendTransaction } = useWallet();

  const [targetSpaceId, setTargetSpaceId] = useState<string>(DEVNET_LIVE_SPACES[0].spaceId);
  const [txBusy, setTxBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [txResult, setTxResult] = useState<{ signature: string; assetPubkey: string; label: string; spaceId: string } | null>(null);

  // By id: after a purchase the listings refresh, and the same item in a new object must not wipe its own receipt.
  const carries = (id?: string | null) => item.liveVariants?.some((v) => v.spaceMeta.spaceId === id);
  const homeSpaceId = carries(preferredSpaceId) ? preferredSpaceId! : (item.liveListing?.spaceMeta.spaceId ?? DEVNET_LIVE_SPACES[0].spaceId);
  useEffect(() => {
    setTargetSpaceId(homeSpaceId);
    setStatusNote(null);
    setTxResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, preferredSpaceId]);

  const activeLiveListing = useMemo(
    () => item?.liveVariants?.find((v) => v.spaceMeta.spaceId === targetSpaceId) ?? item?.liveListing,
    [item, targetSpaceId]
  );

  if (!activeLiveListing) return null;
  const { spaceMeta, space } = activeLiveListing;
  const coin = coinOf(spaceMeta.kind);
  const isOwn = publicKey !== null && [activeLiveListing.item.creator, space.keeper].some((who) => who?.equals(publicKey));
  const cost = `$${(Number(activeLiveListing.item.usdCents) / 100).toFixed(2)}`;

  const handleBuyLiveItem = async () => {
    const live = activeLiveListing;
    if (!live) return;

    if (!connected || !publicKey) {
      onOpenWalletModal();
      return;
    }

    setTxBusy(true);
    setStatusNote(null);
    setTxResult(null);

    try {
      const quote = await fetchSignedSolUsdQuote().catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : '';
        throw new Error(`Signed SOL/USD quote is unavailable right now${msg ? ` (${msg})` : ''}.`);
      });
      const destination: ShrineDestination = live.item.kind === 'Offering' ? 'Offer' : 'Gift';
      const record = deriveWorshipperPda(live.space.address, publicKey);
      const { transaction, assetKeypair } = buildPurchaseTx({
        buyer: publicKey,
        config: live.config,
        space: live.space,
        item: live.item,
        destination,
        quote,
        rentTopUp: await buildRentTopUpIx(connection, publicKey, record),
      });

      const signature = await sendAndConfirm(sendTransaction, connection, transaction, {
        signers: [assetKeypair],
      });

      setTxResult({
        signature,
        assetPubkey: assetKeypair.publicKey.toBase58(),
        label: `"${live.item.name}" stands in the ${live.spaceMeta.name} now.`,
        spaceId: live.spaceMeta.spaceId,
      });
      onPurchaseSuccess();
    } catch (err) {
      setStatusNote(formatShrineError(err));
    } finally {
      setTxBusy(false);
    }
  };

  return (
    <div className="shop-actions">
      <div className="shop-actions__row">
        {item.liveVariants && item.liveVariants.length > 1 ? (
          <select
            id="shop-space-select"
            className="text-input"
            aria-label={`Which Temple or Shrine? ${item.liveVariants.length} spaces carry it`}
            value={targetSpaceId}
            onChange={(e) => setTargetSpaceId(e.target.value)}
          >
            {item.liveVariants.map((variant) => (
              <option key={variant.spaceMeta.spaceId} value={variant.spaceMeta.spaceId}>
                {variant.spaceMeta.name} · {variant.item.sold.toString()} placed
              </option>
            ))}
          </select>
        ) : (
          <span className="shop-actions__where">to the {spaceMeta.name}</span>
        )}
        <button type="button" className="btn btn--primary shop-actions__get" onClick={() => void handleBuyLiveItem()} disabled={txBusy}>
          {txBusy ? 'Confirming on devnet...' : connected ? `Offer it for ${cost}` : 'Connect a devnet wallet'}
        </button>
      </div>

      <p className="shop-actions__rule">{isOwn ? ownWorkLine(coin) : offeringNotice(spaceMeta.kind)}</p>

      {statusNote && (
        <p className="helper-box helper-box--inline" role="status">
          {statusNote}
        </p>
      )}

      {txResult && (
        <div className="tx-banner" role="status">
          <strong>{txResult.label}</strong>
          <span>
            <a href={devnetExplorerUrl('tx', txResult.signature)} target="_blank" rel="noreferrer">
              See it on the chain
            </a>
            {' · '}
            <a href={devnetExplorerUrl('address', txResult.assetPubkey)} target="_blank" rel="noreferrer">
              See the NFT
            </a>
          </span>
          <span>
            <Link to={`/s/${txResult.spaceId}`}>See it there</Link>
          </span>
        </div>
      )}
    </div>
  );
}
