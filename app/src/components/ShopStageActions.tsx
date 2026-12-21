import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { DEVNET_LIVE_SPACES, devnetExplorerUrl } from '../config/shrine';
import type { ShopItem } from '../lib/magicShop';
import {
  buildBuyTx,
  buildRentTopUpIx,
  deriveWorshipperPda,
  fetchExistingRecipientAtas,
  formatShrineError,
  recipientAtaKeys,
  sendAndConfirm,
  type ShrineDestination,
} from '../lib/shrineClient';
import { fetchSignedSolUsdQuote } from '../lib/workerApi';

type DestinationMode = 'altar' | 'space';

/** What a visitor can do with the on-chain item on the stage: keep it on their Altar, or offer it in a space. */
export function ShopStageActions({
  item,
  onOpenWalletModal,
  onPurchaseSuccess,
}: {
  item: ShopItem;
  onOpenWalletModal: () => void;
  onPurchaseSuccess: () => void;
}) {
  const { connection } = useConnection();
  const { connected, publicKey, sendTransaction } = useWallet();

  const [destinationMode, setDestinationMode] = useState<DestinationMode>('altar');
  const [targetSpaceId, setTargetSpaceId] = useState<string>(DEVNET_LIVE_SPACES[0].spaceId);
  const [txBusy, setTxBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [txResult, setTxResult] = useState<{ signature: string; assetPubkey: string; label: string } | null>(null);

  // By id: after a purchase the listings refresh, and the same item in a new object must not wipe its own receipt.
  const homeSpaceId = item.liveListing?.spaceMeta.spaceId ?? DEVNET_LIVE_SPACES[0].spaceId;
  useEffect(() => {
    setDestinationMode('altar');
    setTargetSpaceId(homeSpaceId);
    setStatusNote(null);
    setTxResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id]);

  const activeLiveListing = useMemo(
    () => item?.liveVariants?.find((v) => v.spaceMeta.spaceId === targetSpaceId) ?? item?.liveListing,
    [item, targetSpaceId]
  );

  if (!activeLiveListing) return null;
  const isOffering = activeLiveListing.item.kind === 'Offering';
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
      const getQuote = async () => {
        try {
          return await fetchSignedSolUsdQuote();
        } catch (err) {
          const msg = err instanceof Error ? err.message : '';
          throw new Error(`Signed SOL/USD quote is unavailable right now${msg ? ` (${msg})` : ''}.`);
        }
      };

      const quote = await getQuote();
      const existingAtas = await fetchExistingRecipientAtas(
        connection,
        live.config,
        live.space,
        live.item
      ).catch(() => new Set<string>());

      const destination: ShrineDestination =
        destinationMode === 'altar' ? 'Keep' : live.item.kind === 'Offering' ? 'Offer' : 'Gift';

      const record = deriveWorshipperPda(live.space.address, publicKey);
      const buyArgs = {
        rentTopUp: await buildRentTopUpIx(connection, publicKey, record),
        buyer: publicKey,
        config: live.config,
        space: live.space,
        item: live.item,
        destination,
      } as const;

      let { prepTransaction, transaction, assetKeypair } = buildBuyTx({
        ...buyArgs,
        quote,
        existingAtas,
      });

      if (prepTransaction) {
        setStatusNote('Initializing recipient Grace token accounts (step 1 of 2)...');
        await sendAndConfirm(sendTransaction, connection, prepTransaction);
        const created = new Set(recipientAtaKeys(live.config, live.space, live.item).map((k) => k.toBase58()));
        ({ prepTransaction, transaction, assetKeypair } = buildBuyTx({
          ...buyArgs,
          quote: await getQuote(),
          existingAtas: created,
        }));
        setStatusNote('Confirming Magic Shop Core NFT placement (step 2 of 2)...');
      }

      const signature = await sendAndConfirm(sendTransaction, connection, transaction, {
        signers: [assetKeypair],
      });

      setTxResult({
        signature,
        assetPubkey: assetKeypair.publicKey.toBase58(),
        label: `Minted "${live.item.name}" (${destination === 'Keep' ? 'Kept on My Altar' : `Placed in ${live.spaceMeta.name}`})`,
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
      <div className="disposition-toggle" role="group" aria-label="Where should it go?">
        <button
          type="button"
          className={`tab-btn${destinationMode === 'altar' ? ' tab-btn--active' : ''}`}
          aria-pressed={destinationMode === 'altar'}
          onClick={() => setDestinationMode('altar')}
        >
          Keep on My Altar
        </button>
        <button
          type="button"
          className={`tab-btn${destinationMode === 'space' ? ' tab-btn--active' : ''}`}
          aria-pressed={destinationMode === 'space'}
          onClick={() => setDestinationMode('space')}
        >
          {isOffering ? 'Offer it' : 'Gift it'}
        </button>
      </div>

      {/* The space stands beside the button, so choosing "Offer" never moves the stage above. */}
      <div className="shop-actions__row">
        {destinationMode === 'space' &&
          (item.liveVariants && item.liveVariants.length > 1 ? (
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
            <span className="shop-actions__where">to {activeLiveListing.spaceMeta.name}</span>
          ))}
        <button type="button" className="btn btn--primary shop-actions__get" onClick={() => void handleBuyLiveItem()} disabled={txBusy}>
          {txBusy ? 'Confirming on devnet...' : connected ? `Get it for ${cost}` : 'Connect a devnet wallet'}
        </button>
      </div>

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
              View Transaction on Devnet Explorer
            </a>
            {' · '}
            <a href={devnetExplorerUrl('address', txResult.assetPubkey)} target="_blank" rel="noreferrer">
              View Core NFT Asset
            </a>
          </span>
          <span>
            <Link to={connected && publicKey ? `/a/${publicKey.toBase58()}` : '/a/demo'}>
              Open My Altar
            </Link>
          </span>
        </div>
      )}
    </div>
  );
}
