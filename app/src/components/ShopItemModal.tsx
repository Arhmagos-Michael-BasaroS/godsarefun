import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { DEVNET_LIVE_SPACES, devnetExplorerUrl } from '../config/shrine';
import type { ShopItem } from '../lib/magicShop';
import {
  buildBuyTx,
  fetchExistingRecipientAtas,
  formatShrineError,
  recipientAtaKeys,
  sendAndConfirm,
  type ShrineDestination,
} from '../lib/shrineClient';
import { fetchSignedSolUsdQuote, formatUsdToSol } from '../lib/workerApi';
import { AttributionBadge } from './AttributionBadge';
import type { SolUsdQuote } from '../types/api';

export interface ShopItemModalProps {
  item: ShopItem | null;
  solUsd: SolUsdQuote | null;
  onClose: () => void;
  onOpenWalletModal: () => void;
  onListCopy: (item: ShopItem, targetSpaceId: string) => void;
  onPurchaseSuccess: () => void;
}

type DestinationMode = 'altar' | 'space';

export function ShopItemModal({
  item,
  solUsd,
  onClose,
  onOpenWalletModal,
  onListCopy,
  onPurchaseSuccess,
}: ShopItemModalProps) {
  const { connection } = useConnection();
  const { connected, publicKey, sendTransaction } = useWallet();

  const [destinationMode, setDestinationMode] = useState<DestinationMode>('altar');
  const [targetSpaceId, setTargetSpaceId] = useState<string>(DEVNET_LIVE_SPACES[0].spaceId);
  const [txBusy, setTxBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [txResult, setTxResult] = useState<{ signature: string; assetPubkey: string; label: string } | null>(null);

  useEffect(() => {
    if (!item) return undefined;
    setDestinationMode('altar');
    setTargetSpaceId(item.liveListing?.spaceMeta.spaceId ?? DEVNET_LIVE_SPACES[0].spaceId);
    setStatusNote(null);
    setTxResult(null);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  const activeLiveListing = useMemo(
    () => item?.liveVariants?.find((v) => v.spaceMeta.spaceId === targetSpaceId) ?? item?.liveListing,
    [item, targetSpaceId]
  );

  const selectedSpace = useMemo(
    () => DEVNET_LIVE_SPACES.find((s) => s.spaceId === targetSpaceId) ?? DEVNET_LIVE_SPACES[0],
    [targetSpaceId]
  );

  if (!item) return null;

  const usdValue = item.usdCents / 100;
  const solEstimate = item.isFree ? '0 SOL' : formatUsdToSol(usdValue, solUsd?.usdPerSol ?? null);
  const powerLabel = item.category === 'decor' ? 'Decor Slot' : `+${item.powerWeight} TP/SP`;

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

      const buyArgs = {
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
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel shop-modal" role="dialog" aria-modal="true" aria-labelledby="shop-modal-title">
        <div className="modal-panel__header shop-modal__header">
          <div>
            <span className="eyebrow">{item.badge}</span>
            <h2 id="shop-modal-title">{item.title}</h2>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose} aria-label="Close item dialog">
            Close
          </button>
        </div>

        <div className="shop-modal__grid">
          <div className="shop-modal__media">
            {item.thumbUri ? (
              <img src={item.thumbUri} alt={item.title} className="shop-modal__thumb" />
            ) : (
              <div className="shop-modal__placeholder">3D Work</div>
            )}
            <div className="shop-modal__stats">
              <div className="stat-tile">
                <span className="stat-tile__label">Power Weight</span>
                <span className="stat-tile__value">{powerLabel}</span>
              </div>
              <div className="stat-tile">
                <span className="stat-tile__label">Lifetime</span>
                <span className="stat-tile__value">{item.lifetimeLabel}</span>
              </div>
              <div className="stat-tile">
                <span className="stat-tile__label">USD Cost</span>
                <span className="stat-tile__value">
                  {item.isFree ? 'Free Starter' : `$${usdValue.toFixed(2)} USD`}
                </span>
              </div>
            </div>
            {!item.isFree && (
              <div className="shop-modal__sol-row">
                <span className="muted">
                  Devnet settlement: {solEstimate ?? 'loading SOL/USD...'}
                </span>
                <AttributionBadge meta={solUsd?.meta} pendingDetail="SOL/USD" />
              </div>
            )}
          </div>

          <div className="shop-modal__body">
            <p className="shop-modal__summary">{item.summary}</p>

            <section className="crafter-card" aria-label="Crafter profile and intention">
              <div className="crafter-card__head">
                <div>
                  <span className="crafter-card__label">Crafter Studio</span>
                  <strong>{item.crafter.name}</strong>
                </div>
                <span className="pill pill--subtle">{item.crafter.discipline}</span>
              </div>
              <p className="crafter-card__intention">&ldquo;{item.crafter.intention}&rdquo;</p>
              <p className="quiet-hint">
                Artist-first split: 55% to 90% Creator Share is paid first from the net pool; verified owners share only the platform cut.
              </p>
            </section>

            <div className="shop-modal__dest">
              <span className="field-label">Where should this work go?</span>
              <div className="disposition-toggle" role="group" aria-label="Destination choice">
                <button
                  type="button"
                  className={`tab-btn${destinationMode === 'altar' ? ' tab-btn--active' : ''}`}
                  onClick={() => setDestinationMode('altar')}
                >
                  Keep on My Altar
                </button>
                <button
                  type="button"
                  className={`tab-btn${destinationMode === 'space' ? ' tab-btn--active' : ''}`}
                  onClick={() => setDestinationMode('space')}
                >
                  Place in Temple / Shrine
                </button>
              </div>

              {destinationMode === 'space' && !item.liveListing && (
                <div className="shop-modal__space-pick">
                  <label htmlFor="shop-modal-space-select" className="field-label">
                    Choose destination Temple or Shrine
                  </label>
                  <select
                    id="shop-modal-space-select"
                    className="text-input"
                    value={targetSpaceId}
                    onChange={(e) => setTargetSpaceId(e.target.value)}
                  >
                    {DEVNET_LIVE_SPACES.map((space) => (
                      <option key={space.spaceId} value={space.spaceId}>
                        {space.name} ({space.kind} · {space.symbol})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {destinationMode === 'space' && activeLiveListing && item.liveVariants && item.liveVariants.length > 1 && (
                <div className="shop-modal__space-pick">
                  <label htmlFor="shop-modal-live-space-select" className="field-label">
                    Choose devnet Temple or Shrine ({item.liveVariants.length} spaces carry this listing)
                  </label>
                  <select
                    id="shop-modal-live-space-select"
                    className="text-input"
                    value={targetSpaceId}
                    onChange={(e) => setTargetSpaceId(e.target.value)}
                  >
                    {item.liveVariants.map((variant) => (
                      <option key={variant.spaceMeta.spaceId} value={variant.spaceMeta.spaceId}>
                        {variant.spaceMeta.name} ({variant.spaceMeta.kind} · {variant.spaceMeta.symbol} — {variant.item.sold.toString()} placed)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {destinationMode === 'space' && activeLiveListing && (!item.liveVariants || item.liveVariants.length <= 1) && (
                <p className="quiet-hint">
                  Listed on Solana devnet in <strong>{activeLiveListing.spaceMeta.name}</strong> ({activeLiveListing.spaceMeta.symbol}).
                </p>
              )}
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
                  <Link to={connected && publicKey ? `/a/${publicKey.toBase58()}` : '/a/demo'} onClick={onClose}>
                    Open My Altar
                  </Link>
                </span>
              </div>
            )}

            <div className="shop-modal__actions">
              {activeLiveListing ? (
                <button
                  type="button"
                  className="btn btn--primary btn--full"
                  onClick={() => void handleBuyLiveItem()}
                  disabled={txBusy}
                >
                  {txBusy
                    ? 'Confirming on Devnet...'
                    : connected
                      ? destinationMode === 'altar'
                        ? `Acquire & Keep on My Altar ($${usdValue.toFixed(2)} USD)`
                        : `Acquire & Place in ${activeLiveListing.spaceMeta.symbol} ($${usdValue.toFixed(2)} USD)`
                      : 'Connect Devnet Wallet to Acquire'}
                </button>
              ) : (
                <>
                  <div className="helper-box">
                    <span>
                      <strong>Showcase Catalog Blueprint</strong> — Direct cross-space Open Magic Shop settlement arrives in Week 2. Right now you can place offerings inside any open space or list this design onto devnet!
                    </span>
                  </div>
                  <div className="shop-modal__dual-cta">
                    <Link
                      to={destinationMode === 'altar' ? (connected && publicKey ? `/a/${publicKey.toBase58()}` : '/a/demo') : `/s/${selectedSpace.spaceId}`}
                      className="btn btn--primary"
                      onClick={onClose}
                    >
                      {destinationMode === 'altar' ? 'Preview on My Altar' : `Visit ${selectedSpace.symbol} ${selectedSpace.kind}`}
                    </Link>
                    {item.category !== 'decor' ? (
                      <button
                        type="button"
                        className="btn btn--secondary"
                        onClick={() => {
                          onClose();
                          onListCopy(item, selectedSpace.spaceId);
                        }}
                      >
                        List Devnet Edition
                      </button>
                    ) : (
                      <Link to="/#temples" className="btn btn--secondary" onClick={onClose}>
                        Try in Any 3D Space
                      </Link>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
